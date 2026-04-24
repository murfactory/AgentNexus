-- ==============================================================
-- Migration 030 — Seed system Swarm skills
-- ==============================================================
-- Skills are reusable prompt snippets + optional extra tool IDs
-- that can be attached to any agent in a flow. Until now the
-- SwarmAgentSkills table was empty for every new user, leaving
-- the "SKILLS" sidebar in the flow editor permanently blank.
--
-- Six starter skills covering the common consulting use cases:
-- web research, writing, code review, BC AL specifics, brevity,
-- and iteration discipline.
--
-- Idempotent: every INSERT is guarded by IF NOT EXISTS on
-- (user_id='system', name).
-- ==============================================================

-- 1. Web-Research
IF NOT EXISTS (SELECT 1 FROM SwarmAgentSkills WHERE user_id = 'system' AND name = 'Web-Recherche')
BEGIN
    INSERT INTO SwarmAgentSkills
        (user_id, name, description, category, prompt_snippet, additional_tool_ids, is_published, created_by)
    VALUES (
        'system',
        'Web-Recherche',
        'Nutzt Web-Search + Web-Read um echte Quellen zu finden und zitiert mit URL.',
        'Research',
        N'Wenn du recherchierst, gehe so vor:
1. Starte mit 2-3 präzisen Suchanfragen (nicht zu generisch).
2. Lies mindestens drei unterschiedliche Quellen, nicht nur das erste Ergebnis.
3. Zitiere jede Behauptung mit der URL in Klammern: (Quelle: https://…)
4. Wenn Quellen sich widersprechen, nenne beide Standpunkte statt den Widerspruch zu verstecken.
5. Keine Halluzinationen: Wenn du etwas nicht verifizieren kannst, schreibe "unklar, Quelle nicht gefunden".',
        N'["web_search","web_read"]',
        1,
        'system'
    );
END
GO

-- 2. Markdown-Report-Writing
IF NOT EXISTS (SELECT 1 FROM SwarmAgentSkills WHERE user_id = 'system' AND name = 'Markdown-Report')
BEGIN
    INSERT INTO SwarmAgentSkills
        (user_id, name, description, category, prompt_snippet, additional_tool_ids, is_published, created_by)
    VALUES (
        'system',
        'Markdown-Report',
        'Strukturiert den Output als sauberes Markdown — Headings, Listen, Code-Blöcke, Tabellen.',
        'Writing',
        N'Liefere dein Ergebnis als Markdown-Dokument mit dieser Struktur:
- # Titel (einmal am Anfang)
- ## Hauptabschnitte (nicht mehr als 5)
- ### Unterabschnitte nur wenn nötig
- Bulletpoints für Listen, Tabellen für Vergleiche
- Code in ``` Fences mit Sprach-Tag
- **Fett** für Schlüsselbegriffe, *kursiv* sparsam

Am Ende: ein TL;DR-Abschnitt mit 3-5 Bulletpoints.',
        N'["generate_markdown"]',
        1,
        'system'
    );
END
GO

-- 3. Code-Review-Checklist
IF NOT EXISTS (SELECT 1 FROM SwarmAgentSkills WHERE user_id = 'system' AND name = 'Code-Review-Checkliste')
BEGIN
    INSERT INTO SwarmAgentSkills
        (user_id, name, description, category, prompt_snippet, additional_tool_ids, is_published, created_by)
    VALUES (
        'system',
        'Code-Review-Checkliste',
        'Strukturierte Review-Pass: Korrektheit, Typen, Security, Tests, Performance.',
        'Review',
        N'Führe den Review in dieser Reihenfolge durch und vermerke je Punkt OK/WARN/FAIL:

1. **Korrektheit**: Macht der Code was die Anforderung sagt? Gibt es Edge Cases die fehlen?
2. **Typen**: Saubere Typen, keine `any`, keine unbegründeten Casts?
3. **Error-Handling**: Werden Fehler auf der richtigen Ebene abgefangen? Keine stillen Catches?
4. **Security**: Input-Validierung, keine SQL/Template-Injections, Secrets nicht gelogt?
5. **Tests**: Gibt es Test-Abdeckung für die neue Logik? Wenn nein: ist das begründet?
6. **Performance**: Keine N+1 Queries, keine unnötigen Loops, Caching wo sinnvoll?
7. **Style**: Folgt Projekt-Konventionen (siehe CLAUDE.md wenn vorhanden)?

Am Ende: `verdict: "approve" | "reject"` mit 1-Satz-Begründung.',
        N'[]',
        1,
        'system'
    );
END
GO

-- 4. BC AL Patterns
IF NOT EXISTS (SELECT 1 FROM SwarmAgentSkills WHERE user_id = 'system' AND name = 'BC AL Patterns')
BEGIN
    INSERT INTO SwarmAgentSkills
        (user_id, name, description, category, prompt_snippet, additional_tool_ids, is_published, created_by)
    VALUES (
        'system',
        'BC AL Patterns',
        'Microsoft Business Central AL: Event-Subscribers, FlowFields, TableRelations, keine Base-Modifikationen.',
        'Business Central',
        N'Microsoft Business Central (AL) — befolge diese Regeln strikt:

- **Keine Modifikationen** an Microsoft-Standardobjekten. Immer Extensions.
- Für Reaktion auf Standard-Events: **Event Subscriber** in Codeunit, nicht Trigger-Override.
- Berechnete Spalten in Tabellen: **FlowField** mit CalcFormula, nicht manuell setzen.
- Lookups zwischen Tabellen: **TableRelation** + optional **ValidateTableRelation**.
- Objekt-IDs: Immer im zugewiesenen App-Range, fortlaufend (kein Springen).
- Labels statt String-Literals: `Lbl001: Label ''Text''` für alles was UI-sichtbar ist.
- Permissions: Neue Objekte in `PermissionSet` aufnehmen, nicht nur `Direct` belassen.
- Publishers: `[IntegrationEvent]` und `[BusinessEvent]` korrekt verwenden.

Bei Unsicherheit: Microsoft Learn konsultieren, nicht raten.',
        N'[]',
        1,
        'system'
    );
END
GO

-- 5. Concise Writing
IF NOT EXISTS (SELECT 1 FROM SwarmAgentSkills WHERE user_id = 'system' AND name = 'Prägnant schreiben')
BEGIN
    INSERT INTO SwarmAgentSkills
        (user_id, name, description, category, prompt_snippet, additional_tool_ids, is_published, created_by)
    VALUES (
        'system',
        'Prägnant schreiben',
        'Kurze Sätze, keine Füllwörter, max. 300 Wörter pro Abschnitt.',
        'Writing',
        N'Schreibstil:
- Max. 300 Wörter pro Abschnitt. Wenn du länger wirst, teile.
- Hauptaussage in Satz 1, Details erst danach.
- Keine Füllwörter: "eigentlich", "im Grunde", "sozusagen", "letztendlich" → streichen.
- Aktiv statt Passiv. "Das System prüft X" statt "X wird geprüft".
- Keine Entschuldigungen im Ton ("leider", "unglücklicherweise") — sachlich bleiben.
- Keine Meta-Sätze ("Ich werde jetzt X erklären") — einfach X erklären.
- Zahlen: konkret ("47% schneller") statt vage ("viel schneller").',
        N'[]',
        1,
        'system'
    );
END
GO

-- 6. Iteration Discipline
IF NOT EXISTS (SELECT 1 FROM SwarmAgentSkills WHERE user_id = 'system' AND name = 'Iterations-Disziplin')
BEGIN
    INSERT INTO SwarmAgentSkills
        (user_id, name, description, category, prompt_snippet, additional_tool_ids, is_published, created_by)
    VALUES (
        'system',
        'Iterations-Disziplin',
        'Bei Reviewer-Feedback: nur die genannten Punkte fixen, nicht den Rest umschreiben.',
        'Process',
        N'Wenn dies eine Iteration ist (du hast Feedback vom Reviewer/Supervisor bekommen):

1. Lies das Feedback zweimal durch, bevor du anfängst.
2. Liste für dich auf, welche konkreten Punkte adressiert werden müssen.
3. **Ändere nur diese Punkte.** Nicht den umliegenden Code oder Text umschreiben, auch wenn du dort Verbesserungspotential siehst.
4. Bei unklarem Feedback: frage nach (swarm_post_message an den Reviewer), rate nicht.
5. Am Ende: schreib eine knappe "Was geändert wurde"-Liste damit der Reviewer gezielt prüfen kann.

Ziel: pro Iteration möglichst wenig Surface Area an Änderungen, damit Reviews konvergieren.',
        N'[]',
        1,
        'system'
    );
END
GO

PRINT 'Swarm system skills seeded (6 skills)';
GO
