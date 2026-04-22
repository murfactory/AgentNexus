"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { Switch } from "@/shared/components/ui/switch";
import { Loader2 } from "lucide-react";

export function NewLeadModal({
    open, onClose, onCreated,
}: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
    const t = useTranslations("Leads");
    const [company, setCompany] = useState("");
    const [website, setWebsite] = useState("");
    const [industry, setIndustry] = useState("");
    const [contactName, setContactName] = useState("");
    const [contactEmail, setContactEmail] = useState("");
    const [isPrivate, setIsPrivate] = useState(false);
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!company.trim()) return;
        setSaving(true);
        setErr(null);
        try {
            const res = await fetch("/api/leads", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                    company_name: company.trim(),
                    website: website.trim() || null,
                    industry: industry.trim() || null,
                    is_private: isPrivate,
                    primary_contact: contactName.trim()
                        ? { name: contactName.trim(), email: contactEmail.trim() || null }
                        : undefined,
                }),
            });
            if (!res.ok) throw new Error(await res.text());
            const lead = await res.json();
            onCreated(lead.id);
        } catch (e: any) {
            setErr(e.message);
        } finally {
            setSaving(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="bg-[#0F1629] border-[#2d3136] text-white">
                <DialogHeader><DialogTitle>{t("actions.newLead")}</DialogTitle></DialogHeader>
                <form onSubmit={submit} className="space-y-3">
                    <div>
                        <Label>{t("fields.companyName")} *</Label>
                        <Input value={company} onChange={(e) => setCompany(e.target.value)} required autoFocus />
                    </div>
                    <div>
                        <Label>{t("fields.website")}</Label>
                        <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" />
                    </div>
                    <div>
                        <Label>{t("fields.industry")}</Label>
                        <Input value={industry} onChange={(e) => setIndustry(e.target.value)} />
                    </div>
                    <div className="pt-2 border-t border-[#2d3136]">
                        <Label className="text-slate-400">{t("fields.primaryContact")}</Label>
                    </div>
                    <div>
                        <Label>{t("fields.name")}</Label>
                        <Input value={contactName} onChange={(e) => setContactName(e.target.value)} />
                    </div>
                    <div>
                        <Label>{t("fields.email")}</Label>
                        <Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} type="email" />
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#2d3136]">
                        <Label htmlFor="priv">{t("actions.markPrivate")}</Label>
                        <Switch id="priv" checked={isPrivate} onCheckedChange={setIsPrivate} />
                    </div>
                    {err && <p className="text-rose-400 text-sm">{err}</p>}
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={onClose}>{t("actions.cancel")}</Button>
                        <Button type="submit" disabled={saving || !company.trim()}>
                            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{t("actions.newLead")}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
