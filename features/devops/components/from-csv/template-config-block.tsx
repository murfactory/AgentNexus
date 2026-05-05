"use client";

import { DEFAULT_TITLE_TEMPLATE, DEFAULT_DESCRIPTION_TEMPLATE, renderTitle } from "../../lib/test-case-templating";
import type { TestCase } from "../../lib/test-case-types";

export interface TemplateConfig {
    titleTemplate: string;
    descriptionTemplate: string;
    customerSlug: string;
    domainTag: string;
}

export const DEFAULT_TEMPLATE_CONFIG: TemplateConfig = {
    titleTemplate: DEFAULT_TITLE_TEMPLATE,
    descriptionTemplate: DEFAULT_DESCRIPTION_TEMPLATE,
    customerSlug: "",
    domainTag: "",
};

export interface TemplateConfigBlockProps {
    config: TemplateConfig;
    sampleTestCase: TestCase | null;
    onChange: (c: TemplateConfig) => void;
}

export function TemplateConfigBlock({ config, sampleTestCase, onChange }: TemplateConfigBlockProps) {
    const livePreview = sampleTestCase ? renderTitle(config.titleTemplate, sampleTestCase) : "";
    return (
        <section className="rounded-md border border-[#2d3136] bg-[#0B1120] p-4">
            <h3 className="mb-3 text-sm font-medium text-slate-200">4. Templates</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-400">Titel-Template</span>
                    <input
                        value={config.titleTemplate}
                        onChange={(e) => onChange({ ...config, titleTemplate: e.target.value })}
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                    />
                    {livePreview && <span className="text-[10px] text-slate-500">Beispiel: <span className="text-slate-300">{livePreview}</span></span>}
                </label>
                <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-400">Customer-Slug</span>
                    <input
                        value={config.customerSlug}
                        onChange={(e) => onChange({ ...config, customerSlug: e.target.value })}
                        placeholder="darco-uk"
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                    />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                    <span className="text-slate-400">Domain-Tag</span>
                    <input
                        value={config.domainTag}
                        onChange={(e) => onChange({ ...config, domainTag: e.target.value })}
                        placeholder="finance-bc"
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 text-white"
                    />
                </label>
                <label className="md:col-span-2 flex flex-col gap-1 text-xs">
                    <span className="text-slate-400">Description-Template (HTML)</span>
                    <textarea
                        value={config.descriptionTemplate}
                        onChange={(e) => onChange({ ...config, descriptionTemplate: e.target.value })}
                        rows={6}
                        className="rounded border border-[#2d3136] bg-[#111827] px-2 py-1.5 font-mono text-[11px] text-white"
                    />
                </label>
            </div>
        </section>
    );
}
