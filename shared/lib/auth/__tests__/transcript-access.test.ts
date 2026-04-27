import { describe, it, expect, vi } from "vitest";

// Stub out server-side modules that can't load in the vitest node environment.
// Only the pure functions are under test; DB/session imports are irrelevant here.
vi.mock("next/server", () => ({ NextResponse: { json: vi.fn() } }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/shared/lib/db/workspace-client", () => ({ getUserByEmail: vi.fn() }));
vi.mock("@/shared/lib/mcp/auth/scope", () => ({ getAllowedCustomerSlugs: vi.fn() }));
vi.mock("@/shared/lib/db/transcripts-client", () => ({ getTranscriptById: vi.fn() }));

import { canReadTranscript, canWriteTranscript } from "../transcript-access";
import type { CustomerAccessContext } from "../customer-access";

const ctx = (over: Partial<CustomerAccessContext> = {}): CustomerAccessContext => ({
  userId: 1,
  email: "user@example.com",
  isAdmin: false,
  allowed: ["acme"],
  ...over,
});

describe("canReadTranscript", () => {
  it("admin always reads", () => {
    expect(canReadTranscript(ctx({ isAdmin: true }), { customer_slug: "secret", uploaded_by: "x" })).toBe(true);
  });
  it("kunden-loses Transcript: jeder mit Knowledge-Tile (passed-in ctx implies tile)", () => {
    expect(canReadTranscript(ctx(), { customer_slug: null, uploaded_by: "stranger" })).toBe(true);
  });
  it("customer-bound: ja wenn slug allowed", () => {
    expect(canReadTranscript(ctx({ allowed: ["acme"] }), { customer_slug: "acme", uploaded_by: "x" })).toBe(true);
  });
  it("customer-bound: nein wenn slug nicht allowed", () => {
    expect(canReadTranscript(ctx({ allowed: ["other"] }), { customer_slug: "acme", uploaded_by: "x" })).toBe(false);
  });
  it("allowed=*: alles ok", () => {
    expect(canReadTranscript(ctx({ allowed: "*" }), { customer_slug: "anything", uploaded_by: "x" })).toBe(true);
  });
});

describe("canWriteTranscript", () => {
  it("admin always writes", () => {
    expect(canWriteTranscript(ctx({ isAdmin: true, email: "admin@x" }), { customer_slug: null, uploaded_by: "other" })).toBe(true);
  });
  it("uploader writes own transcript", () => {
    expect(canWriteTranscript(ctx({ email: "me@x" }), { customer_slug: null, uploaded_by: "me@x" })).toBe(true);
  });
  it("non-uploader, non-admin cannot write", () => {
    expect(canWriteTranscript(ctx({ email: "me@x", isAdmin: false }), { customer_slug: "acme", uploaded_by: "other@x" })).toBe(false);
  });
});
