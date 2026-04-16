import { generateCompletion } from '@/shared/lib/ai/ai-service';
import { DEFAULT_BC_ANALYZER_MODEL } from '@/shared/config/defaults';
import { searchAndFormat } from '@/shared/lib/rag/rag-search';
import { searchAndFormatMsLearn } from '@/shared/lib/rag/ms-learn-search';

/**
 * BC Development Task Analyzer
 *
 * Uses Claude to analyze Azure DevOps work items for completeness
 * and generate structured implementation briefs for Claude Code.
 */

// The 12 required sections for a complete BC development task
export const BC_TASK_SECTIONS = [
    {
        key: 'prerequisites',
        label: 'Ausgangsvoraussetzungen',
        description: 'Aktueller Zustand des Systems, vorhandene Objekte, Abhängigkeiten, BC-Version',
        weight: 10,
    },
    {
        key: 'userStory',
        label: 'User Story',
        description: 'Als [Rolle] möchte ich [Funktion] damit [Geschäftswert]',
        weight: 10,
    },
    {
        key: 'desiredChanges',
        label: 'Gewünschte Änderungen',
        description: 'Konkrete funktionale Änderungen am System',
        weight: 15,
    },
    {
        key: 'affectedObjects',
        label: 'Betroffene AL-Objekte & Stelle im Code',
        description: 'Welche Tabellen, Pages, Codeunits, Reports, Enums betroffen sind, inkl. Objekt-IDs und Feldnummern',
        weight: 15,
    },
    {
        key: 'dataModel',
        label: 'Datenmodell-Änderungen',
        description: 'Neue/geänderte Felder, FlowFields, FlowFilters, Relations, Keys',
        weight: 10,
    },
    {
        key: 'uiChanges',
        label: 'UI/UX-Änderungen',
        description: 'Page-Layout, neue Actions, FactBoxen, Sichtbarkeit, Editierbarkeit',
        weight: 5,
    },
    {
        key: 'businessLogic',
        label: 'Business Logic & Events',
        description: 'Codeunit-Verhalten, Validierungen, Event Subscriber, Posting-Routinen',
        weight: 10,
    },
    {
        key: 'acceptanceCriteria',
        label: 'Akzeptanzkriterien',
        description: 'Klare, prüfbare Bedingungen wann das Ticket als erledigt gilt',
        weight: 10,
    },
    {
        key: 'positiveTests',
        label: 'Erfolgstests (Happy Path)',
        description: 'Testszenarien die bei korrekter Implementierung bestehen müssen',
        weight: 5,
    },
    {
        key: 'negativeTests',
        label: 'Negativtests (Edge Cases)',
        description: 'Fehlerfälle, Grenzwerte, ungültige Eingaben die abgefangen werden müssen',
        weight: 5,
    },
    {
        key: 'permissions',
        label: 'Berechtigungen & Entitlements',
        description: 'RIMD-Permissions für neue/geänderte Objekte, Permission Sets',
        weight: 3,
    },
    {
        key: 'migration',
        label: 'Migrationsbedarf & Upgrade-Hinweise',
        description: 'Datenmigration, Upgrade Codeunits, Breaking Changes',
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

const CLAUDE_MODEL = DEFAULT_BC_ANALYZER_MODEL;

const SYSTEM_PROMPT = `Du bist ein Senior Microsoft Business Central Entwickler und Analyst bei einem BC-Beratungshaus.

Deine Aufgabe ist es, Azure DevOps Work Items (Entwicklungsaufgaben) auf Vollständigkeit zu prüfen.
Du analysierst ob genug Informationen vorhanden sind, damit ein AI-Entwickler (Claude Code) die Aufgabe eigenständig und korrekt implementieren kann.

Du kennst dich aus mit:
- AL-Sprache (Tables, Pages, Codeunits, Reports, Enums, PageExtensions, TableExtensions)
- BC Standard-Tabellen und -Pages (Sales, Purchase, Inventory, G/L, etc.)
- Events und Event Subscriber
- Posting Routinen (GenJnlPostLine, SalesPost, PurchPost)
- Permission Sets und Entitlements
- BC Best Practices (Clean Code, Single Responsibility, Event-driven)
- Upgrade/Migration Codeunits
- Test Codeunits (GIVEN-WHEN-THEN Pattern)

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

    // Structured Development work item fields (from RSM Development template)
    const location = f["Custom.Location"] || "";
    const goal = f["Custom.Goal"] || "";
    const asIs = f["Custom.As_Is"] || f["Custom.AsIs"] || "";
    const toBe = f["Custom.To_Be"] || f["Custom.ToBe"] || "";
    const edgeCases = f["Custom.Edge_Cases"] || f["Custom.EdgeCases"] || "";
    const outOfScope = f["Custom.Out_of_Scope"] || f["Custom.OutOfScope"] || "";
    const bcTip = f["Custom.BC_Tip"] || f["Custom.BCTip"] || "";

    // Persona fields (required)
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

## Verantwortliche (Pflichtfelder!)
- **Kunde:** ${customerContact || "⚠️ FEHLT"}
- **Berater:** ${consultantContact || "⚠️ FEHLT"}
- **Entwickler:** ${developerContact || "⚠️ FEHLT"}

**WICHTIG:** Wenn auch nur eine dieser drei Rollen fehlt, muss der Score deutlich reduziert werden (max. 70) und im devopsComment explizit darauf hingewiesen werden, dass vor der Bearbeitung alle drei Rollen zugewiesen werden müssen.

## Strukturierte Beschreibung (Development Template)

### Location — Wo stehen wir?
${location || "(leer)"}

### Goal — Das Ziel ("Warum?")
${goal || "(leer)"}

### As-Is — Aktueller Zustand
${asIs || "(leer)"}

### To-Be — Gewünschter Zustand
${toBe || "(leer)"}

### Edge Cases — Ausnahmen & Fehler
${edgeCases || "(leer)"}

### Out of Scope — Was NICHT passieren soll
${outOfScope || "(leer)"}

### BC Tip
${bcTip || "(leer)"}

## Zusätzliche Beschreibung
${description || "(leer)"}

## Acceptance Criteria
${acceptanceCriteria || "(leer)"}

## Repro Steps (bei Bugs)
${reproSteps || "(leer)"}

## Kommentare / Diskussion
${commentsText}

---

## Deine Aufgabe

Prüfe das Work Item auf Vollständigkeit für diese 12 Pflicht-Sektionen:

${sectionsDescription}

Für JEDE Sektion:
1. Prüfe ob die Information im Ticket vorhanden ist (in Beschreibung, AC, Kommentaren, etc.)
2. Bewerte: "present" (vollständig da), "partial" (teilweise), "missing" (fehlt)
3. Vergib einen Score 0-100
4. Beschreibe was gefunden wurde und was fehlt
5. Mache einen konkreten Verbesserungsvorschlag

Dann erstelle:
- Einen **Implementation Brief** für Claude Code (strukturiertes Briefing mit allen gefundenen Infos, das Claude Code als Arbeitsanweisung nutzen kann)
- Geschätzte **Komplexität** (low/medium/high/very_high)
- Liste der vermutlich **betroffenen AL-Objekte** (z.B. "TableExtension für Sales Header", "New Codeunit für Validierung")
- **Risikobereiche** (was könnte schiefgehen)
- Einen **DevOps-Kommentar** in Deutsch, der dem Ticket-Ersteller freundlich mitteilt was fehlt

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
            "found": "<was im Ticket gefunden wurde>",
            "missing": "<was fehlt>",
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
    knowledgeIndex?: string
): Promise<BCTaskAnalysis> {
    let prompt = buildAnalysisPrompt(workItem, comments);

    // Combine searches: customer RAG + MS Learn
    const query = `${workItem.fields?.["System.Title"] || ""} ${workItem.fields?.["System.Description"] || ""} ${workItem.fields?.["Custom.Goal"] || ""} ${workItem.fields?.["Custom.To_Be"] || ""}`.substring(0, 2000);

    // RAG: customer knowledge
    if (knowledgeIndex) {
        try {
            const ragContext = await searchAndFormat(
                { indexName: knowledgeIndex, query, topK: 5, scoreThreshold: 0.6 },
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

    try {
        const response = await generateCompletion(
            CLAUDE_MODEL,
            [{ role: 'user', content: prompt }],
            SYSTEM_PROMPT,
            'json_object'
        );

        // Parse JSON response - handle markdown code blocks
        let jsonStr = response.trim();
        if (jsonStr.startsWith('```')) {
            jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
        }

        const analysis: BCTaskAnalysis = JSON.parse(jsonStr);

        // Validate and clamp score
        analysis.score = Math.max(0, Math.min(100, analysis.score));
        if (analysis.score >= 80) analysis.status = 'ready';
        else if (analysis.score >= 50) analysis.status = 'needs_clarification';
        else analysis.status = 'incomplete';

        return analysis;
    } catch (error: any) {
        console.error('[BC Task Analyzer] Claude analysis failed:', error);

        // Fallback to rule-based analysis if Claude is unavailable
        return fallbackAnalysis(workItem, comments);
    }
}

