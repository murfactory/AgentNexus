'use client';

import React, { useState, useMemo } from 'react';
import { ChevronDown, ChevronRight, Search, GripVertical, Layout, RefreshCcw, Layers } from 'lucide-react';
import type { AgentRole, AgentSkill, FlowTemplate } from '@/features/swarm/lib/types-v2';

// ---------------------
// Props
// ---------------------

interface FlowSidebarProps {
    roles: AgentRole[];
    skills: AgentSkill[];
    templates: FlowTemplate[];
    onLoadTemplate: (template: FlowTemplate) => void;
}

// ---------------------
// Category color map
// ---------------------

const CATEGORY_COLORS: Record<string, string> = {
    analysis: '#60A5FA',
    coding: '#34D399',
    writing: '#A78BFA',
    research: '#F59E0B',
    testing: '#F472B6',
    review: '#22D3EE',
    planning: '#FB923C',
    default: '#94A3B8',
};

function getCategoryColor(category: string | null): string {
    if (!category) return CATEGORY_COLORS.default;
    return CATEGORY_COLORS[category.toLowerCase()] ?? CATEGORY_COLORS.default;
}

// ---------------------
// Collapsible Section
// ---------------------

function SidebarSection({
    title,
    count,
    defaultOpen = true,
    children,
}: {
    title: string;
    count?: number;
    defaultOpen?: boolean;
    children: React.ReactNode;
}) {
    const [open, setOpen] = useState(defaultOpen);

    return (
        <div className="flex flex-col min-h-0">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200 transition-colors w-full text-left flex-shrink-0"
            >
                {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                {title}
                {count != null && (
                    <span className="ml-auto text-[10px] text-slate-600 font-normal">{count}</span>
                )}
            </button>
            {open && (
                <div className="overflow-y-auto flex-1 px-2 pb-2 space-y-1 scrollbar-thin scrollbar-thumb-white/5">
                    {children}
                </div>
            )}
        </div>
    );
}

// ---------------------
// Draggable Role Card
// ---------------------

function RoleCard({ role }: { role: AgentRole }) {
    const isSupervisor = role.permissions.can_spawn_agents;

    function handleDragStart(e: React.DragEvent) {
        const payload = {
            role_id: role.id,
            role_name: role.name,
            role_color: role.color,
            role_gradient: role.gradient,
            role_icon_emoji: role.icon_emoji,
            type: 'agent' as const,
        };
        e.dataTransfer.setData('application/reactflow-role', JSON.stringify(payload));
        e.dataTransfer.effectAllowed = 'move';
    }

    return (
        <div
            draggable
            onDragStart={handleDragStart}
            className="flex items-center gap-2 px-2 py-2 rounded-lg bg-[#151921] border border-white/5 hover:border-white/10 cursor-grab active:cursor-grabbing transition-colors group"
        >
            <GripVertical className="w-3.5 h-3.5 text-slate-600 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />

            {/* Color indicator */}
            <div
                className="w-1.5 h-6 rounded-full flex-shrink-0"
                style={{ backgroundColor: role.color }}
            />

            {/* Icon + Name */}
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {role.icon_emoji && (
                    <span className="text-sm flex-shrink-0">{role.icon_emoji}</span>
                )}
                <span className="text-xs text-slate-300 truncate">{role.name}</span>
            </div>

            {/* Badges */}
            <div className="flex items-center gap-1 flex-shrink-0">
                {isSupervisor && (
                    <RefreshCcw
                        className="w-3 h-3 text-slate-500"
                        title="Supervisor (loop)"
                    />
                )}
                {role.is_system && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-slate-500 font-medium">
                        System
                    </span>
                )}
            </div>
        </div>
    );
}

// ---------------------
// Dynamic Pool Card
// ---------------------

function DynamicPoolCard() {
    function handleDragStart(e: React.DragEvent) {
        const payload = {
            role_id: '__dynamic_pool__',
            role_name: 'Dynamic Pool',
            role_color: '#64748b',
            role_gradient: 'from-slate-500 to-slate-700',
            role_icon_emoji: null,
            type: 'dynamic_pool' as const,
        };
        e.dataTransfer.setData('application/reactflow-role', JSON.stringify(payload));
        e.dataTransfer.effectAllowed = 'move';
    }

    return (
        <div
            draggable
            onDragStart={handleDragStart}
            className="flex items-center gap-2 px-2 py-2 rounded-lg bg-[#151921] border border-dashed border-white/10 hover:border-white/20 cursor-grab active:cursor-grabbing transition-colors group"
        >
            <GripVertical className="w-3.5 h-3.5 text-slate-600 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
            <Layers className="w-4 h-4 text-slate-500 flex-shrink-0" />
            <span className="text-xs text-slate-400">Dynamic Pool</span>
        </div>
    );
}

// ---------------------
// Draggable Skill Pill
// ---------------------

