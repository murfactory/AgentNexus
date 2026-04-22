import type { StageNum, CloseReason } from "./stages";

export type Lead = {
    id: string;
    company_name: string;
    website: string | null;
    industry: string | null;
    employee_range: string | null;
    country: string | null;
    hq_city: string | null;
    stage: StageNum;
    close_reason: CloseReason | null;
    owner_user_id: number;
    is_private: boolean;
    notes_md: string | null;
    enrichment_json: string | null;
    enriched_at: string | null;
    created_by: number;
    created_at: string;
    updated_at: string;
};

export type LeadContact = {
    id: string;
    lead_id: string;
    name: string;
    role: string | null;
    email: string | null;
    phone: string | null;
    linkedin: string | null;
    is_primary: boolean;
    note: string | null;
    created_at: string;
    updated_at: string;
};

export type LeadStageHistoryEntry = {
    id: string;
    lead_id: string;
    from_stage: StageNum | null;
    to_stage: StageNum;
    close_reason: CloseReason | null;
    changed_by: number;
    changed_by_name?: string;
    changed_at: string;
};

export type LeadListItem = Lead & {
    owner_name: string;
    primary_contact_name: string | null;
};

export type LeadDetail = Lead & {
    owner_name: string;
    contacts: LeadContact[];
    stage_history: LeadStageHistoryEntry[];
};

export type UserContext = { id: number; email: string; role: "admin" | "employee" };
