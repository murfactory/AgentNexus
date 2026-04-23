"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Button } from "@/shared/components/ui/button";
import { Loader2, Plus, Trash2, Star, StarOff, ExternalLink } from "lucide-react";
import type { LeadContact } from "@/features/leads/lib/types";

export function ContactsTab({ leadId, canEdit }: { leadId: string; canEdit: boolean }) {
    const t = useTranslations("Leads");
    const [contacts, setContacts] = useState<LeadContact[]>([]);
    const [loading, setLoading] = useState(true);
    const [adding, setAdding] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/leads/${leadId}/contacts`);
            if (res.ok) {
                const data = await res.json();
                setContacts(data.contacts ?? []);
            }
        } finally {
            setLoading(false);
        }
    }, [leadId]);
    useEffect(() => { load(); }, [load]);

    async function addContact(input: Partial<LeadContact>) {
        const res = await fetch(`/api/leads/${leadId}/contacts`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(input),
        });
        if (res.ok) {
            setAdding(false);
            load();
        }
    }

    async function saveContact(id: string, patch: Partial<LeadContact>) {
        const res = await fetch(`/api/leads/${leadId}/contacts/${id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(patch),
        });
        if (res.ok) load();
    }

    async function removeContact(id: string) {
        if (!confirm(t("contacts.confirmDelete"))) return;
        const res = await fetch(`/api/leads/${leadId}/contacts/${id}`, { method: "DELETE" });
        if (res.ok) load();
    }

    if (loading) return <div className="flex items-center gap-2 text-slate-400"><Loader2 className="w-4 h-4 animate-spin" />Loading…</div>;

    return (
        <div className="space-y-3 max-w-3xl">
            <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">{t("tabs.contacts")}</h2>
                {canEdit && (
                    <Button size="sm" onClick={() => setAdding(true)} className="bg-blue-600 hover:bg-blue-500 text-white">
                        <Plus className="w-3.5 h-3.5 mr-1.5" />{t("contacts.add")}
                    </Button>
                )}
            </div>

            {contacts.length === 0 && !adding && (
                <p className="text-white/60 text-sm">{t("contacts.empty")}</p>
            )}

            {adding && (
                <ContactForm
                    initial={{}}
                    onCancel={() => setAdding(false)}
                    onSave={(input) => addContact(input)}
                    primaryPickable={contacts.length > 0}
                />
            )}

            <div className="space-y-2">
                {contacts.map(c => (
                    <ContactRow
                        key={c.id}
                        contact={c}
                        canEdit={canEdit}
                        onSave={(patch) => saveContact(c.id, patch)}
                        onDelete={() => removeContact(c.id)}
                    />
                ))}
            </div>
        </div>
    );
}

