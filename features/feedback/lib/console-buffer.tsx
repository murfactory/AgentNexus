// features/feedback/lib/console-buffer.tsx
"use client";

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import type { ConsoleEntry } from "./types";
import { FEEDBACK_CONSOLE_BUFFER_SIZE } from "./types";

type BufferRef = { current: ConsoleEntry[] };

const ConsoleBufferContext = createContext<BufferRef | null>(null);

function safeStringify(arg: unknown): string {
  if (typeof arg === "string") return arg.slice(0, 500);
  if (arg instanceof Error) return `${arg.name}: ${arg.message}`.slice(0, 500);
  try {
    const seen = new WeakSet<object>();
    const json = JSON.stringify(arg, (_k, v) => {
      if (typeof v === "object" && v !== null) {
        if (seen.has(v)) return "[Circular]";
        seen.add(v);
      }
      return v;
    });
    return (json ?? String(arg)).slice(0, 500);
  } catch {
    return String(arg).slice(0, 500);
  }
}

export function ConsoleBufferProvider({ children }: { children: ReactNode }) {
  const bufferRef = useRef<ConsoleEntry[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const levels = ["log", "warn", "error", "info"] as const;
    const originals = {} as Record<(typeof levels)[number], (...args: unknown[]) => void>;

    for (const level of levels) {
      originals[level] = console[level].bind(console);
      console[level] = (...args: unknown[]) => {
        originals[level](...args);
        const entry: ConsoleEntry = {
          ts: Date.now(),
          level,
          args: args.map(safeStringify),
        };
        bufferRef.current.push(entry);
        if (bufferRef.current.length > FEEDBACK_CONSOLE_BUFFER_SIZE) {
          bufferRef.current.shift();
        }
      };
    }

    return () => {
      for (const level of levels) {
        console[level] = originals[level];
      }
    };
  }, []);

  return (
    <ConsoleBufferContext.Provider value={bufferRef}>
      {children}
    </ConsoleBufferContext.Provider>
  );
}

let warnedMissingProvider = false;

export function useConsoleBuffer(): () => ConsoleEntry[] {
  const ref = useContext(ConsoleBufferContext);
  if (!ref && process.env.NODE_ENV !== "production" && !warnedMissingProvider) {
    warnedMissingProvider = true;
    // eslint-disable-next-line no-console
    console.warn(
      "[feedback] useConsoleBuffer called without <ConsoleBufferProvider>; feedback submissions will contain no console logs."
    );
  }
  return () => (ref ? [...ref.current] : []);
}
