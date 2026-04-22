// features/feedback/components/screenshot-upload.tsx
"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { XIcon, UploadIcon } from "lucide-react";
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
  };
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
