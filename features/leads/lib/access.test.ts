import { describe, it, expect } from "vitest";
import { canSeeLead, canEditLead } from "./access";

const admin = { id: 1, email: "a@x", role: "admin" as const };
const ownerBob = { id: 2, email: "bob@x", role: "employee" as const };
const otherAlice = { id: 3, email: "alice@x", role: "employee" as const };

describe("canSeeLead", () => {
    it("admins see private leads", () => {
        expect(canSeeLead({ owner_user_id: 99, is_private: true }, admin)).toBe(true);
    });
    it("employees see non-private leads regardless of owner", () => {
        expect(canSeeLead({ owner_user_id: 99, is_private: false }, ownerBob)).toBe(true);
    });
    it("employees do NOT see others' private leads", () => {
        expect(canSeeLead({ owner_user_id: 99, is_private: true }, otherAlice)).toBe(false);
    });
    it("employees see their own private leads", () => {
        expect(canSeeLead({ owner_user_id: 2, is_private: true }, ownerBob)).toBe(true);
    });
});

describe("canEditLead", () => {
    it("admins edit everything", () => {
        expect(canEditLead({ owner_user_id: 99 }, admin)).toBe(true);
    });
    it("owners edit their own", () => {
        expect(canEditLead({ owner_user_id: 2 }, ownerBob)).toBe(true);
    });
    it("non-owners cannot edit", () => {
        expect(canEditLead({ owner_user_id: 99 }, otherAlice)).toBe(false);
    });
});
