"use client";

import { useState } from "react";
import { Loader2, AlertCircle } from "lucide-react";
import { CsvUploadBlock } from "./csv-upload-block";
import { ColumnMappingBlock } from "./column-mapping-block";
import { TemplateConfigBlock, DEFAULT_TEMPLATE_CONFIG, type TemplateConfig } from "./template-config-block";
import { DevOpsPushFlow } from "../shared/devops-push-flow";
import { detectColumnMapping } from "../../lib/csv-column-detection";
import type { ColumnMapping, ParsedCsv } from "../../lib/csv-test-case-parser";
import type { TestCase } from "../../lib/test-case-types";
import { REQUIRED_FIELDS } from "../../lib/test-case-types";

type EnrichedTC = TestCase & { description: string; tags: string[]; existingId: number | null };

export function FromCsvTab() {
    const [csv, setCsv] = useState<ParsedCsv | null>(null);
    const [csvBase64, setCsvBase64] = useState<string>("");
    const [mapping, setMapping] = useState<ColumnMapping>({});
    const [templateConfig, setTemplateConfig] = useState<TemplateConfig>(DEFAULT_TEMPLATE_CONFIG);
    const [previewProjectId, setPreviewProjectId] = useState("");
    const [previewAreaPath, setPreviewAreaPath] = useState("");
    const [enriched, setEnriched] = useState<EnrichedTC[] | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function onCsvParsed(parsed: ParsedCsv, base64: string) {
        setCsv(parsed);
        setCsvBase64(base64);
        setMapping(detectColumnMapping(parsed.header));
        setEnriched(null);
        setError(null);
    }

    const requiredOk = REQUIRED_FIELDS.every((f) => mapping[f]);
    const canPreview = !!csv && requiredOk && !!previewProjectId && !!previewAreaPath && !loading;

    async function handlePreview() {
        if (!csv) return;
        setLoading(true);
        setError(null);
        try {
            const resp = await fetch("/api/devops/from-csv/preview", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    csvBase64,
                    mapping,
                    titleTemplate: templateConfig.titleTemplate,
                    descriptionTemplate: templateConfig.descriptionTemplate,
                    customerSlug: templateConfig.customerSlug || undefined,
                    domainTag: templateConfig.domainTag || undefined,
                    targets: { projectId: previewProjectId, areaPath: previewAreaPath },
                }),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error ?? `HTTP ${resp.status}`);
            setEnriched(data.testCases as EnrichedTC[]);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="space-y-4">
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-100">
                <strong>Nur Work-Item-Typ "Test Case".</strong> Dieser Tab erzeugt ausschließlich Test Cases mit Steps —
                keine Epics/Features/Stories. Für Hierarchien nutze "Aus Dokument anlegen".
            </div>

            <CsvUploadBlock onParsed={onCsvParsed} />

            {csv && (
                <>
                    <ColumnMappingBlock header={csv.header} mapping={mapping} onChange={setMapping} />

                    <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
                        <h3 className="mb-3 text-sm font-medium text-slate-200">3. Ziele für Idempotenz-Vorab-Check</h3>
                        <p className="mb-2 text-xs text-slate-500">
                            Brauchen wir um zu prüfen welche Test Cases bereits existieren. Wir wählen sie
                            unten in der Push-Phase nochmal final.
                        </p>
                        <div className="grid grid-cols-2 gap-3">
                            <input
                                placeholder="Projekt-Name oder GUID (z.B. test jonas 7)"
                                value={previewProjectId}
                                onChange={(e) => setPreviewProjectId(e.target.value)}
                                className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-xs text-white"
                            />
                            <input
                                placeholder="Area-Path z.B. test jonas 7"
                                value={previewAreaPath}
                                onChange={(e) => setPreviewAreaPath(e.target.value)}
                                className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-xs text-white"
                            />
                        </div>
                    </section>

                    <TemplateConfigBlock
                        config={templateConfig}
                        sampleTestCase={null}
                        onChange={setTemplateConfig}
                    />

                    <button
                        onClick={handlePreview}
                        disabled={!canPreview}
                        className="inline-flex items-center gap-2 rounded-md bg-cyan-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-cyan-500 disabled:opacity-40"
                    >
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        Vorschau aufbauen
                    </button>

                    {error && (
                        <div className="flex items-start gap-2 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
                            <AlertCircle className="mt-0.5 h-4 w-4" />
                            {error}
                        </div>
                    )}

                    {enriched && (
                        <DevOpsPushFlow
                            testCases={enriched}
                            orgUrlSlug={process.env.NEXT_PUBLIC_AZURE_DEVOPS_ORG}
                        />
                    )}
                </>
            )}
        </div>
    );
}
