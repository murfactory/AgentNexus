"use client";

import { Link } from "@/i18n/navigation";
import { ArrowLeft } from "lucide-react";

export function DiagramDashboard() {
    return (
        <div className="min-h-screen bg-[#0B1120] text-white">
            <header className="sticky top-0 z-10 flex items-center gap-4 border-b border-[#2d3136] bg-[#0B1120]/80 px-6 py-4 backdrop-blur">
                <Link href="/" className="flex items-center gap-2 text-slate-400 hover:text-white">
                    <ArrowLeft className="h-4 w-4" />
                    <span>Zurück</span>
                </Link>
                <h1 className="text-xl font-semibold">Diagram Generator</h1>
            </header>
            <main className="p-6">
                <p className="text-slate-400">
                    Feature wird gerade aufgebaut.
                </p>
            </main>
        </div>
    );
}
