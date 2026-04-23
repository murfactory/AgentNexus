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
                    <div className="space-y-1">
                        <Label className="text-white/70 text-xs">{t("fields.companyName")} *</Label>
                        <Input value={company} onChange={(e) => setCompany(e.target.value)} required autoFocus className="bg-[#0B1120] border-[#2d3136] text-white focus-visible:border-blue-500" />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-white/70 text-xs">{t("fields.website")}</Label>
                        <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" className="bg-[#0B1120] border-[#2d3136] text-white placeholder:text-white/40 focus-visible:border-blue-500" />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-white/70 text-xs">{t("fields.industry")}</Label>
                        <Input value={industry} onChange={(e) => setIndustry(e.target.value)} className="bg-[#0B1120] border-[#2d3136] text-white focus-visible:border-blue-500" />
                    </div>
                    <div className="pt-3 border-t border-[#2d3136]">
                        <Label className="text-white/60 text-xs uppercase tracking-wider">{t("fields.primaryContact")}</Label>
                    </div>
                    <div className="space-y-1">
                        <Label className="text-white/70 text-xs">{t("fields.name")}</Label>
                        <Input value={contactName} onChange={(e) => setContactName(e.target.value)} className="bg-[#0B1120] border-[#2d3136] text-white focus-visible:border-blue-500" />
                    </div>
                    <div className="space-y-1">
                        <Label className="text-white/70 text-xs">{t("fields.email")}</Label>
                        <Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} type="email" className="bg-[#0B1120] border-[#2d3136] text-white focus-visible:border-blue-500" />
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-[#2d3136]">
                        <Label htmlFor="priv" className="text-white/80 cursor-pointer">{t("actions.markPrivate")}</Label>
                        <Switch id="priv" checked={isPrivate} onCheckedChange={setIsPrivate} />
                    </div>
                    {err && <p className="text-rose-400 text-sm">{err}</p>}
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={onClose}>{t("actions.cancel")}</Button>
                        <Button type="submit" disabled={saving || !company.trim()} className="bg-blue-600 hover:bg-blue-500 text-white">
                            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{t("actions.newLead")}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
