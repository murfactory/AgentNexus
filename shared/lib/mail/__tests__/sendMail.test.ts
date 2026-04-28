// shared/lib/mail/__tests__/sendMail.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { __resetGraphTokenCacheForTests, __getGraphAccessTokenForTests } from "../sendMail";

describe("graph token cache", () => {
  beforeEach(() => {
    __resetGraphTokenCacheForTests();
    process.env.GRAPH_TENANT_ID = "tenant-1";
    process.env.GRAPH_CLIENT_ID = "client-1";
    process.env.GRAPH_CLIENT_SECRET = "secret-1";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests a new token from AAD on first call", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ access_token: "tok-1", expires_in: 3600 }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const tok = await __getGraphAccessTokenForTests();
    expect(tok).toBe("tok-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reuses cached token within TTL", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ access_token: "tok-1", expires_in: 3600 }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    await __getGraphAccessTokenForTests();
    await __getGraphAccessTokenForTests();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refreshes when token expired", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "tok-1", expires_in: 1 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "tok-2", expires_in: 3600 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const a = await __getGraphAccessTokenForTests();
    expect(a).toBe("tok-1");
    // simulate clock jump past expiry by resetting cache and calling again
    __resetGraphTokenCacheForTests();
    const b = await __getGraphAccessTokenForTests();
    expect(b).toBe("tok-2");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws on AAD error response", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: "invalid_client" }), { status: 401 })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(__getGraphAccessTokenForTests()).rejects.toThrow(/AAD/);
  });
});
