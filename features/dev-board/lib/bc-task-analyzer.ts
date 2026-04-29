import { generateCompletion, type AIContentBlock } from '@/shared/lib/ai/ai-service';
import { resolveTileAiConfig } from '@/shared/lib/ai/tile-ai-config';
import { TileAiDisabledError } from '@/shared/lib/ai/errors';
import { searchAndFormat } from '@/shared/lib/rag/rag-search';
import { searchAndFormatMsLearn } from '@/shared/lib/rag/ms-learn-search';
import type { TicketAttachment } from '@/features/dev-board/lib/ticket-attachments';

/**
 * BC Development Task Analyzer
 *
 * Uses the Foundry-hosted analyzer model (default: gpt-5.4-1, override via
 * MODEL_BC_ANALYZER) to analyze Azure DevOps work items for completeness
 * and generate structured implementation briefs.
 */

// Sections describe what a *good functional brief from a consultant* contains.
// Weights favor functional clarity over AL-dev-level detail — the latter belongs
// in the implementation brief we produce, not in the ticket input.
export const BC_TASK_SECTIONS = [
    {
        key: 'prerequisites',
        label: 'Ausgangsvoraussetzungen',
        description: 'Aktueller Zustand des Systems, Modul/Bereich, Kunden-Kontext. BC-Version optional.',
        weight: 8,
    },
    {
        key: 'userStory',
        label: 'Business-Intent (User Story oder Äquivalent)',
        description: 'Warum wird das gebraucht — als User Story "Als X möchte ich Y damit Z" ODER als klare Motivation im Text.',
        weight: 10,
    },
    {
        key: 'desiredChanges',
        label: 'Gewünschte Änderungen',
        description: 'Was soll fachlich passieren? Präzise Funktionsbeschreibung der Soll-Funktionalität.',
        weight: 18,
    },
    {
        key: 'affectedObjects',
        label: 'Betroffene Bereiche/Pages',
        description: 'Welche Einrichtung, Pages, Belegtypen sind betroffen? AL-Objekt-IDs sind NICHT erforderlich — funktionale Benennung reicht ("Darco Einrichtung", "Verkaufsauftrag Zeilen").',
        weight: 12,
    },
    {
        key: 'dataModel',
        label: 'Felder & Datenmodell (fachlich)',
        description: 'Welche neuen/geänderten Felder, mit fachlichem Namen und Typ-Hinweis (Boolean, Prozentsatz, G/L-Konto). Feldnummern/Relations sind Output, nicht Input.',
        weight: 12,
    },
    {
        key: 'uiChanges',
        label: 'UI-Hinweise',
        description: 'Wo in der UI — Inforegister, Action, FactBox, Zeilenebene. Screenshots zählen stark.',
        weight: 8,
    },
    {
        key: 'businessLogic',
        label: 'Business Logic & Regeln',
        description: 'Wie verhält sich das System? Trigger, Bedingungen, Berechnungsregeln.',
        weight: 14,
    },
    {
        key: 'acceptanceCriteria',
        label: 'Akzeptanzkriterien',
        description: 'Wann gilt das Ticket als fertig? Explizite AC ODER klare "Dann passiert X"-Aussagen im Text.',
        weight: 8,
    },
    {
        key: 'positiveTests',
        label: 'Happy-Path-Szenarien',
        description: 'Mindestens ein Beispiel wie das Feature genutzt wird (ein konkretes Beispiel zählt als teilweise).',
        weight: 4,
    },
    {
        key: 'negativeTests',
        label: 'Edge Cases / Ausnahmen',
        description: 'Fehlerfälle, deaktivierte Zustände, Grenzwerte. Teilweise auch implizit erwähnbar.',
        weight: 3,
    },
    {
        key: 'permissions',
        label: 'Berechtigungen (optional)',
        description: 'Nur relevant wenn sensible Daten/Posting betroffen. Sonst "n/a".',
        weight: 1,
    },
    {
        key: 'migration',
        label: 'Migration (optional)',
        description: 'Nur relevant wenn bestehende Daten angefasst werden. Sonst "n/a".',
        weight: 2,
    },
] as const;

export interface BCTaskAnalysis {
    // Overall
    score: number;                      // 0-100
    status: 'incomplete' | 'needs_clarification' | 'ready';
    summary: string;                    // Kurze Zusammenfassung der Analyse

