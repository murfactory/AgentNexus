// features/knowledge/components/customer/CustomerChatEmbed.tsx
"use client";
import { useEffect, useRef, useState } from "react";

interface SourceRef {
  source: string;
  citation?: string;
  origin_index?: string | null;
}

interface Msg {
  role: "user" | "assistant";
  content: string;
  sources?: SourceRef[];
}

// The /api/chat route streams the assistant reply as plain text and attaches
// structured sources via the `X-Sources` response header (base64-encoded JSON
// array of { source, citation, origin_index? }). We consume the stream via
// a Reader (same pattern as the Architect-Chat in app/[locale]/knowledge/page.tsx)
// and decode sources from the header after the initial response lands.
function decodeSourcesHeader(header: string | null): SourceRef[] {
  if (!header) return [];
  try {
    let json: string;
    if (typeof window !== "undefined" && window.atob) {
      // UTF-8-safe: atob returns a Latin-1 binary string; decode through TextDecoder
      const bin = window.atob(header);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      json = new TextDecoder("utf-8").decode(bytes);
    } else {
      json = Buffer.from(header, "base64").toString("utf-8");
    }
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as SourceRef[]) : [];
  } catch (e) {
    console.warn("Failed to decode X-Sources header", e);
    return [];
  }
}

export function CustomerChatEmbed({ customerSlug, customerName }: { customerSlug: string; customerName: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Auto-scroll on every message update so streaming replies stay visible.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight });
  }, [messages]);

  async function send() {
    if (!input.trim() || busy) return;
    const userMsg: Msg = { role: "user", content: input };
    setMessages((m) => [...m, userMsg]);
    setInput("");
    setBusy(true);

    // Optimistic placeholder for the streaming assistant reply
    setMessages((m) => [...m, { role: "assistant", content: "" }]);

    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [...messages, userMsg].map((m) => ({ role: m.role, content: m.content })),
          customerSlug,
        }),
      });
      if (!r.ok) throw new Error(await r.text());

      const sources = decodeSourcesHeader(r.headers.get("X-Sources"));

      if (!r.body) {
        // Fallback: no streaming body — read as text
        const text = await r.text();
        setMessages((m) => {
          const next = [...m];
          next[next.length - 1] = { role: "assistant", content: text || "(keine Antwort)", sources };
          return next;
        });
      } else {
        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let assistant = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          assistant += decoder.decode(value);
          setMessages((m) => {
            const next = [...m];
            next[next.length - 1] = { role: "assistant", content: assistant };
            return next;
          });
        }
        setMessages((m) => {
          const next = [...m];
          next[next.length - 1] = {
            role: "assistant",
            content: assistant || "(keine Antwort)",
            sources,
          };
          return next;
        });
      }

      // Scroll is handled by the useEffect above on every messages change.
    } catch (e: any) {
      setMessages((m) => {
        const next = [...m];
        next[next.length - 1] = { role: "assistant", content: `Fehler: ${e.message ?? e}` };
        return next;
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-[560px] flex-col rounded-lg border border-[#2d3136] bg-[#1a1d21]">
      <div className="border-b border-[#2d3136] p-3">
        <h3 className="text-sm font-semibold text-white">Frag mich über {customerName}</h3>
        <p className="text-xs text-gray-500">Antworten kommen aus dem Kunden-Index + globalen Patterns</p>
      </div>
      <div ref={bodyRef} className="flex-1 space-y-4 overflow-y-auto p-3">
        {messages.length === 0 && (
          <p className="text-sm text-gray-500">Beispiel: „Wie handhabt {customerName} den Sales-Prozess?"</p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            <div className={m.role === "user"
              ? "max-w-[80%] rounded-lg bg-blue-600 px-3 py-2 text-sm text-white"
              : "max-w-[80%] rounded-lg border border-[#2d3136] bg-[#0B1120] px-3 py-2 text-sm text-gray-200"}>
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.sources && m.sources.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs text-gray-500">
                  {m.sources.map((s, j) => (
                    <li key={j}>
                      · {s.source}
                      {s.origin_index && (
                        <span className="ml-2 rounded bg-[#2d3136] px-1 text-[10px]">
                          {s.origin_index === "nexus-patterns-global" ? "Global Patterns" : "Kunden-Index"}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-[#2d3136] p-3">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
            placeholder="Frage …"
            disabled={busy}
            className="flex-1 rounded border border-[#2d3136] bg-[#0B1120] px-3 py-2 text-sm text-white"
          />
          <button
            onClick={send}
            disabled={busy || !input.trim()}
            className="rounded bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? "…" : "Senden"}
          </button>
        </div>
      </div>
    </div>
  );
}
