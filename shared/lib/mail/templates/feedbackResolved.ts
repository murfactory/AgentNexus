// shared/lib/mail/templates/feedbackResolved.ts

export interface FeedbackResolvedInput {
  reporterName: string;
  reportType: "bug" | "feature";
  issueTitle: string;
  issueNumber: number;
  issueUrl: string;
  appUrl: string;
}

export interface BuiltMail {
  subject: string;
  html: string;
}

function escape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildFeedbackResolvedMail(input: FeedbackResolvedInput): BuiltMail {
  const kind = input.reportType === "bug" ? "Bug" : "Feature";
  const subject = `Dein gemeldeter ${kind} ist umgesetzt — bitte testen`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;line-height:1.5;color:#1a1d21">
      <p>Hallo ${escape(input.reporterName)},</p>
      <p>dein gemeldeter ${kind} <strong>${escape(input.issueTitle)}</strong>
        (Issue #${input.issueNumber}) ist umgesetzt und bereit zum Testen in
        <a href="${escape(input.appUrl)}">RSM Solution Nexus</a>.</p>
      <p>
        <a href="${escape(input.issueUrl)}"
           style="display:inline-block;padding:10px 16px;background:#0078d4;color:#fff;text-decoration:none;border-radius:4px">
          Zum Issue
        </a>
      </p>
      <p style="color:#555;font-size:13px">
        Falls die Änderung noch nicht sichtbar ist, läuft der Deploy nach Prod gerade —
        in der Regel innerhalb der nächsten Minuten.
      </p>
      <hr style="border:none;border-top:1px solid #ddd;margin:24px 0">
      <p style="color:#888;font-size:12px">
        Diese Mail kommt von einer unbeantworteten Adresse. Bei Rückfragen bitte erneut
        das Feedback-Widget in Nexus nutzen.
      </p>
    </div>
  `.trim();
  return { subject, html };
}
