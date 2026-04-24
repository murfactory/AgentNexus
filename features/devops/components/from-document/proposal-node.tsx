"use client";
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useState, ReactNode, useRef, useEffect } from "react";
import type { WorkItemKind } from "../../lib/proposal-schema";

const COLORS: Record<WorkItemKind, string> = {
  "Epic": "bg-purple-700",
  "Feature": "bg-indigo-600",
  "Requirement": "bg-blue-600",
  "Task": "bg-yellow-600",
  "Test Case": "bg-emerald-600",
};

interface Props {
  kind: WorkItemKind;
  title: string;
  description?: string;
  children?: ReactNode;
  defaultOpen?: boolean;
  onEditTitle?: (v: string) => void;
  onEditDescription?: (v: string) => void;
  onDelete?: () => void;
  onAddChild?: () => void;
  canAddChild?: boolean;
  extraFooter?: ReactNode;
}

export function ProposalNode(props: Props) {
  const [open, setOpen] = useState(props.defaultOpen ?? true);
  const [editingTitle, setEditingTitle] = useState(false);
  const [editingDesc, setEditingDesc] = useState(false);
  const [titleBuf, setTitleBuf] = useState(props.title);
  const [descBuf, setDescBuf] = useState(props.description ?? "");
  const titleRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setTitleBuf(props.title), [props.title]);
  useEffect(() => setDescBuf(props.description ?? ""), [props.description]);
  useEffect(() => { if (editingTitle) titleRef.current?.focus(); }, [editingTitle]);
  useEffect(() => { if (editingDesc) descRef.current?.focus(); }, [editingDesc]);

  const saveTitle = () => { setEditingTitle(false); if (titleBuf !== props.title) props.onEditTitle?.(titleBuf); };
  const saveDesc = () => { setEditingDesc(false); if (descBuf !== (props.description ?? "")) props.onEditDescription?.(descBuf); };

  return (
    <div className="border-l border-slate-700 pl-3 group">
      <div className="flex items-start gap-2 py-1">
        <button onClick={() => setOpen(!open)} className="mt-0.5 text-slate-500 hover:text-slate-300">
          {props.children ? (open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />) : <span className="inline-block h-4 w-4" />}
        </button>
        <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white ${COLORS[props.kind]}`}>{props.kind}</span>
        <div className="flex-1">
          {editingTitle ? (
            <input
              ref={titleRef}
              value={titleBuf}
              onChange={e => setTitleBuf(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={e => { if (e.key === "Enter") saveTitle(); if (e.key === "Escape") { setTitleBuf(props.title); setEditingTitle(false); } }}
              className="w-full bg-slate-800 border border-slate-600 rounded px-1 text-sm text-slate-100"
            />
          ) : (
            <div className="text-sm text-slate-100 cursor-text" onClick={() => setEditingTitle(true)}>{props.title || <em className="text-slate-500">Klicken zum Bearbeiten</em>}</div>
          )}
          {editingDesc ? (
            <textarea
              ref={descRef}
              value={descBuf}
              onChange={e => setDescBuf(e.target.value)}
              onBlur={saveDesc}
              className="w-full bg-slate-800 border border-slate-600 rounded px-1 text-xs text-slate-300 mt-1"
              rows={3}
            />
          ) : (
            <div className="text-xs text-slate-400 cursor-text" onClick={() => setEditingDesc(true)}>{props.description || <em className="text-slate-600">+ Beschreibung hinzufügen</em>}</div>
          )}
        </div>
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {props.canAddChild && (
            <button onClick={props.onAddChild} title="Unterelement hinzufügen" className="text-slate-500 hover:text-cyan-400">
              <Plus className="h-4 w-4" />
            </button>
          )}
          {props.onDelete && (
            <button onClick={props.onDelete} title="Löschen" className="text-slate-500 hover:text-red-400">
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      {open && props.children && <div className="ml-5">{props.children}</div>}
      {open && props.extraFooter && <div className="ml-5">{props.extraFooter}</div>}
    </div>
  );
}
