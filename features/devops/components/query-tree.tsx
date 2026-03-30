import { useState, memo, useCallback } from "react";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { ChevronRight, ChevronDown, Folder, FileText } from "lucide-react";

export interface ADOQueryItem {
    id: string;
    name: string;
    path: string;
    isFolder: boolean;
    children?: ADOQueryItem[];
    wiql?: string;
}

interface QueryTreeProps {
    queries: ADOQueryItem[];
    selectedPaths: string[];
    onSelectionChange: (paths: string[]) => void;
}

export function QueryTree({ queries, selectedPaths, onSelectionChange }: QueryTreeProps) {
    
    // Helper to recursively select/deselect
    const handleToggle = useCallback((node: ADOQueryItem, checked: boolean) => {
        const newSet = new Set(selectedPaths);
        
        const processNode = (n: ADOQueryItem, c: boolean) => {
            if (c) newSet.add(n.path);
            else newSet.delete(n.path);
            
            if (n.children && n.children.length > 0) {
                n.children.forEach(child => processNode(child, c));
            }
        };
        
        processNode(node, checked);
        onSelectionChange(Array.from(newSet));
    }, [selectedPaths, onSelectionChange]);

    return (
        <div className="border border-slate-700 rounded-md bg-slate-800/20 p-4 min-h-[200px] space-y-2">
            {queries.length > 0 ? (
                queries.map(node => (
                    <QueryNodeRow 
                        key={node.id || node.path} 
                        node={node} 
                        level={0} 
                        selectedPaths={selectedPaths}
                        onToggle={handleToggle}
                    />
                ))
            ) : (
                <div className="text-center text-slate-500 py-8 text-lg">No shared queries found</div>
            )}
        </div>
    );
}

// Extracted Component with Memo
const QueryNodeRow = memo(function QueryNodeRow({ 
    node, 
    level, 
    selectedPaths, 
    onToggle 
}: { 
    node: ADOQueryItem, 
    level: number, 
    selectedPaths: string[], 
    onToggle: (node: ADOQueryItem, checked: boolean) => void 
}) {
    const [expanded, setExpanded] = useState(true);
    const hasChildren = node.isFolder && node.children && node.children.length > 0;
    
    const isSelected = selectedPaths.includes(node.path);

    return (
        <div className="select-none">
            <div 
                className={`flex items-center gap-3 py-2 px-3 hover:bg-white/5 rounded ${isSelected ? 'bg-cyan-950/30' : ''}`}
                style={{ marginLeft: `${level * 24}px` }}
            >
                 <div className="flex items-center justify-center w-6">
                    {hasChildren && (
                        <button onClick={() => setExpanded(!expanded)} className="text-slate-400 hover:text-white p-1">
                            {expanded ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
                        </button>
                    )}
                    {!hasChildren && <span className="w-5" />}
                 </div>
                
                <Checkbox 
                    checked={isSelected}
                    onCheckedChange={(c) => onToggle(node, c === true)}
                    className="h-5 w-5 border-slate-500 data-[state=checked]:bg-cyan-600 data-[state=checked]:border-cyan-600"
                />
                
                <div className={node.isFolder ? "text-amber-400" : "text-cyan-400"}>
                    {node.isFolder ? <Folder className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
                </div>
                
                <span className={`text-base font-medium ${isSelected ? 'text-slate-100' : 'text-slate-400'}`}>
                    {node.name}
                </span>
            </div>
            {expanded && node.children && node.children.map(child => (
                <QueryNodeRow 
                    key={child.id || child.path} 
                    node={child} 
                    level={level + 1} 
                    selectedPaths={selectedPaths}
                    onToggle={onToggle}
                />
            ))}
        </div>
    );
});
