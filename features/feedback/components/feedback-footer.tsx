// features/feedback/components/feedback-footer.tsx
import { auth } from "@/auth";
import { FeedbackButton } from "./feedback-button";

export async function FeedbackFooter() {
  const session = await auth();
  if (!session?.user) return null;

  return (
    <footer className="mt-auto border-t border-[#2d3136] bg-[#0B1120] px-4 py-2 md:px-6">
      <div className="flex items-center justify-end">
        <FeedbackButton />
      </div>
    </footer>
  );
}
