// features/al-app-factory/components/error-alert.tsx
"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components/ui/button";
import type { ErrorCode } from "@/features/al-app-factory/lib/errors";

interface Props {
    code: ErrorCode;
    message?: string;
    onRetry?: () => void;
}

export function ErrorAlert({ code, message, onRetry }: Props) {
    const t = useTranslations("ALAppFactory.errors");
    const title = t(code);
    return (
        <div className="flex items-start gap-3 p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-red-100">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-400" />
            <div className="flex-1 min-w-0">
                <div className="font-medium text-sm">{title}</div>
                {message && <div className="text-xs text-red-200/80 mt-1">{message}</div>}
                {onRetry && (
                    <Button onClick={onRetry} size="sm" variant="ghost" className="mt-2 text-red-200 hover:text-white hover:bg-red-500/20">
                        <RefreshCw className="w-3 h-3 mr-1.5" /> {t("retry")}
                    </Button>
                )}
            </div>
        </div>
    );
}
