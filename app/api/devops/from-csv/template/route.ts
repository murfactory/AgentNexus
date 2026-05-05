import { requireTileAccess } from "@/shared/lib/auth/tile-access";

export const runtime = "nodejs";

const TEMPLATE_CSV = `Test Case ID;Title;Area;Process;Preconditions;Step No.;Action (Business Central);Expected Result;Expected Outcome;Source
AP-001;Create & Post Purchase Invoice;Finance;Purchasing;Vendor exists; G/L accounts available;1;Open the Purchase Invoice list;The list opens;Invoice posts successfully;Workshop transcript
AP-001;Create & Post Purchase Invoice;Finance;Purchasing;Vendor exists; G/L accounts available;2;Click "+ New" and select vendor;A new invoice draft is created;Invoice posts successfully;Workshop transcript
AP-001;Create & Post Purchase Invoice;Finance;Purchasing;Vendor exists; G/L accounts available;3;Add G/L line, then Post;Posting confirmation appears;Invoice posts successfully;Workshop transcript
`;

export async function GET() {
    const denied = await requireTileAccess("devops");
    if (denied) return denied;
    return new Response(TEMPLATE_CSV, {
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="test-cases-template.csv"`,
            "Cache-Control": "no-store",
        },
    });
}
