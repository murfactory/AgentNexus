// Hardcoded ADO Custom Work Item Type configuration.
// Falls die Reference Names im RSM-ADO-Tenant abweichen, hier anpassen +
// redeployen. Setup-Anleitung: docs/projektplaner-devops-setup.md.

export const ADO_DECISION_WIT_TYPE = "Decision";
export const ADO_RISK_WIT_TYPE = "Risk";

export const ADO_FIELDS = {
  decisionDate: "Custom.DecisionDate",
  probability: "Custom.Probability",
  impact: "Custom.Impact",
  identifiedDate: "Custom.IdentifiedDate",
  mitigationPlan: "Custom.MitigationPlan",
} as const;

export type RiskLevel = "Low" | "Medium" | "High";

export function riskScore(p: RiskLevel | null, i: RiskLevel | null): number {
  const v = (l: RiskLevel | null): number =>
    l === "High" ? 3 : l === "Medium" ? 2 : l === "Low" ? 1 : 0;
  return v(p) * v(i);
}
