"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Button } from "@/shared/components/ui/button";
import { Sparkles, Loader2 } from "lucide-react";
import type { LeadDetail } from "@/features/leads/lib/types";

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

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
            <section className="space-y-3">
                <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-white">{t("overview.companySection")}</h2>
                    <Button
                        size="sm"
                        variant="outline"
                        disabled
                        title={t("overview.enrichTooltip")}
                        className="opacity-50"
                    >
                        <Sparkles className="w-3.5 h-3.5 mr-1.5" />{t("overview.enrichButton")}
                    </Button>
                </div>
                <Field label={t("fields.website")} value={website} onChange={setWebsite} disabled={!canEdit} />
                <Field label={t("fields.industry")} value={industry} onChange={setIndustry} disabled={!canEdit} />
                <Field label={t("fields.employeeRange")} value={employees} onChange={setEmployees} disabled={!canEdit} />
                <Field label={t("fields.country")} value={country} onChange={setCountry} disabled={!canEdit} />
                <Field label={t("fields.hqCity")} value={city} onChange={setCity} disabled={!canEdit} />
                {canEdit && (
                    <Button onClick={saveFields} disabled={saving}>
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
                    <Button onClick={saveContact} disabled={!cName.trim() || saving}>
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
            <Label className="text-slate-400 text-xs">{label}</Label>
            <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} type={type} />
        </div>
    );
}
