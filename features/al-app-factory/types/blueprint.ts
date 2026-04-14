export interface ProposalField {
    name: string;
    type: string;
    caption: string;
    description: string;
}

export interface ProposalTable {
    id: number;
    name: string;
    fields: ProposalField[];
    keys: string[];
    mockData?: Record<string, any>[];
}

export interface ProposalPageField {
    name: string;
    sourceExpression?: string;
    caption?: string;
    type: "Field" | "Group" | "Part";
    subFields?: ProposalPageField[]; // For groups
}

export interface ProposalPage {
    name: string;
    type: string;
    sourceTable: string;
    caption?: string;
    layout?: ProposalPageField[];
}

export interface ProposalEnum {
    name: string;
    values: string[];
}

export interface ProposalObject {
    id?: number | string;
    name: string;
    type: string;
    description?: string;
    extends?: string;
    publisher?: string;
    version?: string;
    entries?: Record<string, string>; // For translations
}

export interface ProposalDependency {
    id: string;
    name: string;
    publisher: string;
    version: string;
}

export interface ProposalManifest {
    id: string;
    name: string;
    publisher: string;
    version: string;
    brief?: string;
    description?: string;
    privacyStatement?: string;
    EULA?: string;
    help?: string;
    url?: string;
    contextSensitiveHelpUrl?: string;
    showMyCode?: boolean;
    runtime?: string;
}

export interface ProposalBlueprint {
    title: string;
    description: string;
    tables: ProposalTable[];
    pages: ProposalPage[];
    enums: ProposalEnum[];
    tableExtensions?: ProposalObject[];
    pageExtensions?: ProposalObject[];
    enumExtensions?: ProposalObject[];
    codeunits?: ProposalObject[];
    interfaces?: ProposalObject[];
    controlAddins?: ProposalObject[];
    queries?: ProposalObject[];
    reports?: ProposalObject[];
    reportExtensions?: ProposalObject[];
    reportLayouts?: ProposalObject[]; // RDLC, Word, Excel
    xmlPorts?: ProposalObject[];
    permissions?: ProposalObject[];
    permissionSetExtensions?: ProposalObject[];
    translations?: ProposalObject[]; // .xlf
    resources?: ProposalObject[]; // Media, Icons
    dependencies?: ProposalDependency[];
    appManifest?: ProposalManifest;
    diagrams?: string[];
}
