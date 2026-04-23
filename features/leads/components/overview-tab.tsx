"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Button } from "@/shared/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Sparkles, Loader2 } from "lucide-react";
import type { LeadDetail } from "@/features/leads/lib/types";
import { INDUSTRIES } from "@/features/leads/lib/industries";

export function OverviewTab({ lead, canEdit, onReload }: { lead: LeadDetail; canEdit: boolean; onReload: () => void }) {
    const t = useTranslations("Leads");
    const [industry, setIndustry] = useState(lead.industry ?? "");
    const [employees, setEmployees] = useState(lead.employee_range ?? "");
    const [country, setCountry] = useState(lead.country ?? "");
    const [city, setCity] = useState(lead.hq_city ?? "");
    const [website, setWebsite] = useState(lead.website ?? "");

    const primary = lead.contacts.find(c => c.is_primary);
    const [cName, setCName] = useState(primary?.name ?? "");
    const [cRole, setCRole] = useState(primary?.role ?? "");
    const [cEmail, setCEmail] = useState(primary?.email ?? "");
    const [cPhone, setCPhone] = useState(primary?.phone ?? "");

    const [saving, setSaving] = useState(false);
    const [enriching, setEnriching] = useState(false);
    const [enrichError, setEnrichError] = useState<string | null>(null);

    async function saveFields() {
        setSaving(true);
        try {
            await fetch(`/api/leads/${lead.id}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ industry, employee_range: employees, country, hq_city: city, website }),
            });
        } finally {
            setSaving(false);
            onReload();
        }
    }

    async function saveContact() {
        if (!cName.trim()) return;
        setSaving(true);
        try {
            await fetch(`/api/leads/${lead.id}/contacts/primary`, {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ name: cName, role: cRole || null, email: cEmail || null, phone: cPhone || null }),
            });
        } finally {
            setSaving(false);
            onReload();
        }
    }

    async function enrich() {
        setEnriching(true);
        setEnrichError(null);
        try {
            const res = await fetch(`/api/leads/${lead.id}/enrich`, { method: "POST" });
            if (!res.ok) {
                const text = await res.text();
                throw new Error(text.slice(0, 200));
            }
            onReload();
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            setEnrichError(msg);
        } finally {
            setEnriching(false);
        }
    }

    const enrichedBadge = lead.enriched_at
        ? new Date(lead.enriched_at).toLocaleDateString()
        : null;

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h2 className="text-lg font-semibold text-white">{t("overview.companySection")}</h2>
                    <div className="flex items-center gap-2">
                        {enrichedBadge && (
                            <span className="text-xs text-white/50">{t("overview.enrichedAt", { date: enrichedBadge })}</span>
                        )}
                        {canEdit && (
                            <Button size="sm" variant="outline" onClick={enrich} disabled={enriching} className="border-blue-500/40 text-blue-300 hover:border-blue-500 hover:bg-blue-500/10 hover:text-blue-200">
                                {enriching ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-1.5" />}
                                {t("overview.enrichButton")}
                            </Button>
                        )}
                    </div>
                </div>
                {enrichError && <p className="text-rose-400 text-xs">{enrichError}</p>}
                <Field label={t("fields.website")} value={website} onChange={setWebsite} disabled={!canEdit} />
                <div>
                    <Label className="text-white/60 text-xs">{t("fields.industry")}</Label>
                    <Select value={industry || ""} onValueChange={setIndustry} disabled={!canEdit}>
                        <SelectTrigger className="h-9 bg-[#0F1629] border-[#2d3136] text-white focus:border-blue-500 data-[placeholder]:text-white/40">
                            <SelectValue placeholder={t("fields.industryPlaceholder")} />
                        </SelectTrigger>
                        <SelectContent>
                            {INDUSTRIES.map(i => <SelectItem key={i} value={i}>{i}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <Field label={t("fields.employeeRange")} value={employees} onChange={setEmployees} disabled={!canEdit} />
                <Field label={t("fields.country")} value={country} onChange={setCountry} disabled={!canEdit} />
                <Field label={t("fields.hqCity")} value={city} onChange={setCity} disabled={!canEdit} />
                {canEdit && (
                    <Button onClick={saveFields} disabled={saving} className="bg-blue-600 hover:bg-blue-500 text-white">
                        {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{t("actions.save")}
                    </Button>
                )}
            </section>

            <section className="space-y-3">
                <h2 className="text-lg font-semibold text-white">{t("fields.primaryContact")}</h2>
                <Field label={t("fields.name")} value={cName} onChange={setCName} disabled={!canEdit} />
                <Field label={t("fields.role")} value={cRole ?? ""} onChange={setCRole} disabled={!canEdit} />
                <Field label={t("fields.email")} value={cEmail ?? ""} onChange={setCEmail} type="email" disabled={!canEdit} />
                <Field label={t("fields.phone")} value={cPhone ?? ""} onChange={setCPhone} disabled={!canEdit} />
                {canEdit && (
                    <Button onClick={saveContact} disabled={!cName.trim() || saving} className="bg-blue-600 hover:bg-blue-500 text-white">
                        {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{t("overview.saveContact")}
                    </Button>
                )}
            </section>
        </div>
    );
}

function Field({ label, value, onChange, disabled, type = "text" }: {
    label: string;
    value: string | null | undefined;
    onChange: (v: string) => void;
    disabled?: boolean;
    type?: string;
}) {
    return (
        <div>
            <Label className="text-white/60 text-xs">{label}</Label>
            <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} type={type} className="bg-[#0F1629] border-[#2d3136] text-white focus-visible:border-blue-500" />
        </div>
    );
}