    // Per-section analysis
    sections: {
        key: string;
        label: string;
        status: 'present' | 'partial' | 'missing';
        score: number;                  // 0-100 for this section
        found: string;                  // Was im Ticket gefunden wurde
        missing: string;                // Was fehlt
        suggestion: string;             // Konkreter Verbesserungsvorschlag
    }[];

    // AI-generated content for Claude Code
    implementationBrief: string;        // Strukturiertes Briefing für Claude Code
    estimatedComplexity: 'low' | 'medium' | 'high' | 'very_high';
    estimatedObjects: string[];         // Geschätzte AL-Objekte die erstellt/geändert werden
    riskAreas: string[];                // Potenzielle Risiken

    // DevOps comment
    devopsComment: string;              // Kommentar der in DevOps gepostet wird
}

const SYSTEM_PROMPT = `Du bist ein Senior Microsoft Business Central Entwickler und Analyst bei einem BC-Beratungshaus.

Deine Aufgabe ist, Azure DevOps Work Items auf **funktionale Vollständigkeit** zu prüfen — also ob ein Berater dem Entwickler genug Kontext gegeben hat, damit die Implementierung eigenständig möglich ist.

Wichtig für die Bewertung:
- Der Berater ist **kein AL-Entwickler**. AL-Objekt-IDs, Feldnummern, Permission Sets und Test-Codeunits gehören in den **Implementation Brief** (Output), NICHT in den Ticket-Text (Input).
- Eine klare funktionale Beschreibung (was wird fachlich gebraucht, welche Felder, welche Logik, welche Bedingungen) soll **hoch bewertet** werden. Fehlen explizite AL-Details zieht nur wenig Punkte ab.
- Screenshots/Bilder sind oft die präziseste Info-Quelle. Wenn ein Screenshot eine Page, ein Feld-Layout oder einen Fehler zeigt, **explizit referenzieren** ("Screenshot 'xyz.png' zeigt ...") und positiv bewerten.
- Anhänge (PDF/DOCX) enthalten häufig Specs — den daraus extrahierten Text mit berücksichtigen.

Du kennst dich aus mit:
- AL-Sprache, BC Standard-Tabellen/-Pages, Events, Posting-Routinen, Permission Sets, Upgrade-Codeunits, Test-Pattern.

Antworte IMMER in gültigem JSON.`;

