'use client';

import React, { useState, useEffect, useCallback } from 'react';
import type { CodeExecution } from '@/features/swarm/lib/types-v2';
import {
    GitBranch,
    GitCommitHorizontal,
    FileCode,
    Terminal,
    ChevronDown,
    ChevronRight,
    Clock,
    AlertCircle,
    CheckCircle,
    X,
} from 'lucide-react';

// ---------------------
// Props
// ---------------------

interface GitPanelProps {
    swarmId: string;
    gitBranch: string | null;
    gitRepoPath: string | null;
    executions?: CodeExecution[];
}

// ---------------------
// API response shapes (placeholder)
// ---------------------

interface GitCommit {
    sha: string;
    message: string;
    author: string;
    date: string;
    tags?: string[];
}

interface GitFile {
    path: string;
    type: 'file' | 'directory';
}

interface GitDiff {
    files: { path: string; patch: string }[];
}

type SubTab = 'commits' | 'files' | 'executions';

// ---------------------
// Helpers
// ---------------------

function relativeTime(dateStr: string): string {
    const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
}

const LANG_BADGE: Record<string, { bg: string; text: string }> = {
    python: { bg: 'bg-yellow-900/40', text: 'text-yellow-400' },
    javascript: { bg: 'bg-amber-900/40', text: 'text-amber-300' },
    shell: { bg: 'bg-green-900/40', text: 'text-green-400' },
};

// ---------------------
// Component
// ---------------------

