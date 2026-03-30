
import { NextRequest, NextResponse } from "next/server";
import { submitFeedback } from "@/features/knowledge/lib/ragas/evaluation";

export async function POST(req: NextRequest) {
    try {
        const { interactionId, feedback } = await req.json();

        if (!interactionId || !feedback) {
            return NextResponse.json({ error: "Missing interactionId or feedback" }, { status: 400 });
        }

        if (feedback !== "thumbs_up" && feedback !== "thumbs_down") {
             return NextResponse.json({ error: "Invalid feedback value" }, { status: 400 });
        }

        await submitFeedback(interactionId, feedback);

        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error("Feedback error:", error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
