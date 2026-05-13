"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Trash2, CheckCircle2, Circle, Calendar, Users, User, Filter, AlertCircle } from "lucide-react";
import { UpcomingMilestonesSection } from "@/features/workspace/components/upcoming-milestones-section";

interface Todo {
    id: number;
    user_id: string;
    title: string;
    completed: boolean;
    due_date?: string;
    visibility: "personal" | "shared";
    project_id?: string;
    created_at: string;
}

type VisibilityFilter = "all" | "personal" | "shared";

export function TodosPanel() {
    const [todos, setTodos] = useState<Todo[]>([]);
    const [newTodo, setNewTodo] = useState("");
    const [dueDate, setDueDate] = useState(new Date().toISOString().split("T")[0]);
    const [visibility, setVisibility] = useState<"personal" | "shared">("personal");
    const [filter, setFilter] = useState<VisibilityFilter>("all");
    const [loading, setLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const fetchTodos = useCallback(async () => {
        try {
            const res = await fetch("/api/workspace/todos");
            if (res.ok) {
                const data = await res.json();
                setTodos(data);
            }
        } catch (e) {
            console.error("Failed to fetch todos", e);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchTodos(); }, [fetchTodos]);

    const addTodo = async () => {
        if (!newTodo.trim() || isSubmitting) return;
        setIsSubmitting(true);
        setErrorMessage(null);
        try {
            const res = await fetch("/api/workspace/todos", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: newTodo, dueDate, visibility }),
            });
            if (!res.ok) {
                const detail = await res
                    .json()
                    .then((j) => j?.error || j?.detail)
                    .catch(() => null);
                setErrorMessage(
                    detail
                        ? `Aufgabe konnte nicht angelegt werden: ${detail}`
                        : `Aufgabe konnte nicht angelegt werden (HTTP ${res.status}).`,
                );
                return;
            }
            setNewTodo("");
            fetchTodos();
        } catch (e) {
            setErrorMessage(
                e instanceof Error ? e.message : "Aufgabe konnte nicht angelegt werden.",
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    const toggleTodo = async (id: number, completed: boolean) => {
        await fetch("/api/workspace/todos", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id, completed: !completed }),
        });
        fetchTodos();
    };

    const deleteTodo = async (id: number) => {
        await fetch("/api/workspace/todos", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id }),
        });
        fetchTodos();
    };

    const filtered = todos.filter((t) => {
        if (filter === "personal") return t.visibility === "personal";
        if (filter === "shared") return t.visibility === "shared";
        return true;
    });

    const pending = filtered.filter((t) => !t.completed);
    const done = filtered.filter((t) => t.completed);

    if (loading) {
        return <div className="flex items-center justify-center h-64 text-slate-500">Laden...</div>;
    }

    return (
        <div className="space-y-6">
            {/* Projektplaner-Milestones (read-only) — above the editable Todos */}
            <UpcomingMilestonesSection />

            {/* Add Todo */}
            <div className="bg-slate-900/60 border border-white/5 rounded-xl p-5">
                <div className="flex gap-3">
                    <input
                        type="text"
                        value={newTodo}
                        onChange={(e) => setNewTodo(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && addTodo()}
                        placeholder="Neue Aufgabe..."
                        disabled={isSubmitting}
                        className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50 transition-colors disabled:opacity-60"
                    />
                    <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        disabled={isSubmitting}
                        className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/50 disabled:opacity-60"
                    />
                    <select
                        value={visibility}
                        onChange={(e) => setVisibility(e.target.value as "personal" | "shared")}
                        disabled={isSubmitting}
                        className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500/50 disabled:opacity-60"
                    >
                        <option value="personal">🔒 Persönlich</option>
                        <option value="shared">👥 Geteilt</option>
                    </select>
                    <button
                        onClick={addTodo}
                        disabled={isSubmitting || !newTodo.trim()}
                        className="bg-amber-500 hover:bg-amber-400 text-black font-medium rounded-lg px-4 py-2.5 text-sm flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-amber-500"
                    >
                        <Plus className="h-4 w-4" />
                        {isSubmitting ? "Speichern..." : "Hinzufügen"}
                    </button>
                </div>
                {errorMessage && (
                    <div
                        role="alert"
                        className="mt-3 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300"
                    >
                        <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                        <span className="flex-1">{errorMessage}</span>
                        <button
                            type="button"
                            onClick={() => setErrorMessage(null)}
                            className="text-red-400/70 hover:text-red-300 text-xs font-medium uppercase tracking-wider"
                            aria-label="Fehlermeldung schließen"
                        >
                            Schließen
                        </button>
                    </div>
                )}
            </div>

            {/* Filter */}
            <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-slate-500" />
                {(["all", "personal", "shared"] as VisibilityFilter[]).map((f) => (
                    <button
                        key={f}
                        onClick={() => setFilter(f)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            filter === f
                                ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                                : "bg-slate-800/50 text-slate-400 border border-transparent hover:border-white/10"
                        }`}
                    >
                        {f === "all" ? "Alle" : f === "personal" ? "🔒 Persönlich" : "👥 Geteilt"}
                    </button>
                ))}
                <span className="ml-auto text-xs text-slate-500">
                    {pending.length} offen · {done.length} erledigt
                </span>
            </div>

            {/* Pending Todos */}
            <div className="space-y-2">
                {pending.map((todo) => (
                    <div
                        key={todo.id}
                        className="group flex items-center gap-3 bg-slate-900/40 border border-white/5 rounded-xl px-4 py-3 hover:border-amber-500/20 transition-all"
                    >
                        <button onClick={() => toggleTodo(todo.id, todo.completed)} className="text-slate-500 hover:text-amber-400 transition-colors">
                            <Circle className="h-5 w-5" />
                        </button>
                        <span className="flex-1 text-sm text-slate-200">{todo.title}</span>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                            {todo.visibility === "shared" && (
                                <span className="flex items-center gap-1 text-cyan-400/70"><Users className="h-3 w-3" /> Geteilt</span>
                            )}
                            {todo.visibility === "personal" && (
                                <span className="flex items-center gap-1 text-slate-500"><User className="h-3 w-3" /></span>
                            )}
                            {todo.due_date && (
                                <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{new Date(todo.due_date).toLocaleDateString("de-DE")}</span>
                            )}
                        </div>
                        <button
                            onClick={() => deleteTodo(todo.id)}
                            className="opacity-0 group-hover:opacity-100 text-red-400/60 hover:text-red-400 transition-all"
                        >
                            <Trash2 className="h-4 w-4" />
                        </button>
                    </div>
                ))}
            </div>

            {/* Completed Todos */}
            {done.length > 0 && (
                <div className="space-y-2">
                    <h3 className="text-xs font-medium text-slate-500 uppercase tracking-wider">Erledigt ({done.length})</h3>
                    {done.map((todo) => (
                        <div
                            key={todo.id}
                            className="group flex items-center gap-3 bg-slate-900/20 border border-white/5 rounded-xl px-4 py-3 opacity-60 hover:opacity-80 transition-all"
                        >
                            <button onClick={() => toggleTodo(todo.id, todo.completed)} className="text-green-500">
                                <CheckCircle2 className="h-5 w-5" />
                            </button>
                            <span className="flex-1 text-sm text-slate-400 line-through">{todo.title}</span>
                            <button
                                onClick={() => deleteTodo(todo.id)}
                                className="opacity-0 group-hover:opacity-100 text-red-400/60 hover:text-red-400 transition-all"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {pending.length === 0 && done.length === 0 && (
                <div className="text-center py-16 text-slate-500">
                    <p className="text-4xl mb-3">✅</p>
                    <p className="text-sm">Keine Aufgaben vorhanden. Erstelle eine neue!</p>
                </div>
            )}
        </div>
    );
}
