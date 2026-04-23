export const INDUSTRIES = [
    "Maschinen- & Anlagenbau",
    "Automobil & Zulieferer",
    "Chemie & Pharma",
    "Lebensmittel & Getränke",
    "Handel & E-Commerce",
    "Konsumgüter",
    "Bau & Baustoffe",
    "Immobilien",
    "Logistik & Transport",
    "Energie & Versorger",
    "Banken & Finanzdienstleistungen",
    "Versicherungen",
    "IT & Software",
    "Telekommunikation & Medien",
    "Professional Services",
    "Gesundheitswesen",
    "Öffentliche Hand & Non-Profit",
    "Tourismus & Gastronomie",
    "Land- & Forstwirtschaft",
    "Sonstige",
] as const;

export type Industry = typeof INDUSTRIES[number];
