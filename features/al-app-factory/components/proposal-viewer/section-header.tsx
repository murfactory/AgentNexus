import { Button } from "@/shared/components/ui/button";
import { Plus } from "lucide-react";

interface SectionHeaderProps {
    title: string;
    onAdd?: () => void;
}

export function SectionHeader({ title, onAdd }: SectionHeaderProps) {
    return (
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <h3 className="text-xl font-semibold text-white">{title}</h3>
            {onAdd && (
                <Button onClick={onAdd} size="sm" className="bg-cyan-600 hover:bg-cyan-700 text-white gap-2 shadow-lg shadow-cyan-900/20">
                    <Plus className="h-4 w-4" /> Add
                </Button>
            )}
        </div>
    );
}
