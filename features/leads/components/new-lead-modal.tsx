"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import { Label } from "@/shared/components/ui/label";
import { Switch } from "@/shared/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { Loader2 } from "lucide-react";
import { INDUSTRIES } from "@/features/leads/lib/industries";

const INPUT_CLS = "h-10 bg-[#0B1120] border-[#2d3136] text-white text-sm placeholder:text-white/40 focus-visible:border-blue-500 focus-visible:ring-blue-500/30";

export function NewLeadModal({
    open, onClose, onCreated,
}: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
    const t = useTranslations("Leads");
    const [company, setCompany] = useState("");
    const [website, setWebsite] = useState("");
    const [industry, setIndustry] = useState<string>("");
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
                    industry: industry || null,
                    is_private: isPrivate,
                    primary_contact: contactName.trim()
                        ? { name: contactName.trim(), email: contactEmail.trim() || null }
                        : undefined,
                }),
            });
            if (!res.ok) throw new Error(await res.text());
            const lead = await res.json();
            onCreated(lead.id);
        } catch (e: unknown) {
            setErr(e instanceof Error ? e.message : String(e));
        } finally {
            setSaving(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="bg-[#0F1629] border-[#2d3136] text-white sm:max-w-[520px]">
                <DialogHeader><DialogTitle className="text-white text-lg">{t("actions.newLead")}</DialogTitle></DialogHeader>
                <form onSubmit={submit} className="space-y-4">
                    <div className="space-y-1.5">
                        <Label className="text-white/80 text-xs font-medium">{t("fields.companyName")} *</Label>
                        <Input value={company} onChange={(e) => setCompany(e.target.value)} required autoFocus className={INPUT_CLS} />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-white/80 text-xs font-medium">{t("fields.website")}</Label>
                        <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" className={INPUT_CLS} />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-white/80 text-xs font-medium">{t("fields.industry")}</Label>
                        <Select value={industry} onValueChange={setIndustry}>
                            <SelectTrigger className="h-10 bg-[#0B1120] border-[#2d3136] text-white text-sm focus:border-blue-500 focus:ring-blue-500/30 data-[placeholder]:text-white/40">
                                <SelectValue placeholder={t("fields.industryPlaceholder")} />
                            </SelectTrigger>
                            <SelectContent>
                                {INDUSTRIES.map(i => <SelectItem key={i} value={i}>{i}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="pt-3 border-t border-[#2d3136]">
                        <Label className="text-white/60 text-[11px] uppercase tracking-wider font-semibold">{t("fields.primaryContact")}</Label>
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-white/80 text-xs font-medium">{t("fields.name")}</Label>
                        <Input value={contactName} onChange={(e) => setContactName(e.target.value)} className={INPUT_CLS} />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-white/80 text-xs font-medium">{t("fields.email")}</Label>
                        <Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} type="email" className={INPUT_CLS} />
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-[#2d3136]">
                        <Label htmlFor="priv" className="text-white/80 text-sm cursor-pointer">{t("actions.markPrivate")}</Label>
                        <Switch id="priv" checked={isPrivate} onCheckedChange={setIsPrivate} />
                    </div>
                    {err && <p className="text-rose-400 text-sm">{err}</p>}
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={onClose} className="h-10">{t("actions.cancel")}</Button>
                        <Button type="submit" disabled={saving || !company.trim()} className="h-10 bg-blue-600 hover:bg-blue-500 text-white">
                            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{t("actions.newLead")}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
