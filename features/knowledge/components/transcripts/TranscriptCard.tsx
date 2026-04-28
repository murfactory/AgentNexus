"use client";
import { Link } from "@/i18n/navigation";
import type { MeetingTranscript } from "../../lib/transcripts-api";
import { Loader2, CheckCircle, AlertCircle } from "lucide-react";

interface Props {
  transcript: MeetingTranscript;
  customerName?: string | null; // resolved slug → display name; falls back to slug
  onDelete?: () => void;
}

const STATUS_COLOR: Record<MeetingTranscript["index_status"], string> = {
  pending: "text-gray-400",
  indexing: "text-amber-400",
  ready: "text-emerald-400",
  failed: "text-red-400",
};

function StatusIcon({ status }: { status: MeetingTranscript["index_status"] }) {
  const className = `w-4 h-4 ${STATUS_COLOR[status]}`;
  if (status === "indexing" || status === "pending") return <Loader2 className={`${className} animate-spin`} />;
  if (status === "ready") return <CheckCircle className={className} />;
  return <AlertCircle className={className} />;
}

export function TranscriptCard({ transcript, customerName, onDelete }: Props) {
  const displayDate = transcript.occurred_at
    ? new Date(transcript.occurred_at).toLocaleDateString("de-DE")
    : new Date(transcript.created_at).toLocaleDateString("de-DE");

  const customerLabel = transcript.customer_slug
    ? (customerName ?? transcript.customer_slug)
    : "— kein Kunde —";

  return (
    <div className="rounded-lg border border-[#2d3136] bg-[#1a1d21] p-4 hover:border-blue-500/40 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/knowledge/transcripts/${transcript.id}`} className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-white truncate">{transcript.title}</h3>
          <p className="text-xs text-gray-400 mt-0.5">
            {customerLabel} · {displayDate} · {transcript.chunk_count} chunks
          </p>
        </Link>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-xs">
            <StatusIcon status={transcript.index_status} />
            <span className={STATUS_COLOR[transcript.index_status]}>{transcript.index_status}</span>
          </span>
          {onDelete && (
            <button
              onClick={onDelete}
              className="text-xs text-gray-500 hover:text-red-400"
              title="Löschen"
            >
              ✕
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
