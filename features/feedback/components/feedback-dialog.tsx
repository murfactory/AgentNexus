// features/feedback/components/feedback-dialog.tsx
"use client";

import { useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLinkIcon, AlertCircleIcon, CheckCircle2Icon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/shared/components/ui/tabs";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Label } from "@/shared/components/ui/label";
import { useConsoleBuffer } from "../lib/console-buffer";
import { collectContext } from "../lib/collect-context";
import {
  FEEDBACK_DESC_MIN,
  FEEDBACK_TITLE_MAX,
  FEEDBACK_TITLE_MIN,
  type FeedbackSuccessResponse,
  type FeedbackType,
} from "../lib/types";
import { ScreenshotUpload } from "./screenshot-upload";

type State =
  | { phase: "idle" }
  | { phase: "submitting" }
  | { phase: "success"; issueUrl: string; issueNumber: number }
  | { phase: "error"; message: string };

type ValidationError =
  | { field: "title"; kind: "tooShort" | "tooLong" }
  | { field: "whatBroke" | "expected" | "description"; kind: "tooShort" };

function validate(params: {
  type: FeedbackType;
  title: string;
  whatBroke: string;
  expected: string;
  description: string;
}): ValidationError | null {
  const { type, title, whatBroke, expected, description } = params;
  const trimmedTitle = title.trim().length;
  if (trimmedTitle < FEEDBACK_TITLE_MIN) return { field: "title", kind: "tooShort" };
  if (trimmedTitle > FEEDBACK_TITLE_MAX) return { field: "title", kind: "tooLong" };
  if (type === "bug") {
    if (whatBroke.trim().length < FEEDBACK_DESC_MIN) return { field: "whatBroke", kind: "tooShort" };
    if (expected.trim().length < FEEDBACK_DESC_MIN) return { field: "expected", kind: "tooShort" };
    return null;
  }
  if (description.trim().length < FEEDBACK_DESC_MIN) return { field: "description", kind: "tooShort" };
  return null;
}

export function FeedbackDialog({ children }: { children: ReactNode }) {
  const t = useTranslations("feedback");
  const locale = useLocale() as "de" | "en";
  const getBuffer = useConsoleBuffer();

  const [open, setOpen] = useState(false);
  const [type, setType] = useState<FeedbackType>("bug");
  const [title, setTitle] = useState("");
  const [whatBroke, setWhatBroke] = useState("");
  const [expected, setExpected] = useState("");
  const [description, setDescription] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [state, setState] = useState<State>({ phase: "idle" });
  const [clientError, setClientError] = useState<string | null>(null);

  function resetForm() {
    setType("bug");
    setTitle("");
    setWhatBroke("");
    setExpected("");
    setDescription("");
    setScreenshot(null);
    setState({ phase: "idle" });
    setClientError(null);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setTimeout(resetForm, 150);
    }
  }

  async function handleSubmit() {
    setClientError(null);
    const invalid = validate({ type, title, whatBroke, expected, description });
    if (invalid) {
      const fieldLabel =
        invalid.field === "title" ? t("field.title")
        : invalid.field === "whatBroke" ? t("field.whatBroke")
        : invalid.field === "expected" ? t("field.expected")
        : t("field.description");
      const kindKey =
        invalid.kind === "tooLong" ? "validation.tooLong" : "validation.tooShort";
      const minChars =
        invalid.field === "title" ? FEEDBACK_TITLE_MIN : FEEDBACK_DESC_MIN;
      const maxChars = FEEDBACK_TITLE_MAX;
      setClientError(
        t(kindKey, { field: fieldLabel, min: minChars, max: maxChars })
      );
      return;
    }
    setState({ phase: "submitting" });

    const context = collectContext({ locale, consoleLogs: getBuffer() });
    const form = new FormData();
    form.set("type", type);
    form.set("title", title.trim());
    if (type === "bug") {
      form.set("whatBroke", whatBroke.trim());
      form.set("expected", expected.trim());
    } else {
      form.set("description", description.trim());
    }
    form.set("context", JSON.stringify(context));
    if (screenshot) form.set("screenshot", screenshot);

    try {
      const res = await fetch("/api/feedback/github-issue", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setState({ phase: "error", message: data.error || `HTTP ${res.status}` });
        return;
      }
      const ok = data as FeedbackSuccessResponse;
      setState({ phase: "success", issueUrl: ok.issueUrl, issueNumber: ok.issueNumber });
    } catch (err) {
      setState({
        phase: "error",
        message: err instanceof Error ? err.message : "Network error",
      });
    }
  }

  const submitting = state.phase === "submitting";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent
        className="max-w-xl bg-[#0B1120] text-neutral-100 sm:max-w-2xl"
        onPaste={(e) => {
          if (submitting || state.phase === "success") return;
          const items = e.clipboardData?.items;
          if (!items) return;
          for (const item of Array.from(items)) {
            if (item.type.startsWith("image/")) {
              const blob = item.getAsFile();
              if (blob) {
                e.preventDefault();
                setClientError(null);
                const ext = item.type.split("/")[1] || "png";
                const file = new File([blob], `pasted-${Date.now()}.${ext}`, { type: item.type });
                setScreenshot(file);
                return;
              }
            }
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("dialog.title")}</DialogTitle>
        </DialogHeader>

        {state.phase === "success" ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <CheckCircle2Icon className="h-10 w-10 text-green-500" />
            <h3 className="text-lg font-semibold">{t("success.title")}</h3>
            <p className="text-sm text-neutral-300">
              {t("success.body", { n: state.issueNumber })}
            </p>
            <a
              href={state.issueUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-blue-400 hover:underline"
            >
              {t("success.link")} <ExternalLinkIcon className="h-3 w-3" />
            </a>
            <Button variant="outline" onClick={() => handleOpenChange(false)}>
              {t("close")}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Tabs value={type} onValueChange={(v) => setType(v as FeedbackType)}>
              <TabsList className="h-auto bg-[#0B1120] border border-[#2d3136] p-1">
                <TabsTrigger
                  value="bug"
                  className="text-neutral-400 data-[state=active]:bg-[#1e293b] data-[state=active]:text-white data-[state=active]:border-[#3a4558] data-[state=active]:shadow-md"
                >
                  {t("type.bug")}
                </TabsTrigger>
                <TabsTrigger
                  value="feature"
                  className="text-neutral-400 data-[state=active]:bg-[#1e293b] data-[state=active]:text-white data-[state=active]:border-[#3a4558] data-[state=active]:shadow-md"
                >
                  {t("type.feature")}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="bug" className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="fb-title">{t("field.title")}</Label>
                  <Input
                    id="fb-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={FEEDBACK_TITLE_MAX}
                    disabled={submitting}
                    className="border-[#3d4453] bg-[#1a1d21] text-neutral-100 placeholder:text-neutral-500 focus-visible:border-blue-500"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fb-broken">{t("field.whatBroke")}</Label>
                  <Textarea
                    id="fb-broken"
                    value={whatBroke}
                    onChange={(e) => setWhatBroke(e.target.value)}
                    rows={3}
                    disabled={submitting}
                    className="border-[#3d4453] bg-[#1a1d21] text-neutral-100 placeholder:text-neutral-500 focus-visible:border-blue-500"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fb-expected">{t("field.expected")}</Label>
                  <Textarea
                    id="fb-expected"
                    value={expected}
                    onChange={(e) => setExpected(e.target.value)}
                    rows={2}
                    disabled={submitting}
                    className="border-[#3d4453] bg-[#1a1d21] text-neutral-100 placeholder:text-neutral-500 focus-visible:border-blue-500"
                  />
                </div>
              </TabsContent>

              <TabsContent value="feature" className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="fb-title-2">{t("field.title")}</Label>
                  <Input
                    id="fb-title-2"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={FEEDBACK_TITLE_MAX}
                    disabled={submitting}
                    className="border-[#3d4453] bg-[#1a1d21] text-neutral-100 placeholder:text-neutral-500 focus-visible:border-blue-500"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fb-desc">{t("field.description")}</Label>
                  <Textarea
                    id="fb-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={4}
                    disabled={submitting}
                    className="border-[#3d4453] bg-[#1a1d21] text-neutral-100 placeholder:text-neutral-500 focus-visible:border-blue-500"
                  />
                </div>
              </TabsContent>
            </Tabs>

            <ScreenshotUpload
              value={screenshot}
              onChange={setScreenshot}
              onError={(m) => setClientError(m)}
              labels={{
                label: t("screenshot.label"),
                dropHint: t("screenshot.dropHint"),
                remove: t("screenshot.remove"),
                tooLarge: t("screenshot.tooLarge"),
                wrongType: t("screenshot.wrongType"),
                capture: t("screenshot.capture"),
                paste: t("screenshot.paste"),
                captureHint: t("screenshot.captureHint"),
                pasteFailed: t("screenshot.pasteFailed"),
                pasteEmpty: t("screenshot.pasteEmpty"),
              }}
            />

            <details className="rounded border border-[#2d3136] bg-[#1a1d21] p-3 text-xs text-neutral-400">
              <summary className="cursor-pointer">{t("context.label")}</summary>
              <p className="mt-2">{t("context.privacy")}</p>
            </details>

            {clientError && (
              <div className="flex items-center gap-2 rounded border border-red-700 bg-red-950/50 p-2 text-sm text-red-300">
                <AlertCircleIcon className="h-4 w-4" />
                {clientError}
              </div>
            )}
            {state.phase === "error" && (
              <div className="flex items-center gap-2 rounded border border-red-700 bg-red-950/50 p-2 text-sm text-red-300">
                <AlertCircleIcon className="h-4 w-4" />
                {t("error.prefix")}: {state.message}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={submitting}>
                {t("cancel")}
              </Button>
              <Button onClick={handleSubmit} disabled={submitting}>
                {submitting ? t("submitting") : t("submit")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
