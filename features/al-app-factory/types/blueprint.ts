export interface ProposalField {
    name: string;
    type: string;
    caption: string;
    description: string;
    /** New: typed properties for deterministic AL generation */
    properties?: FieldProperties;
}

export interface ProposalTable {
    id: number;
    name: string;
    fields: ProposalField[];
    keys: string[];
    mockData?: Record<string, any>[];
    /** New: table type classification */
    tableType?: "Normal" | "Temporary" | "CRM";
    caption?: string;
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
    /** Legacy flat layout — kept for backward compat, generator prefers layoutGroups if set */
    layout?: ProposalPageField[];
    /** New: structured layout with groups */
    layoutGroups?: PageLayoutGroup[];
    /** New: page actions */
    actions?: PageAction[];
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
    /** New for codeunits */
    procedures?: ProposalProcedure[];
    subType?: CodeunitSubType;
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
    /** New: ID registry for regeneration-stable IDs */
    idRegistry?: IdRegistry;
}

// --- ID Registry for preserving IDs across regenerations ---
export interface IdRegistry {
    tables: Record<string, number>;
    pages: Record<string, number>;
    codeunits: Record<string, number>;
    enums: Record<string, number>;
    queries?: Record<string, number>;
    reports?: Record<string, number>;
    xmlPorts?: Record<string, number>;
    tableExtensions?: Record<string, number>;
    pageExtensions?: Record<string, number>;
    /** Field IDs keyed as "TableName.FieldName" */
    fields: Record<string, number>;
    nextId: number;
}

// --- Typed field properties (replaces free-text strings) ---
export type ALFieldType =
    | "Code" | "Text" | "Integer" | "BigInteger" | "Decimal"
    | "Boolean" | "Date" | "Time" | "DateTime" | "Duration"
    | "GUID" | "Blob" | "Media" | "MediaSet"
    | "Option" | "Enum" | "Record";

export interface FieldProperties {
    mandatory?: boolean;
    editable?: boolean;
    minValue?: number | string;
    maxValue?: number | string;
    initValue?: string;
    /** For Option fields: comma-separated members */
    optionMembers?: string;
    /** For Enum fields: referenced enum name */
    enumName?: string;
    /** For Record fields: referenced table name */
    recordName?: string;
    /** For Code/Integer with TableRelation */
    tableRelation?: string;
    /** Data classification */
    dataClassification?: "CustomerContent" | "EndUserIdentifiableInformation" | "SystemMetadata" | "OrganizationIdentifiableInformation" | "ToBeClassified";
}

export type PageType =
    | "Card" | "List" | "Document" | "Worksheet" | "ListPart" | "CardPart"
    | "ListPlus" | "ConfirmationDialog" | "StandardDialog" | "NavigatePage"
    | "API" | "RoleCenter" | "HeadlinePart";

export interface PageLayoutGroup {
    caption: string;
    fields: { name: string; caption?: string; editable?: boolean }[];
    subGroups?: PageLayoutGroup[];
}

export interface PageAction {
    name: string;
    caption: string;
    trigger: "OnAction" | "OnClick";
    image?: string;
    promoted?: boolean;
    promotedCategory?: "New" | "Process" | "Report" | "Category4" | "Category5" | "Category6";
}

export interface ProposalProcedure {
    name: string;
    parameters: { name: string; type: string; byReference?: boolean }[];
    returnType?: string;
    visibility?: "local" | "internal" | "public";
    /** Optional description used as XML doc + AI hint */
    description?: string;
}

export type CodeunitSubType = "Normal" | "Test" | "Install" | "Upgrade" | "TestRunner";