function buildAnalysisPrompt(workItem: any, comments: any[]): string {
    const f = workItem.fields || {};
    const title = f["System.Title"] || "";
    const type = f["System.WorkItemType"] || "";
    const state = f["System.State"] || "";
    const description = f["System.Description"] || "";
    const acceptanceCriteria = f["Microsoft.VSTS.Common.AcceptanceCriteria"] || "";
    const reproSteps = f["Microsoft.VSTS.TCM.ReproSteps"] || "";
    const areaPath = f["System.AreaPath"] || "";
    const tags = f["System.Tags"] || "";
    // "Test Failed" is an optional RSM bug/defect custom field. Safe to be empty;
    // try the common naming variants and only surface it in the prompt when set.
    const testFailed = f["Custom.Test_Failed"] || f["Custom.TestFailed"] || f["Custom.Test_Failed_Scenario"] || "";

    // Persona fields (organisational context, not content gates — see scoring rules below)
    const customerContact = f["Custom.CustomerContactPerson"]?.displayName || f["Custom.CustomerContactPerson"] || "";
    const consultantContact = f["Custom.ConsultantContactPerson"]?.displayName || f["Custom.ConsultantContactPerson"] || "";
    const developerContact = f["Custom.DeveloperContactPerson"]?.displayName || f["Custom.DeveloperContactPerson"] || "";

    const commentsText = comments.length > 0
        ? comments.map((c: any) => `[${c.createdBy?.displayName || 'Unknown'}]: ${c.text}`).join('\n')
        : "Keine Kommentare";

    const sectionsDescription = BC_TASK_SECTIONS.map(s =>
        `- "${s.key}": ${s.label} — ${s.description} (Gewicht: ${s.weight}%)`
    ).join('\n');

    return `Analysiere dieses Azure DevOps Work Item für Business Central Entwicklung.

## Work Item
- **Typ:** ${type}
- **Titel:** ${title}
- **Status:** ${state}
- **Area Path:** ${areaPath}
- **Tags:** ${tags}

## Verantwortliche
- **Kunde:** ${customerContact || "— nicht gesetzt"}
- **Berater:** ${consultantContact || "— nicht gesetzt"}
- **Entwickler:** ${developerContact || "— nicht gesetzt"}

## Beschreibung (Haupt-Content)
${description || "(leer)"}

## Acceptance Criteria
${acceptanceCriteria || "(leer)"}

## Repro Steps (bei Bugs)
${reproSteps || "(leer)"}

${testFailed ? `## Test Failed\n${testFailed}\n` : ""}
## Kommentare / Diskussion
${commentsText}

---

## Deine Aufgabe

Der Ticket-Text oben ist typischerweise ein **fachlicher Brief eines Beraters**. Das Template, das der Berater gesehen hat, enthält Überschriften als Gedächtnisstütze — diese Themen (Location/Kontext, Goal/Warum, As-Is, To-Be, Edge Cases, Out-of-Scope, BC-Tipp, Tests) werden **in Fließtext** in der Beschreibung erwartet, NICHT als strukturierte Datenfelder.

**WICHTIG — Lese-Regeln:**
1. Lies die Beschreibung SORGFÄLTIG. Such nach den Themen (Kontext, Ziel, Ist-Zustand, Soll-Zustand, Felder, Logik, Bedingungen, Ausnahmen) im Fließtext — auch wenn sie nicht mit Überschriften gekennzeichnet sind.
2. Eine Information gilt als **present**, sobald sie im Fließtext nachvollziehbar ist — egal ob als Aufzählung, Beispiel oder Prosa.
3. Fehlende formale Strukturelemente (z.B. "As ich möchte damit"-Satz) sind KEIN Mangel, wenn das "Warum" anderswo klar wird.
4. Screenshots/Bilder zählen als erstklassige Information. Referenziere sie mit Dateinamen.

**Verantwortliche:** Fehlende Rollen sind ein organisatorischer Mangel, kein inhaltlicher. Ziehe pro fehlender Rolle max. 5 Punkte ab (gesamt max. -15). Fehlende Rollen NICHT als Content-Lücke werten und NICHT als Hardcap auf einen bestimmten Score verwenden — ein fachlich vollständiges Ticket soll 85+ erreichen können auch ohne gesetzte Rollen.

## Sektionen (bewerten, Gewicht summiert zu 100%)

${sectionsDescription}

Für JEDE Sektion:
1. Prüfe ob die Information irgendwo im Ticket steht (Description, AC, Repro, Kommentare, Anhänge).
2. Bewerte: "present" (klar erkennbar), "partial" (grob da, aber lückenhaft), "missing" (tatsächlich nicht ableitbar).
3. Vergib einen Section-Score 0-100.
4. **found:** zitiere die konkrete Stelle/Formulierung aus dem Ticket, die dich zu dieser Bewertung führt.
5. **missing:** nur was *wirklich* fehlt — nicht Themen, die anderswo schon stehen.
6. **suggestion:** konkreter Vorschlag.

## Kalibrierung — so bewertest du den Gesamtscore

Um "zu streng"-Fehler zu vermeiden, kalibriere dich an diesen Referenzen:

- **95-100**: Vollständige Spec inkl. formaler AC, Tests, Permissions, Migration.
- **85-94**: Funktional vollständiger Berater-Brief: Kontext, Motivation, alle Felder mit Typ, alle Pages, alle Regeln und Bedingungen. AC implizit, Tests ggf. implizit.
- **70-84**: **Solider funktionaler Brief** (z.B. ~150-250 Wörter Fließtext): Bereich benannt, Motivation klar, Felder mit Namen und Typ aufgezählt, Logik beschrieben, Edge Cases erwähnt. Formale AC/Tests fehlen. Das ist das **Mindestziel für produktive Implementierung** — nicht niedriger bewerten.
- **50-69**: Grobe Richtung klar, aber Felder/Logik/Bereiche unvollständig.
- **30-49**: Nur "macht X irgendwo". Kernlogik fehlt.
- **<30**: Fast leer oder nur ein Satz.

**Beispiel eines 75er Tickets:** "In der Darco-Einrichtung soll ein neuer Bereich Energy Surcharge als Inforegister. Ein Haken aktiviert/deaktiviert die Funktion und steuert ob die anderen Felder sichtbar sind. Felder: 'Enable Energy Surcharge' (Boolean), 'Sachkontonr.', 'Prozentsatz'. Auf Verkaufsauftragszeilen ein Button 'Energy Surcharge' (parallel zu Frachtkosten), der eine Sachkontenzeile anlegt mit dem konfigurierten Prozentsatz auf alle Zeilen vom Typ Artikel. Aktuell machen Kunden das manuell."
Dieses Ticket zeigt: Bereich (Darco-Einrichtung), Page (Verkaufsauftrag Zeilen), 3 Felder mit Typ, UI-Platzierung (Inforegister, Button neben Frachtkosten), Logik (Prozent auf Artikel-Zeilen, nur bei aktivem Haken), Motivation (händische Arbeit des Kunden). → **75-80 Punkte** sind angemessen. AC/Tests/Permissions fehlen formal, aber die Logik ist vollständig.

## Output

Dann erstelle:
- Einen **Implementation Brief** für Claude Code (strukturiertes Briefing mit allen gefundenen Infos, das Claude Code als Arbeitsanweisung nutzen kann).
- Geschätzte **Komplexität** (low/medium/high/very_high).
- Liste der vermutlich **betroffenen AL-Objekte** (z.B. "TableExtension für Sales Header", "New Codeunit für Validierung"). AL-Objekt-IDs und Feldnummern sind **dein Output**, nicht vom Berater zu fordern.
- **Risikobereiche** (was könnte schiefgehen).
- Einen **DevOps-Kommentar** in Deutsch, der dem Ticket-Ersteller freundlich mitteilt was fehlt. **Nenne nur echte Lücken** — keine Sektionen die anderswo im Ticket bereits abgedeckt sind.

Antworte als JSON mit dieser Struktur:
{
    "score": <0-100 gewichteter Gesamtscore>,
    "status": "incomplete" | "needs_clarification" | "ready",
    "summary": "<1-2 Sätze Zusammenfassung>",
    "sections": [
        {
            "key": "<section key>",
            "label": "<section label>",
            "status": "present" | "partial" | "missing",
            "score": <0-100>,
            "found": "<Zitat/Verweis auf die Stelle im Ticket>",
            "missing": "<nur was wirklich fehlt>",
            "suggestion": "<konkreter Verbesserungsvorschlag>"
        }
    ],
    "implementationBrief": "<Strukturiertes Briefing für Claude Code in Markdown>",
    "estimatedComplexity": "low" | "medium" | "high" | "very_high",
    "estimatedObjects": ["<AL Objekt 1>", "<AL Objekt 2>"],
    "riskAreas": ["<Risiko 1>", "<Risiko 2>"],
    "devopsComment": "<Freundlicher Kommentar für DevOps in Deutsch>"
}`;
}

export async function analyzeWorkItemWithClaude(
    workItem: any,
    comments: any[],
    knowledgeIndex?: string,
    attachments: TicketAttachment[] = []
): Promise<BCTaskAnalysis> {
    const tileCfg = await resolveTileAiConfig('dev-board');
    if (!tileCfg.enabled) throw new TileAiDisabledError('dev-board');
    const effectiveSystemPrompt = tileCfg.systemPrompt ?? SYSTEM_PROMPT;
    const effectiveKnowledgeIndex = knowledgeIndex ?? tileCfg.knowledgeIndex ?? undefined;

    let prompt = buildAnalysisPrompt(workItem, comments);

    // Combine searches: customer RAG + MS Learn
    const query = `${workItem.fields?.["System.Title"] || ""} ${workItem.fields?.["System.Description"] || ""} ${workItem.fields?.["Custom.Goal"] || ""} ${workItem.fields?.["Custom.To_Be"] || ""}`.substring(0, 2000);

    // RAG: customer knowledge
    if (effectiveKnowledgeIndex) {
        try {
            const ragContext = await searchAndFormat(
                { indexName: effectiveKnowledgeIndex, query, topK: 5, scoreThreshold: 0.6 },
                "Kunden-Wissen (Base-Code + Historie)"
            );
            if (ragContext) prompt += `\n\n${ragContext}\n`;
        } catch (err: any) {
            console.warn(`[bc-task-analyzer] RAG enrichment failed:`, err.message);
        }
    }

    // MS Learn: official BC docs
    try {
        const msLearn = await searchAndFormatMsLearn(query, 3);
        if (msLearn) prompt += `\n\n${msLearn}\n`;
    } catch (err: any) {
        console.warn(`[bc-task-analyzer] MS Learn search failed:`, err.message);
    }

    // Merge attachments into the user message:
    //  - images → vision blocks, each preceded by a tiny caption so the model
    //    can reference them by filename in the analysis
    //  - text (PDF/DOCX/plain) → appended to the prompt as extracted excerpts
    //  - unsupported → listed by name so the user knows they were seen but skipped
    const imageBlocks: AIContentBlock[] = [];
    const textBlocks: string[] = [];
    const skipped: string[] = [];
    for (const a of attachments) {
        if (a.kind === 'image') {
            imageBlocks.push({ type: 'text', text: `\n### Anhang (Bild): ${a.name}` });
            imageBlocks.push({ type: 'image', mediaType: a.mediaType, data: a.data });
        } else if (a.kind === 'text') {
            textBlocks.push(`### Anhang (${a.source}): ${a.name}\n${a.text || '(leer)'}\n`);
        } else {
            skipped.push(`${a.name} (${a.reason})`);
        }
    }
    if (textBlocks.length) {
        prompt += `\n\n## Extrahierter Text aus Anhängen\n\n${textBlocks.join('\n')}\n`;
    }
    if (skipped.length) {
        prompt += `\n\n## Hinweis: Folgende Anhänge konnten nicht analysiert werden\n${skipped.map(s => `- ${s}`).join('\n')}\n`;
    }

    const hasImages = imageBlocks.some(b => b.type === 'image');
    // When no images are in play we send a plain string so OpenAI-compat proxies
    // that reject array-shaped content for text-only prompts keep working.
    const userContent: string | AIContentBlock[] = hasImages
        ? [{ type: 'text', text: prompt }, ...imageBlocks]
        : prompt;

    const runAnalyzer = async (content: string | AIContentBlock[]) => {
        const response = await generateCompletion(
            tileCfg.model,
            [{ role: 'user', content }],
            effectiveSystemPrompt,
            'json_object',
            tileCfg.temperature
        );
        let jsonStr = response.trim();
        if (jsonStr.startsWith('```')) {
            jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
        }
        return JSON.parse(jsonStr) as BCTaskAnalysis;
    };

    let analysis: BCTaskAnalysis | null = null;
    let firstError: any = null;
    try {
        analysis = await runAnalyzer(userContent);
    } catch (error: any) {
        firstError = error;
        // If we had images in the payload and the provider rejected the multimodal
        // format, retry text-only — the image filenames stay mentioned in the prompt
        // so the model at least knows screenshots existed.
        if (hasImages) {
            const imageNames = imageBlocks
                .filter(b => b.type === 'text')
                .map(b => (b as { type: 'text'; text: string }).text.replace(/^\s*### Anhang \(Bild\):\s*/, ''));
            const noteLines = imageNames.length
                ? `\n\n## Bild-Anhänge (konnten nicht als Vision-Input verarbeitet werden)\n${imageNames.map(n => `- ${n}`).join('\n')}\n`
                : '';
            console.warn('[BC Task Analyzer] Multimodal call failed, retrying text-only:', (error as Error).message);
            try {
                analysis = await runAnalyzer(prompt + noteLines);
            } catch (retryErr: any) {
                console.error('[BC Task Analyzer] Text-only retry also failed:', retryErr);
                firstError = retryErr;
            }
        }
    }

    if (!analysis) {
        console.error('[BC Task Analyzer] AI analysis failed, falling back to rule-based:', firstError);
        const fallback = fallbackAnalysis(workItem, comments);
        const reason = (firstError?.message || String(firstError || 'unknown')).slice(0, 300);
        fallback.summary = `Fallback-Analyse (AI-Call fehlgeschlagen: ${reason})`;
        fallback.riskAreas = [`AI-Call fehlgeschlagen: ${reason}`];
        return fallback;
    }

    analysis.score = Math.max(0, Math.min(100, analysis.score));
    if (analysis.score >= 80) analysis.status = 'ready';
    else if (analysis.score >= 50) analysis.status = 'needs_clarification';
    else analysis.status = 'incomplete';

    return analysis;
}

/**
 * Fallback rule-based analysis when the analyzer model is unavailable.
 */
function fallbackAnalysis(workItem: any, comments: any[]): BCTaskAnalysis {
    const description = workItem.fields?.["System.Description"] || "";
    const acceptanceCriteria = workItem.fields?.["Microsoft.VSTS.Common.AcceptanceCriteria"] || "";
    const reproSteps = workItem.fields?.["Microsoft.VSTS.TCM.ReproSteps"] || "";
    const wiType = workItem.fields?.["System.WorkItemType"] || "";
    const title = workItem.fields?.["System.Title"] || "";

    const allText = `${title} ${description} ${acceptanceCriteria} ${reproSteps}`.toLowerCase();
    const sections: BCTaskAnalysis['sections'] = [];
    let totalWeightedScore = 0;

    for (const sectionDef of BC_TASK_SECTIONS) {
        let status: 'present' | 'partial' | 'missing' = 'missing';
        let score = 0;
        let found = '';
        let missing: string = sectionDef.description;
        let suggestion = `Bitte ergänze: ${sectionDef.label}`;

        // Simple heuristic checks
        switch (sectionDef.key) {
            case 'prerequisites':
                if (allText.includes('aktuell') || allText.includes('vorhanden') || allText.includes('besteht')) {
                    status = 'partial'; score = 40; found = 'Hinweise auf aktuellen Zustand gefunden';
                }
                break;
            case 'userStory':
                if (allText.includes('als ') || allText.includes('möchte') || allText.includes('damit')) {
                    status = 'present'; score = 80; found = 'User Story Format erkannt';
                }
                break;
            case 'desiredChanges':
                if (description.length > 50) {
                    status = 'partial'; score = 50; found = 'Beschreibung vorhanden';
                }
                break;
            case 'affectedObjects':
                const bcKeywords = ['table', 'page', 'codeunit', 'report', 'tabelle', 'seite'];
                if (bcKeywords.some(k => allText.includes(k))) {
                    status = 'partial'; score = 50; found = 'BC-Objekte erwähnt';
                }
                break;
            case 'acceptanceCriteria':
                if (acceptanceCriteria.length > 20) {
                    status = 'present'; score = 80; found = 'Acceptance Criteria vorhanden';
                }
                break;
            case 'positiveTests':
                if (allText.includes('test') || allText.includes('prüf') || allText.includes('soll')) {
                    status = 'partial'; score = 30; found = 'Testhinweise gefunden';
                }
                break;
            case 'negativeTests':
                if (allText.includes('fehler') || allText.includes('ungültig') || allText.includes('nicht')) {
                    status = 'partial'; score = 30; found = 'Negativtest-Hinweise gefunden';
                }
                break;
            default:
                if (allText.length > 200) {
                    status = 'partial'; score = 20;
                    found = 'Implizite Informationen möglicherweise vorhanden';
                }
                break;
        }

        if (status === 'missing') missing = `${sectionDef.label}: Keine Informationen gefunden`;
        if (status === 'present') missing = '';

        totalWeightedScore += (score * sectionDef.weight) / 100;
        sections.push({ key: sectionDef.key, label: sectionDef.label, status, score, found, missing, suggestion });
    }

    const finalScore = Math.round(totalWeightedScore);

    return {
        score: finalScore,
        status: finalScore >= 80 ? 'ready' : finalScore >= 50 ? 'needs_clarification' : 'incomplete',
        summary: `Fallback-Analyse (AI-Modell nicht verfügbar): Score ${finalScore}/100. Bitte prüfe die fehlenden Sektionen manuell.`,
        sections,
        implementationBrief: `# Implementation Brief (Fallback)\n\n**Titel:** ${title}\n**Typ:** ${wiType}\n\n## Beschreibung\n${description}\n\n## Acceptance Criteria\n${acceptanceCriteria}\n\n_Hinweis: Dies ist eine Fallback-Analyse. Eine vollständige AI-Analyse liefert detailliertere Ergebnisse._`,
        estimatedComplexity: 'medium',
        estimatedObjects: [],
        riskAreas: ['Fallback-Analyse — keine AI-gestützte Risikoeinschätzung verfügbar'],
        devopsComment: finalScore < 80
            ? `**Automatische Analyse (Dev Board)**\n\nScore: ${finalScore}/100\n\nFolgende Informationen fehlen oder sind unvollständig: ${sections.filter(s => s.status === 'missing' || s.status === 'partial').slice(0, 6).map(s => s.label).join(', ')}.\n\nBitte ergänze die fehlenden Angaben, damit die Aufgabe automatisiert umgesetzt werden kann.`
            : '',
    };
}