function ContactRow({ contact, canEdit, onSave, onDelete }: {
    contact: LeadContact;
    canEdit: boolean;
    onSave: (patch: Partial<LeadContact>) => void;
    onDelete: () => void;
}) {
    const t = useTranslations("Leads");
    const [editing, setEditing] = useState(false);

    if (editing) {
        return (
            <div className="rounded-md border border-[#2d3136] bg-[#1a1d21] p-3">
                <ContactForm
                    initial={contact}
                    onCancel={() => setEditing(false)}
                    onSave={(input) => { onSave(input); setEditing(false); }}
                    primaryPickable={true}
                />
            </div>
        );
    }

    return (
        <div className="rounded-md border border-[#2d3136] bg-[#1a1d21] p-3 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <span className="text-white font-medium truncate">{contact.name}</span>
                    {contact.is_primary && <span className="inline-flex items-center gap-1 rounded bg-blue-500/15 px-1.5 py-0.5 text-xs text-blue-300 border border-blue-500/40"><Star className="w-3 h-3" />{t("contacts.primaryBadge")}</span>}
                </div>
                {contact.role && <p className="text-white/70 text-sm">{contact.role}</p>}
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {contact.email && <a className="text-white/80 hover:text-blue-300" href={`mailto:${contact.email}`}>{contact.email}</a>}
                    {contact.phone && <a className="text-white/80 hover:text-blue-300" href={`tel:${contact.phone}`}>{contact.phone}</a>}
                    {contact.linkedin && <a className="text-white/80 hover:text-blue-300 inline-flex items-center gap-1" href={contact.linkedin} target="_blank" rel="noreferrer">LinkedIn<ExternalLink className="w-3 h-3" /></a>}
                </div>
                {contact.note && <p className="text-white/50 text-xs italic">{contact.note}</p>}
            </div>
            {canEdit && (
                <div className="flex items-center gap-1 shrink-0">
                    {!contact.is_primary && (
                        <Button variant="ghost" size="icon" onClick={() => onSave({ is_primary: true })} aria-label={t("contacts.makePrimary")} title={t("contacts.makePrimary")} className="hover:bg-white/5">
                            <StarOff className="w-4 h-4 text-white/50" />
                        </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => setEditing(true)} className="text-white/80 hover:text-white hover:bg-white/5">{t("actions.edit")}</Button>
                    <Button variant="ghost" size="icon" onClick={onDelete} aria-label={t("actions.deleteLead")} className="hover:bg-rose-500/10">
                        <Trash2 className="w-4 h-4 text-rose-400" />
                    </Button>
                </div>
            )}
        </div>
    );
}

function ContactForm({ initial, onSave, onCancel, primaryPickable }: {
    initial: Partial<LeadContact>;
    onSave: (input: Partial<LeadContact>) => void | Promise<void>;
    onCancel: () => void;
    primaryPickable: boolean;
}) {
    const t = useTranslations("Leads");
    const [name, setName] = useState(initial.name ?? "");
    const [role, setRole] = useState(initial.role ?? "");
    const [email, setEmail] = useState(initial.email ?? "");
    const [phone, setPhone] = useState(initial.phone ?? "");
    const [linkedin, setLinkedin] = useState(initial.linkedin ?? "");
    const [note, setNote] = useState(initial.note ?? "");
    const [isPrimary, setIsPrimary] = useState(!!initial.is_primary);
    const [saving, setSaving] = useState(false);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!name.trim()) return;
        setSaving(true);
        try {
            await onSave({
                name: name.trim(),
                role: role || null,
                email: email || null,
                phone: phone || null,
                linkedin: linkedin || null,
                note: note || null,
                is_primary: isPrimary,
            });
        } finally {
            setSaving(false);
        }
    }

    return (
        <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-md border border-[#2d3136] bg-[#1a1d21] p-4">
            <div>
                <Label className="text-white/60 text-xs">{t("fields.name")} *</Label>
                <Input value={name} onChange={e => setName(e.target.value)} required autoFocus />
            </div>
            <div>
                <Label className="text-white/60 text-xs">{t("fields.role")}</Label>
                <Input value={role ?? ""} onChange={e => setRole(e.target.value)} />
            </div>
            <div>
                <Label className="text-white/60 text-xs">{t("fields.email")}</Label>
                <Input type="email" value={email ?? ""} onChange={e => setEmail(e.target.value)} />
            </div>
            <div>
                <Label className="text-white/60 text-xs">{t("fields.phone")}</Label>
                <Input value={phone ?? ""} onChange={e => setPhone(e.target.value)} />
            </div>
            <div className="md:col-span-2">
                <Label className="text-white/60 text-xs">LinkedIn</Label>
                <Input value={linkedin ?? ""} onChange={e => setLinkedin(e.target.value)} placeholder="https://linkedin.com/in/..." />
            </div>
            <div className="md:col-span-2">
                <Label className="text-white/60 text-xs">{t("contacts.note")}</Label>
                <Input value={note ?? ""} onChange={e => setNote(e.target.value)} />
            </div>
            {primaryPickable && (
                <div className="md:col-span-2 flex items-center gap-2">
                    <input type="checkbox" id="primary" checked={isPrimary} onChange={e => setIsPrimary(e.target.checked)} className="accent-blue-500" />
                    <Label htmlFor="primary" className="text-white/80 text-sm cursor-pointer">{t("contacts.makePrimary")}</Label>
                </div>
            )}
            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>{t("actions.cancel")}</Button>
                <Button type="submit" disabled={saving || !name.trim()} className="bg-blue-600 hover:bg-blue-500 text-white">
                    {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{t("actions.save")}
                </Button>
            </div>
        </form>
    );
}