/**
 * Fallback rule-based analysis when Claude is unavailable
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
        summary: `Fallback-Analyse (Claude nicht verfügbar): Score ${finalScore}/100. Bitte prüfe die fehlenden Sektionen manuell.`,
        sections,
        implementationBrief: `# Implementation Brief (Fallback)\n\n**Titel:** ${title}\n**Typ:** ${wiType}\n\n## Beschreibung\n${description}\n\n## Acceptance Criteria\n${acceptanceCriteria}\n\n_Hinweis: Dies ist eine Fallback-Analyse. Eine vollständige Claude-Analyse liefert detailliertere Ergebnisse._`,
        estimatedComplexity: 'medium',
        estimatedObjects: [],
        riskAreas: ['Fallback-Analyse — keine AI-gestützte Risikoeinschätzung verfügbar'],
        devopsComment: finalScore < 80
            ? `**Automatische Analyse (Dev Board)**\n\nScore: ${finalScore}/100\n\nFolgende Informationen fehlen oder sind unvollständig: ${sections.filter(s => s.status === 'missing' || s.status === 'partial').slice(0, 6).map(s => s.label).join(', ')}.\n\nBitte ergänze die fehlenden Angaben, damit die Aufgabe automatisiert umgesetzt werden kann.`
            : '',
    };
}
