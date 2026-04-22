import type { Lead, UserContext } from "./types";

export function canSeeLead(lead: Pick<Lead, "owner_user_id" | "is_private">, user: UserContext): boolean {
    if (user.role === "admin") return true;
    if (!lead.is_private) return true;
    return lead.owner_user_id === user.id;
}

export function canEditLead(lead: Pick<Lead, "owner_user_id">, user: UserContext): boolean {
    if (user.role === "admin") return true;
    return lead.owner_user_id === user.id;
}

export function canDeleteLead(lead: Pick<Lead, "owner_user_id">, user: UserContext): boolean {
    return canEditLead(lead, user);
}
