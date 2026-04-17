"use client";
import { Sparkles, Wrench } from "lucide-react";

interface LandingScreenProps {
    onNew: () => void;
    onExtend: () => void;
}

export function LandingScreen({ onNew, onExtend }: LandingScreenProps) {
    return (
        <div className="flex h-full items-center justify-center p-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl w-full">
                <button
                    onClick={onNew}
                    className="group bg-[#1a1d21] border border-[#2d3136] rounded-xl p-10 text-left hover:border-emerald-500/60 hover:bg-[#1f2329] transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                >
                    <div className="w-14 h-14 rounded-lg bg-emerald-500/10 flex items-center justify-center mb-6 group-hover:bg-emerald-500/20 transition-colors">
                        <Sparkles className="w-7 h-7 text-emerald-400" />
                    </div>
                    <h2 className="text-xl font-semibold text-white mb-2">Neue App erstellen</h2>
                    <p className="text-sm text-white/60 leading-relaxed">
                        Beschreibe eine neue Business-Central-App im Chat. Die Factory baut sie und liefert dir die App-Datei.
                    </p>
                </button>

                <button
                    onClick={onExtend}
                    className="group bg-[#1a1d21] border border-[#2d3136] rounded-xl p-10 text-left hover:border-emerald-500/60 hover:bg-[#1f2329] transition-all focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                >
                    <div className="w-14 h-14 rounded-lg bg-emerald-500/10 flex items-center justify-center mb-6 group-hover:bg-emerald-500/20 transition-colors">
                        <Wrench className="w-7 h-7 text-emerald-400" />
                    </div>
                    <h2 className="text-xl font-semibold text-white mb-2">App weiterentwickeln</h2>
                    <p className="text-sm text-white/60 leading-relaxed">
                        Wähle eine bestehende App aus und erweitere sie per Chat — z.B. neue Felder, Seiten oder Funktionen.
                    </p>
                </button>
            </div>
        </div>
    );
}