function SkillPill({ skill }: { skill: AgentSkill }) {
    const color = getCategoryColor(skill.category);

    function handleDragStart(e: React.DragEvent) {
        const payload = {
            skill_id: skill.id,
            skill_name: skill.name,
        };
        e.dataTransfer.setData('application/reactflow-skill', JSON.stringify(payload));
        e.dataTransfer.effectAllowed = 'move';
    }

    return (
        <div
            draggable
            onDragStart={handleDragStart}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-white/5 border border-white/5 hover:border-white/10 cursor-grab active:cursor-grabbing transition-colors group"
        >
            <GripVertical className="w-2.5 h-2.5 text-slate-600 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
            {skill.category && (
                <span
                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: color }}
                />
            )}
            <span className="text-[10px] text-slate-400">{skill.name}</span>
        </div>
    );
}

// ---------------------
// Template Card
// ---------------------

function TemplateCard({
    template,
    onClick,
}: {
    template: FlowTemplate;
    onClick: () => void;
}) {
    const nodeCount = template.flow_graph?.nodes?.length ?? 0;

    return (
        <button
            type="button"
            onClick={onClick}
            className="w-full flex items-center gap-2 px-2 py-2 rounded-lg bg-[#151921] border border-white/5 hover:border-white/10 hover:bg-[#1a1f2e] transition-colors text-left"
        >
            <Layout className="w-4 h-4 text-slate-500 flex-shrink-0" />
            <div className="min-w-0 flex-1">
                <span className="text-xs text-slate-300 truncate block">{template.name}</span>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-500">
                    {nodeCount} {nodeCount === 1 ? 'node' : 'nodes'}
                </span>
                {template.is_published && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-medium">
                        Published
                    </span>
                )}
            </div>
        </button>
    );
}

// ---------------------
// FlowSidebar Component
// ---------------------

export function FlowSidebar({ roles, skills, templates, onLoadTemplate }: FlowSidebarProps) {
    const [searchQuery, setSearchQuery] = useState('');

    // Filter roles by search query
    const filteredRoles = useMemo(() => {
        if (!searchQuery.trim()) return roles;
        const q = searchQuery.toLowerCase();
        return roles.filter((r) => r.name.toLowerCase().includes(q));
    }, [roles, searchQuery]);

    // Group skills by category
    const skillsByCategory = useMemo(() => {
        const grouped: Record<string, AgentSkill[]> = {};
        for (const skill of skills) {
            const key = skill.category ?? 'Uncategorized';
            if (!grouped[key]) grouped[key] = [];
            grouped[key].push(skill);
        }
        return grouped;
    }, [skills]);

    const categoryKeys = useMemo(() => Object.keys(skillsByCategory).sort(), [skillsByCategory]);

    return (
        <aside className="w-[260px] flex-shrink-0 bg-[#0D1526] border-r border-white/5 flex flex-col h-full overflow-hidden">
            {/* Search input */}
            <div className="px-3 pt-3 pb-2 flex-shrink-0">
                <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 pointer-events-none" />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter roles..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#151921] border border-white/5 rounded-lg text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-white/10 transition-colors"
                    />
                </div>
            </div>

            {/* Sections */}
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                {/* Roles */}
                <SidebarSection title="Roles" count={filteredRoles.length} defaultOpen>
                    {filteredRoles.map((role) => (
                        <RoleCard key={role.id} role={role} />
                    ))}
                    <DynamicPoolCard />
                </SidebarSection>

                {/* Divider */}
                <div className="border-t border-white/5 flex-shrink-0" />

                {/* Skills */}
                <SidebarSection title="Skills" count={skills.length} defaultOpen>
                    {categoryKeys.length > 0 ? (
                        categoryKeys.map((category) => (
                            <div key={category} className="space-y-1">
                                <span
                                    className="text-[9px] font-semibold uppercase tracking-wider px-1 block"
                                    style={{ color: getCategoryColor(category) }}
                                >
                                    {category}
                                </span>
                                <div className="flex flex-wrap gap-1">
                                    {skillsByCategory[category].map((skill) => (
                                        <SkillPill key={skill.id} skill={skill} />
                                    ))}
                                </div>
                            </div>
                        ))
                    ) : (
                        <span className="text-[10px] text-slate-600 italic px-1">No skills available</span>
                    )}
                </SidebarSection>

                {/* Divider */}
                <div className="border-t border-white/5 flex-shrink-0" />

                {/* Templates */}
                <SidebarSection title="Templates" count={templates.length} defaultOpen={false}>
                    {templates.length > 0 ? (
                        templates.map((tpl) => (
                            <TemplateCard
                                key={tpl.id}
                                template={tpl}
                                onClick={() => onLoadTemplate(tpl)}
                            />
                        ))
                    ) : (
                        <span className="text-[10px] text-slate-600 italic px-1">No templates saved</span>
                    )}
                </SidebarSection>
            </div>
        </aside>
    );
}
