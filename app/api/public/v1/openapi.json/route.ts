// app/api/public/v1/openapi.json/route.ts
import { NextResponse } from "next/server";
export const runtime = "nodejs";

export async function GET() {
  if (process.env.ENABLE_OPENAPI_SPEC !== "true") {
    return NextResponse.json({ error: "OpenAPI spec not enabled" }, { status: 404 });
  }
  return NextResponse.json(OPENAPI_SPEC);
}

const OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: { title: "RSM Knowledge Base API", version: "1.0.0", description: "Internal read + chat access to customer knowledge indices." },
  servers: [{ url: "/api/public/v1/knowledge" }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths: {
    "/customers": {
      get: { summary: "List accessible customers", responses: { "200": { description: "OK" }, "401": { description: "Unauthorized" } } },
    },
    "/customers/{slug}/profile": {
      get: { summary: "Get customer profile + notes", parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" }, "404": { description: "Not found" } } },
    },
    "/search": {
      post: {
        summary: "Semantic search",
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["query"], properties: { slug: { type: "string" }, query: { type: "string" }, topK: { type: "integer" } } } } } },
        responses: { "200": { description: "OK" } },
      },
    },
    "/customers/{slug}/sources/{sourcePath}": {
      get: { summary: "Get full source content", parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }, { name: "sourcePath", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" }, "404": { description: "Not found" } } },
    },
    "/customers/{slug}/ask": {
      post: {
        summary: "Multi-turn chat",
        parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["messages"], properties: { messages: { type: "array" }, threadId: { type: "string" } } } } } },
        responses: { "200": { description: "OK" } },
      },
    },
  },
};
