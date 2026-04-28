// shared/lib/mail/templates/__tests__/feedbackResolved.test.ts
import { describe, it, expect } from "vitest";
import { buildFeedbackResolvedMail } from "../feedbackResolved";

describe("buildFeedbackResolvedMail", () => {
  const base = {
    reporterName: "Christian Winzeler",
    reportType: "bug" as const,
    issueTitle: "[Bug] Notizen werden nicht gespeichert",
    issueNumber: 134,
    issueUrl: "https://github.com/RSM-Digital-Solutions/RSM-Solution-Nexus/issues/134",
    appUrl: "https://rsm-nxs-prd-8r2.azurewebsites.net",
  };

  it("uses bug subject for bug reports", () => {
    const mail = buildFeedbackResolvedMail(base);
    expect(mail.subject).toContain("Bug");
    expect(mail.subject).toContain("bitte testen");
  });

  it("uses feature subject for feature reports", () => {
    const mail = buildFeedbackResolvedMail({ ...base, reportType: "feature" });
    expect(mail.subject).toContain("Feature");
  });

  it("includes reporter name + issue title + issue link in body", () => {
    const mail = buildFeedbackResolvedMail(base);
    expect(mail.html).toContain("Christian Winzeler");
    expect(mail.html).toContain("Notizen werden nicht gespeichert");
    expect(mail.html).toContain(base.issueUrl);
  });

  it("contains the deploy-delay hint", () => {
    const mail = buildFeedbackResolvedMail(base);
    expect(mail.html).toMatch(/falls.*nicht.*sichtbar/i);
  });

  it("contains a no-reply footer notice", () => {
    const mail = buildFeedbackResolvedMail(base);
    expect(mail.html).toMatch(/unbeantwortet/i);
  });
});
