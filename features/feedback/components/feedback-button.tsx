// features/feedback/components/feedback-button.tsx
"use client";

import { MessageSquareIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { FeedbackDialog } from "./feedback-dialog";

export function FeedbackButton() {
  const t = useTranslations("feedback");
  return (
    <FeedbackDialog>
      <button
        type="button"
        className="inline-flex items-center gap-1.5 text-xs text-neutral-400 transition-colors hover:text-neutral-100"
      >
        <MessageSquareIcon className="h-3.5 w-3.5" />
        {t("footerLink")}
      </button>
    </FeedbackDialog>
  );
}
