export const STAGES = [
    { num: 0, key: "tbd",           label_de: "TBD",              label_en: "TBD",            color: "slate" },
    { num: 1, key: "get_in_contact",label_de: "Kontakt aufnehmen",label_en: "Get in Contact", color: "sky" },
    { num: 2, key: "rfp",           label_de: "RFP",              label_en: "RFP",            color: "cyan" },
    { num: 3, key: "discovery",     label_de: "Discovery",        label_en: "Discovery",      color: "teal" },
    { num: 4, key: "demo",          label_de: "Demo",             label_en: "Demo",           color: "indigo" },
    { num: 5, key: "proposal",      label_de: "Angebot",          label_en: "Proposal",       color: "violet" },
    { num: 6, key: "contracts",     label_de: "Vertrag",          label_en: "Contracts",      color: "fuchsia" },
    { num: 7, key: "won",           label_de: "Gewonnen",         label_en: "Won",            color: "emerald" },
    { num: 8, key: "hold",          label_de: "Hold",             label_en: "Hold",           color: "amber" },
    { num: 9, key: "closed",        label_de: "Closed",           label_en: "Closed",         color: "rose" },
] as const;

export type StageNum = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export const CLOSE_REASONS = ["Lost", "Withdrawn", "NoDecision"] as const;
export type CloseReason = typeof CLOSE_REASONS[number];

export function stageByNum(n: number) {
    return STAGES.find(s => s.num === n) ?? STAGES[0];
}
