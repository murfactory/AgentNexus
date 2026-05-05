import type { TestCaseStep } from "./test-case-types";

function escapeXml(s: string): string {
    return s.replace(/[<>&'"]/g, (c) => ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        "'": "&apos;",
        "\"": "&quot;",
    }[c]!));
}

/**
 * Build Microsoft.VSTS.TCM.Steps XML for a Test Case.
 *
 * Steps are id=1..N with type=ActionStep. Action goes in the first
 * parameterizedString, Expected in the second. Both wrapped in <P>...</P>
 * (XML-escaped) so DevOps renders them as paragraphs.
 *
 * Use this on the REST path — double-quote attributes are accepted there.
 * (Single-quotes are needed only on the CLI path; we don't use the CLI.)
 */
export function buildStepsXml(steps: TestCaseStep[]): string {
    if (steps.length === 0) return `<steps id="0" last="0"/>`;
    const items = steps
        .map(
            (s, i) => `<step id="${i + 1}" type="ActionStep"><parameterizedString isformatted="true">&lt;P&gt;${escapeXml(s.action)}&lt;/P&gt;</parameterizedString><parameterizedString isformatted="true">&lt;P&gt;${escapeXml(s.expected)}&lt;/P&gt;</parameterizedString><description/></step>`,
        )
        .join("");
    return `<steps id="0" last="${steps.length}">${items}</steps>`;
}
