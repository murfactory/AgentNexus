// features/feedback/components/feedback-footer.tsx
import { auth } from "@/auth";
import { getTranslations } from "next-intl/server";
import { FeedbackButton } from "./feedback-button";

export async function FeedbackFooter() {
  const session = await auth();
  if (!session?.user) return null;

  const t = await getTranslations("feedback");

  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 border-t border-[#2d3136] bg-[#0B1120]/90 px-4 py-2 backdrop-blur-md md:px-6">
      <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
        <p className="max-w-3xl text-xs leading-tight text-neutral-400">
          {t("footer.disclaimer")}
        </p>
        <div className="flex items-center justify-end">
          <FeedbackButton />
        </div>
      </div>
    </footer>
  );
}
