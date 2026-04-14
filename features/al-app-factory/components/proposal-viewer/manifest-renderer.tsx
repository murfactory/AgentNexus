import { Card } from "@/shared/components/ui/card";
import { SectionHeader } from "./section-header";
import type { ProposalManifest } from "@/features/al-app-factory/types/blueprint";

interface ManifestRendererProps {
    manifest?: ProposalManifest;
}

export function ManifestRenderer({ manifest }: ManifestRendererProps) {
    if (!manifest) return (
        <div className="p-8 text-center text-gray-500 border border-dashed border-white/10 rounded-xl">
            No app.json manifest defined yet.
        </div>
    );

    return (
        <div className="space-y-6">
            <SectionHeader title="App Configuration" />
            <Card className="bg-slate-950/30 border-white/10 p-6">
                <div className="grid grid-cols-2 gap-y-6 gap-x-12">
                    <div>
                        <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">App Name</span>
                        <span className="text-lg font-semibold text-white">{manifest.name}</span>
                    </div>
                    <div>
                        <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">Publisher</span>
                        <span className="text-base text-cyan-400">{manifest.publisher}</span>
                    </div>
                    <div>
                        <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">Version</span>
                        <span className="text-base font-mono text-amber-300">{manifest.version}</span>
                    </div>
                    <div>
                        <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">ID</span>
                        <span className="text-xs font-mono text-gray-400">{manifest.id}</span>
                    </div>

                    {manifest.description && (
                        <div className="col-span-2 mt-4 pt-4 border-t border-white/5">
                            <span className="text-xs text-gray-500 uppercase tracking-wider block mb-1">Description</span>
                            <p className="text-gray-300 text-sm leading-relaxed">{manifest.description}</p>
                        </div>
                    )}
                </div>
            </Card>
        </div>
    );
}
