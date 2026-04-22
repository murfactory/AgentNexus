// features/feedback/lib/types.ts
export type FeedbackType = "bug" | "feature";

export interface ConsoleEntry {
  ts: number;
  level: "log" | "warn" | "error" | "info";
  args: string[];
}

export interface FeedbackContext {
  url: string;
  pathname: string;
  locale: "de" | "en";
  viewport: { w: number; h: number };
  userAgent: string;
  timestamp: string;
  consoleLogs: ConsoleEntry[];
}

export interface FeedbackPayload {
  type: FeedbackType;
  title: string;
  whatBroke?: string;
  expected?: string;
  description?: string;
  context: FeedbackContext;
}

export interface FeedbackSuccessResponse {
  issueUrl: string;
  issueNumber: number;
}

export interface FeedbackErrorResponse {
  error: string;
}

export const FEEDBACK_MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const FEEDBACK_ACCEPTED_MIME = ["image/png", "image/jpeg", "image/webp"] as const;
export const FEEDBACK_TITLE_MIN = 5;
export const FEEDBACK_TITLE_MAX = 120;
export const FEEDBACK_DESC_MIN = 10;
export const FEEDBACK_CONSOLE_BUFFER_SIZE = 50;
