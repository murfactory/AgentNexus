// features/feedback/lib/collect-context.ts
import type { ConsoleEntry, FeedbackContext } from "./types";

export function collectContext(params: {
  locale: "de" | "en";
  consoleLogs: ConsoleEntry[];
}): FeedbackContext {
  if (typeof window === "undefined") {
    throw new Error("collectContext must run in the browser");
  }
  return {
    url: window.location.href,
    pathname: window.location.pathname,
    locale: params.locale,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    userAgent: navigator.userAgent,
    timestamp: new Date().toISOString(),
    consoleLogs: params.consoleLogs,
  };
}
