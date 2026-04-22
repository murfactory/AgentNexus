// features/feedback-worker/lib/types.ts
export type FeedbackJobStatus = "running" | "done" | "escalated" | "failed";
export type FeedbackDecision = "proceed" | "escalate";
export type FeedbackWorkerStatus = "idle" | "running" | "paused";

export type FeedbackEventType =
  | "job-claimed"
  | "analysis-started"
  | "decision"
  | "claude-output"
  | "commit"
  | "pushed"
  | "pr-created"
  | "ci-passed"
  | "merged"
  | "deploy-triggered"
  | "done"
  | "failed"
  | "escalated"
  | "worker-paused";

export interface FeedbackWorkerJob {
  id: string;
  issueNumber: number;
  issueTitle: string;
  issueUrl: string | null;
  workerId: string;
  status: FeedbackJobStatus;
  decision: FeedbackDecision | null;
  startedAt: string;
  finishedAt: string | null;
  prUrl: string | null;
  mergeCommit: string | null;
  deployRunUrl: string | null;
  error: string | null;
}

export interface FeedbackWorkerEvent {
  id: number;
  jobId: string;
  eventType: FeedbackEventType;
  message: string | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export interface FeedbackWorkerInfo {
  workerId: string;
  hostname: string | null;
  lastHeartbeat: string;
  status: FeedbackWorkerStatus;
  registeredAt: string;
  metadata: Record<string, unknown> | null;
  online: boolean;
}

export interface WorkerEventIngestRequest {
  workerId: string;
  issueNumber: number;
  issueTitle: string;
  issueUrl?: string;
  event: FeedbackEventType;
  message?: string;
  payload?: Record<string, unknown>;
  timestamp: string;
}

export interface HeartbeatRequest {
  workerId: string;
  hostname: string;
  status: FeedbackWorkerStatus;
  metadata?: Record<string, unknown>;
}
