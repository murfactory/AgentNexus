// features/feedback/components/screenshot-upload.tsx
"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { XIcon, UploadIcon, ClipboardPasteIcon, ScissorsIcon } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import {
  FEEDBACK_ACCEPTED_MIME,
  FEEDBACK_MAX_SCREENSHOT_BYTES,
} from "../lib/types";

interface Props {
  value: File | null;
  onChange: (file: File | null) => void;
  onError: (msg: string) => void;
  labels: {
    label: string;
    dropHint: string;
    remove: string;
    tooLarge: string;
    wrongType: string;
    capture: string;
    paste: string;
    captureHint: string;
    pasteFailed: string;
    pasteEmpty: string;
  };
}

function isWindows(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /Windows/i.test(ua);
}

export function ScreenshotUpload({ value, onChange, onError, labels }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const preview = useMemo(() => (value ? URL.createObjectURL(value) : null), [value]);
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function accept(file: File) {
    if (!FEEDBACK_ACCEPTED_MIME.includes(file.type as (typeof FEEDBACK_ACCEPTED_MIME)[number])) {
      onError(labels.wrongType);
      return;
    }
    if (file.size > FEEDBACK_MAX_SCREENSHOT_BYTES) {
      onError(labels.tooLarge);
      return;
    }
    onChange(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) accept(file);
  }

  async function pasteFromClipboard() {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.read !== "function") {
        onError(labels.pasteFailed);
        return;
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((t) => t.startsWith("image/"));
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = imageType.split("/")[1] || "png";
          const file = new File([blob], `clipboard-${Date.now()}.${ext}`, { type: imageType });
          accept(file);
          return;
        }
      }
      onError(labels.pasteEmpty);
    } catch {
      onError(labels.pasteFailed);
    }
  }

  function openSnippingTool() {
    try {
      // Windows 11 URI scheme — opens Snipping Tool in capture mode.
      // Screenshot auto-copies to clipboard (default Windows setting).
      // On non-Windows or older Windows this may do nothing; paste button is fallback.
      window.location.href = "ms-screenclip:";
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm text-neutral-300">{labels.label}</label>
      {preview ? (
        <div className="relative inline-block rounded-lg border border-[#2d3136] bg-[#1a1d21] p-2">
          <img src={preview} alt="Screenshot preview" className="max-h-48 rounded" />
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={labels.remove}
            className="absolute -right-2 -top-2 rounded-full bg-red-600 p-1 text-white hover:bg-red-500"
          >
            <XIcon className="h-3 w-3" />
          </button>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setDragActive(false);
            }
          }}
          onDrop={handleDrop}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-sm text-neutral-400 transition-colors",
            dragActive
              ? "border-blue-500 bg-blue-500/10"
              : "border-[#2d3136] bg-[#1a1d21] hover:border-[#3d4146]"
          )}
        >
          <UploadIcon className="h-5 w-5" />
          <span>{labels.dropHint}</span>
        </div>
      )}
      {!preview && (
        <div className="flex flex-wrap gap-2">
          {isWindows() && (
            <button
              type="button"
              onClick={openSnippingTool}
              title={labels.captureHint}
              className="inline-flex items-center gap-1.5 rounded border border-[#3d4453] bg-[#1a1d21] px-2.5 py-1.5 text-xs text-neutral-200 transition-colors hover:border-blue-500 hover:bg-blue-500/10"
            >
              <ScissorsIcon className="h-3.5 w-3.5" />
              {labels.capture}
            </button>
          )}
          <button
            type="button"
            onClick={pasteFromClipboard}
            className="inline-flex items-center gap-1.5 rounded border border-[#3d4453] bg-[#1a1d21] px-2.5 py-1.5 text-xs text-neutral-200 transition-colors hover:border-blue-500 hover:bg-blue-500/10"
          >
            <ClipboardPasteIcon className="h-3.5 w-3.5" />
            {labels.paste}
          </button>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={FEEDBACK_ACCEPTED_MIME.join(",")}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) accept(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