export function GitPanel({ swarmId, gitBranch, gitRepoPath, executions = [] }: GitPanelProps) {
    const [subTab, setSubTab] = useState<SubTab>('commits');
    const [commits, setCommits] = useState<GitCommit[]>([]);
    const [files, setFiles] = useState<GitFile[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [expandedCommit, setExpandedCommit] = useState<string | null>(null);
    const [commitDiff, setCommitDiff] = useState<GitDiff | null>(null);
    const [expandedExec, setExpandedExec] = useState<string | null>(null);
    const [expandedFile, setExpandedFile] = useState<string | null>(null);
    const [fileContent, setFileContent] = useState<string | null>(null);

    const isConfigured = !!gitBranch;

    // ---------------------
    // Fetch commits
    // ---------------------
    const fetchCommits = useCallback(async () => {
        if (!isConfigured) return;
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`/api/swarm/v2/${swarmId}/git/log`);
            if (!res.ok) {
                if (res.status === 404) {
                    setError('Git-API nicht verfügbar');
                } else {
                    setError(`Fehler ${res.status}`);
                }
                return;
            }
            const data = await res.json();
            setCommits(data.commits ?? []);
        } catch {
            setError('Git-API nicht erreichbar');
        } finally {
            setLoading(false);
        }
    }, [swarmId, isConfigured]);

    // ---------------------
    // Fetch files
    // ---------------------
    const fetchFiles = useCallback(async () => {
        if (!isConfigured) return;
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`/api/swarm/v2/${swarmId}/git/files`);
            if (!res.ok) {
                if (res.status === 404) {
                    setError('Git-API nicht verfügbar');
                } else {
                    setError(`Fehler ${res.status}`);
                }
                return;
            }
            const data = await res.json();
            setFiles(data.files ?? []);
        } catch {
            setError('Git-API nicht erreichbar');
        } finally {
            setLoading(false);
        }
    }, [swarmId, isConfigured]);

    // ---------------------
    // Fetch diff for a commit
    // ---------------------
    const fetchDiff = useCallback(
        async (sha: string) => {
            try {
                const res = await fetch(`/api/swarm/v2/${swarmId}/git/diff/${sha}`);
                if (!res.ok) {
                    setCommitDiff(null);
                    return;
                }
                const data = await res.json();
                setCommitDiff(data);
            } catch {
                setCommitDiff(null);
            }
        },
        [swarmId],
    );

    // ---------------------
    // Fetch file content
    // ---------------------
    const fetchFileContent = useCallback(
        async (path: string) => {
            try {
                const res = await fetch(
                    `/api/swarm/v2/${swarmId}/git/file?path=${encodeURIComponent(path)}`,
                );
                if (!res.ok) {
                    setFileContent(null);
                    return;
                }
                const data = await res.json();
                setFileContent(data.content ?? null);
            } catch {
                setFileContent(null);
            }
        },
        [swarmId],
    );

    // Fetch data when sub-tab changes
    useEffect(() => {
        if (subTab === 'commits') fetchCommits();
        if (subTab === 'files') fetchFiles();
    }, [subTab, fetchCommits, fetchFiles]);

    const toggleCommit = (sha: string) => {
        if (expandedCommit === sha) {
            setExpandedCommit(null);
            setCommitDiff(null);
        } else {
            setExpandedCommit(sha);
            fetchDiff(sha);
        }
    };

    const toggleFile = (path: string) => {
        if (expandedFile === path) {
            setExpandedFile(null);
            setFileContent(null);
        } else {
            setExpandedFile(path);
            fetchFileContent(path);
        }
    };

    // ---------------------
    // Not configured state
    // ---------------------
    if (!isConfigured) {
        return (
            <div className="flex flex-col h-full bg-[#0D1526] items-center justify-center text-slate-600 gap-3 px-6">
                <div className="w-10 h-10 rounded-full bg-slate-800/50 flex items-center justify-center">
                    <GitBranch className="w-5 h-5 text-slate-700" />
                </div>
                <span className="text-xs text-center leading-relaxed">
                    Git nicht konfiguriert
                </span>
                <span className="text-[10px] text-slate-700 text-center">
                    Repo-Pfad im Flow-Editor setzen, um Git-Integration zu aktivieren.
                </span>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full bg-[#0D1526]">
            {/* Branch info */}
            <div className="px-3 py-2 border-b border-white/5 flex items-center gap-2">
                <GitBranch className="w-3 h-3 text-purple-400" />
                <span className="text-[10px] font-mono text-purple-300 truncate">
                    {gitBranch}
                </span>
                {gitRepoPath && (
                    <span className="text-[9px] text-slate-600 truncate ml-auto" title={gitRepoPath}>
                        {gitRepoPath.split('/').pop()}
                    </span>
                )}
            </div>

            {/* Sub-tab bar */}
            <div className="flex border-b border-white/5">
                {([
                    { key: 'commits' as SubTab, label: 'Commits', icon: GitCommitHorizontal, count: commits.length },
                    { key: 'files' as SubTab, label: 'Files', icon: FileCode, count: files.length },
                    { key: 'executions' as SubTab, label: 'Executions', icon: Terminal, count: executions.length },
                ]).map(tab => {
                    const Icon = tab.icon;
                    const isActive = subTab === tab.key;
                    return (
                        <button
                            key={tab.key}
                            onClick={() => setSubTab(tab.key)}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-[10px] font-medium transition-colors border-b-2
                                ${isActive
                                    ? 'text-cyan-400 border-cyan-400'
                                    : 'text-slate-500 border-transparent hover:text-slate-300'
                                }`}
                        >
                            <Icon className="w-3 h-3" />
                            {tab.label}
                            {tab.count > 0 && (
                                <span className="text-[8px] bg-slate-700/60 text-slate-400 px-1 py-px rounded-full">
                                    {tab.count}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Content area */}
            <div className="flex-1 overflow-y-auto custom-scrollbar">
                {loading && (
                    <div className="flex items-center justify-center py-8">
                        <div className="w-5 h-5 border-2 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin" />
                    </div>
                )}

                {error && !loading && (
                    <div className="flex flex-col items-center justify-center py-8 text-slate-600 gap-2 px-4">
                        <AlertCircle className="w-5 h-5 text-slate-700" />
                        <span className="text-[10px] text-center">{error}</span>
                    </div>
                )}

                {/* ---- Commits sub-tab ---- */}
                {subTab === 'commits' && !loading && !error && (
                    <div className="px-3 py-2 space-y-1">
                        {commits.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-8 text-slate-600 gap-2">
                                <GitCommitHorizontal className="w-5 h-5 text-slate-700" />
                                <span className="text-[10px]">Noch keine Commits</span>
                            </div>
                        ) : (
                            commits.map(commit => (
                                <div key={commit.sha}>
                                    <button
                                        onClick={() => toggleCommit(commit.sha)}
                                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-white/3 transition-colors group"
                                    >
                                        <div className="flex items-center gap-2">
                                            {expandedCommit === commit.sha ? (
                                                <ChevronDown className="w-3 h-3 text-slate-600 shrink-0" />
                                            ) : (
                                                <ChevronRight className="w-3 h-3 text-slate-600 shrink-0" />
                                            )}
                                            <span className="text-[10px] font-mono text-cyan-500/80">
                                                {commit.sha.slice(0, 7)}
                                            </span>
                                            <span className="text-[11px] text-slate-300 truncate flex-1">
                                                {commit.message}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 mt-1 ml-5">
                                            <span className="text-[9px] text-slate-600">
                                                {commit.author}
                                            </span>
                                            <span className="text-[9px] text-slate-700 flex items-center gap-0.5">
                                                <Clock className="w-2.5 h-2.5" />
                                                {relativeTime(commit.date)}
                                            </span>
                                            {commit.tags?.map(tag => (
                                                <span
                                                    key={tag}
                                                    className="text-[8px] bg-purple-900/40 text-purple-300 px-1.5 py-px rounded-full"
                                                >
                                                    {tag}
                                                </span>
                                            ))}
                                        </div>
                                    </button>

                                    {/* Expanded diff */}
                                    {expandedCommit === commit.sha && (
                                        <div className="ml-5 mt-1 mb-2 rounded-lg bg-slate-950/60 border border-white/5 p-3 overflow-x-auto">
                                            {commitDiff ? (
                                                commitDiff.files.map(f => (
                                                    <div key={f.path} className="mb-2 last:mb-0">
                                                        <div className="text-[9px] font-mono text-slate-500 mb-1">
                                                            {f.path}
                                                        </div>
                                                        <pre className="text-[10px] font-mono text-slate-400 whitespace-pre-wrap leading-relaxed">
                                                            {f.patch}
                                                        </pre>
                                                    </div>
                                                ))
                                            ) : (
                                                <span className="text-[10px] text-slate-600">
                                                    Diff wird geladen...
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                )}

                {/* ---- Files sub-tab ---- */}
                {subTab === 'files' && !loading && !error && (
                    <div className="px-3 py-2 space-y-0.5">
                        {files.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-8 text-slate-600 gap-2">
                                <FileCode className="w-5 h-5 text-slate-700" />
                                <span className="text-[10px]">Keine Dateien gefunden</span>
                            </div>
                        ) : (
                            files.map(file => (
                                <div key={file.path}>
                                    <button
                                        onClick={() => toggleFile(file.path)}
                                        className="w-full text-left flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-white/3 transition-colors"
                                    >
                                        <FileCode className="w-3 h-3 text-slate-600 shrink-0" />
                                        <span className="text-[11px] font-mono text-slate-400 truncate">
                                            {file.path}
                                        </span>
                                    </button>

                                    {/* Expanded file content */}
                                    {expandedFile === file.path && (
                                        <div className="ml-5 mt-1 mb-2 rounded-lg bg-slate-950/60 border border-white/5 overflow-hidden">
                                            <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/5">
                                                <span className="text-[9px] font-mono text-slate-500">
                                                    {file.path}
                                                </span>
                                                <button
                                                    onClick={() => {
                                                        setExpandedFile(null);
                                                        setFileContent(null);
                                                    }}
                                                    className="p-0.5 rounded hover:bg-white/10 text-slate-600 hover:text-white transition-colors"
                                                >
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </div>
                                            <pre className="p-3 text-[10px] font-mono text-slate-400 whitespace-pre-wrap leading-relaxed max-h-[300px] overflow-y-auto custom-scrollbar">
                                                {fileContent ?? 'Inhalt wird geladen...'}
                                            </pre>
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                )}

                {/* ---- Executions sub-tab ---- */}
                {subTab === 'executions' && (
                    <div className="px-3 py-2 space-y-1">
                        {executions.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-8 text-slate-600 gap-2">
                                <Terminal className="w-5 h-5 text-slate-700" />
                                <span className="text-[10px]">Noch keine Ausführungen</span>
                            </div>
                        ) : (
                            executions.map(exec => {
                                const langStyle = LANG_BADGE[exec.language] ?? {
                                    bg: 'bg-slate-800/40',
                                    text: 'text-slate-400',
                                };
                                const isSuccess = exec.exit_code === 0;
                                const isExpanded = expandedExec === exec.id;

                                return (
                                    <div key={exec.id}>
                                        <button
                                            onClick={() =>
                                                setExpandedExec(isExpanded ? null : exec.id)
                                            }
                                            className="w-full text-left px-3 py-2 rounded-lg hover:bg-white/3 transition-colors"
                                        >
                                            <div className="flex items-center gap-2">
                                                {isExpanded ? (
                                                    <ChevronDown className="w-3 h-3 text-slate-600 shrink-0" />
                                                ) : (
                                                    <ChevronRight className="w-3 h-3 text-slate-600 shrink-0" />
                                                )}
                                                {/* Language badge */}
                                                <span
                                                    className={`text-[9px] font-medium px-1.5 py-px rounded ${langStyle.bg} ${langStyle.text}`}
                                                >
                                                    {exec.language}
                                                </span>
                                                {/* Agent name */}
                                                <span className="text-[10px] text-slate-400 truncate flex-1">
                                                    {exec.agent_name || 'Agent'}
                                                </span>
                                                {/* Exit code */}
                                                {exec.exit_code != null && (
                                                    <span
                                                        className={`flex items-center gap-0.5 text-[9px] ${
                                                            isSuccess
                                                                ? 'text-emerald-400'
                                                                : 'text-red-400'
                                                        }`}
                                                    >
                                                        {isSuccess ? (
                                                            <CheckCircle className="w-2.5 h-2.5" />
                                                        ) : (
                                                            <AlertCircle className="w-2.5 h-2.5" />
                                                        )}
                                                        {exec.exit_code}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2 mt-1 ml-5">
                                                {exec.runtime_ms != null && (
                                                    <span className="text-[9px] text-slate-600 flex items-center gap-0.5">
                                                        <Clock className="w-2.5 h-2.5" />
                                                        {exec.runtime_ms < 1000
                                                            ? `${exec.runtime_ms}ms`
                                                            : `${(exec.runtime_ms / 1000).toFixed(1)}s`}
                                                    </span>
                                                )}
                                                {exec.estimated_cost_eur != null && (
                                                    <span className="text-[9px] text-slate-600">
                                                        {exec.estimated_cost_eur.toFixed(4)} EUR
                                                    </span>
                                                )}
                                            </div>
                                        </button>

                                        {/* Expanded: source code + output */}
                                        {isExpanded && (
                                            <div className="ml-5 mt-1 mb-2 rounded-lg bg-slate-950/60 border border-white/5 overflow-hidden">
                                                {/* Source code */}
                                                <div className="border-b border-white/5">
                                                    <div className="px-3 py-1.5 text-[9px] text-slate-600 font-semibold uppercase tracking-wider">
                                                        Code
                                                    </div>
                                                    <pre className="px-3 pb-3 text-[10px] font-mono text-slate-400 whitespace-pre-wrap leading-relaxed max-h-[200px] overflow-y-auto custom-scrollbar">
                                                        {exec.source_code}
                                                    </pre>
                                                </div>
                                                {/* stdout */}
                                                {exec.stdout && (
                                                    <div className="border-b border-white/5">
                                                        <div className="px-3 py-1.5 text-[9px] text-emerald-600 font-semibold uppercase tracking-wider">
                                                            stdout
                                                        </div>
                                                        <pre className="px-3 pb-3 text-[10px] font-mono text-emerald-400/80 whitespace-pre-wrap leading-relaxed max-h-[150px] overflow-y-auto custom-scrollbar">
                                                            {exec.stdout}
                                                        </pre>
                                                    </div>
                                                )}
                                                {/* stderr */}
                                                {exec.stderr && (
                                                    <div>
                                                        <div className="px-3 py-1.5 text-[9px] text-red-600 font-semibold uppercase tracking-wider">
                                                            stderr
                                                        </div>
                                                        <pre className="px-3 pb-3 text-[10px] font-mono text-red-400/80 whitespace-pre-wrap leading-relaxed max-h-[150px] overflow-y-auto custom-scrollbar">
                                                            {exec.stderr}
                                                        </pre>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
