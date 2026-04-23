"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/components/ui/select";
import { STAGES, CLOSE_REASONS, type StageNum, type CloseReason } from "@/features/leads/lib/stages";
import { Loader2 } from "lucide-react";

export function StageChangeDialog({
    open, currentStage, onClose, onConfirm,
}: {
    open: boolean;
    currentStage: StageNum;
    onClose: () => void;
    onConfirm: (stage: StageNum, closeReason: CloseReason | null) => Promise<void>;
}) {
    const t = useTranslations("Leads");
    const [stage, setStage] = useState<StageNum>(currentStage);
    const [reason, setReason] = useState<CloseReason | "none">("none");
    const [saving, setSaving] = useState(false);

    async function confirm() {
        setSaving(true);
        try {
            await onConfirm(stage, stage === 9 && reason !== "none" ? reason : null);
        } finally {
            setSaving(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="bg-[#0F1629] border-[#2d3136] text-white">
                <DialogHeader><DialogTitle>{t("actions.changeStage")}</DialogTitle></DialogHeader>
                <div className="space-y-3">
                    <Select value={String(stage)} onValueChange={(v) => setStage(Number(v) as StageNum)}>
                        <SelectTrigger className="bg-[#0B1120] border-[#2d3136] text-white focus:border-blue-500"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {STAGES.map(s => <SelectItem key={s.num} value={String(s.num)}>{s.num} · {t(`stages.${s.num}`)}</SelectItem>)}
                        </SelectContent>
                    </Select>
                    {stage === 9 && (
                        <Select value={reason} onValueChange={(v) => setReason(v as CloseReason | "none")}>
                            <SelectTrigger className="bg-[#0B1120] border-[#2d3136] text-white focus:border-blue-500"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">{t("closeReasons.none")}</SelectItem>
                                {CLOSE_REASONS.map(r => <SelectItem key={r} value={r}>{t(`closeReasons.${r}`)}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    )}
                    <div className="flex justify-end gap-2 pt-2">
                        <Button variant="outline" onClick={onClose} disabled={saving}>{t("actions.cancel")}</Button>
                        <Button onClick={confirm} disabled={saving} className="bg-blue-600 hover:bg-blue-500 text-white">
                            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}OK
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
