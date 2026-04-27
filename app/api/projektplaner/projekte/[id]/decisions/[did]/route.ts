import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GONE_BODY = {
  error: "moved_to_devops",
  message:
    "Decisions/Risks werden jetzt aus Azure DevOps gelesen. Setup-Anleitung: docs/projektplaner-devops-setup.md",
  new_endpoints: {
    decisions: "GET /api/projektplaner/projekte/[id]/devops/decisions",
    risks: "GET /api/projektplaner/projekte/[id]/devops/risks",
  },
} as const;

function gone() {
  return NextResponse.json(GONE_BODY, { status: 410 });
}

export async function GET() { return gone(); }
export async function POST() { return gone(); }
export async function PUT() { return gone(); }
export async function PATCH() { return gone(); }
export async function DELETE() { return gone(); }
