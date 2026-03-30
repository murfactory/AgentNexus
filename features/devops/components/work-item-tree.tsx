import { useState, useMemo, useCallback, memo } from "react";
import { ADOWorkItem } from "@/shared/lib/services/azure-devops-service";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { ChevronRight, ChevronDown } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";

interface WorkItemTreeProps {
    items: ADOWorkItem[];
    selectedIds: number[];
    onSelectionChange: (ids: number[]) => void;
}

interface TreeNode {
    item: ADOWorkItem;
    children: TreeNode[];
}

export function WorkItemTree({ items, selectedIds, onSelectionChange }: WorkItemTreeProps) {
    // 1. Build Tree
    const tree = useMemo(() => {
        const nodeMap = new Map<number, TreeNode>();
        const rootNodes: TreeNode[] = [];

        // Initialize all nodes
        items.forEach(item => {
            nodeMap.set(item.id, { item, children: [] });
        });

        // Link parent/child
        items.forEach(item => {
            const node = nodeMap.get(item.id)!;
            // Find parent relation
            const parentRel = item.relations?.find(r => r.rel === "System.LinkTypes.Hierarchy-Reverse");
            
            if (parentRel) {
                // Extract parent ID from URL (last part)
                const parentId = parseInt(parentRel.url.split("/").pop()!);
                const parentNode = nodeMap.get(parentId);
                if (parentNode) {
                    parentNode.children.push(node);
                } else {
                    // Parent not in fetched set -> treat as root
                    rootNodes.push(node);
                }
            } else {
                rootNodes.push(node);
            }
        });

        return rootNodes;
    }, [items]);

    // 2. Toggles for Types
    const itemTypes = useMemo(() => {
        const types = new Set<string>();
        items.forEach(i => types.add(i.fields["System.WorkItemType"]));
        return Array.from(types);
    }, [items]);

    const handleTypeToggle = (type: string, checked: boolean) => {
        const typeItems = items.filter(i => i.fields["System.WorkItemType"] === type).map(i => i.id);
        const newSet = new Set(selectedIds);
        
        typeItems.forEach(id => {
            if (checked) newSet.add(id);
            else newSet.delete(id);
        });
        
        onSelectionChange(Array.from(newSet));
    };
    
    // 3. Recursive Toggle Handler
    const handleToggle = useCallback((node: TreeNode, checked: boolean) => {
        const newSet = new Set(selectedIds);
        
        const processNode = (n: TreeNode, c: boolean) => {
            if (c) newSet.add(n.item.id);
            else newSet.delete(n.item.id);
            n.children.forEach(child => processNode(child, c));
        };
        
        processNode(node, checked);
        onSelectionChange(Array.from(newSet));
    }, [selectedIds, onSelectionChange]);

    return (
        <div className="space-y-4">
            {/* Global Filters */}
            <div className="flex flex-wrap gap-2 p-2 bg-slate-900/50 rounded border border-slate-700">
                <span className="text-xs text-slate-500 font-medium uppercase tracking-wider py-1">Include:</span>
                {itemTypes.map(type => {
                    const typeItems = items.filter(i => i.fields["System.WorkItemType"] === type);
                    const allSelected = typeItems.every(i => selectedIds.includes(i.id));
                    const someSelected = typeItems.some(i => selectedIds.includes(i.id));
                    
                    return (
                         <div key={type} className="flex items-center gap-2 bg-slate-800 px-2 py-1 rounded border border-slate-700">
                            <Checkbox 
                                id={`type-${type}`}
                                checked={allSelected ? true : (someSelected ? "indeterminate" : false)}
                                onCheckedChange={(c) => handleTypeToggle(type, c === true)}
                                className="h-5 w-5 border-slate-500 data-[state=checked]:bg-cyan-600"
                            />
                            <label htmlFor={`type-${type}`} className="text-xs text-slate-300 cursor-pointer select-none flex items-center gap-1">
                                <TypeIcon type={type} size={12} />
                                {type}
                            </label>
                         </div>
                    )
                })}
            </div>

            {/* Tree */}
            <div className="border border-slate-700 rounded-md bg-slate-800/20 p-2 min-h-[300px]">
                {tree.map(node => (
                    <TreeNodeRow 
                        key={node.item.id} 
                        node={node} 
                        level={0} 
                        selectedIds={selectedIds}
                        onToggle={handleToggle}
                    />
                ))}
                {items.length === 0 && <div className="text-center text-slate-500 mt-10">No items to display</div>}
            </div>
        </div>
    );
}

// Extracted Component with Memo
const TreeNodeRow = memo(function TreeNodeRow({ 
    node, 
    level, 
    selectedIds,
    onToggle
}: { 
    node: TreeNode, 
    level: number, 
    selectedIds: number[],
    onToggle: (node: TreeNode, checked: boolean) => void
}) {
    const [expanded, setExpanded] = useState(true);
    const hasChildren = node.children.length > 0;
    
    const isSelected = selectedIds.includes(node.item.id);

    return (
        <div className="select-none">
            <div 
                className={`flex items-center gap-3 py-2 px-3 hover:bg-white/5 rounded ${isSelected ? 'bg-cyan-950/30' : ''}`}
                style={{ marginLeft: `${level * 24}px` }}
            >
                 <div className="flex items-center" style={{ width: "24px" }}>
                    {hasChildren && (
                        <button onClick={() => setExpanded(!expanded)} className="text-slate-500 hover:text-white">
                            {expanded ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
                        </button>
                    )}
                 </div>
                
                <Checkbox 
                    checked={isSelected}
                    onCheckedChange={(c) => onToggle(node, c === true)}
                    className="h-6 w-6 border-slate-500 data-[state=checked]:bg-cyan-600 data-[state=checked]:border-cyan-600"
                />
                
                <TypeIcon type={node.item.fields["System.WorkItemType"]} size={20} />
                
                <span className={`text-base font-medium ${isSelected ? 'text-slate-100' : 'text-slate-400'}`}>
                    {node.item.fields["System.Title"]}
                </span>
                
                <Badge variant="outline" className="text-sm font-normal text-slate-500 border-slate-700 ml-auto mr-2 px-2 py-0.5">
                     {node.item.fields["System.State"]}
                </Badge>
            </div>
            {expanded && node.children.map(child => (
                <TreeNodeRow 
                    key={child.item.id} 
                    node={child} 
                    level={level + 1} 
                    selectedIds={selectedIds}
                    onToggle={onToggle}
                />
            ))}
        </div>
    );
});

function TypeIcon({ type, size = 16 }: { type: string, size?: number }) {
    // Icons based on user screenshot and standard ADO types
    const classMap: {[key:string]: string} = {
        "Epic": "text-orange-500", // Crown
        "Feature": "text-purple-500", // Trophy
        "User Story": "text-blue-500",
        "Requirement": "text-cyan-500", // Flag/Note
        "Task": "text-yellow-500", // Clipboard
        "Bug": "text-red-500",
        "Phase": "text-emerald-500", // BarChart
        "PM Type": "text-slate-500", // Landmark/Bank
        "Area": "text-amber-600", // Database/Layer
        "Test Case": "text-pink-500",
        "Issue": "text-orange-400"
    };
    
    const colorClass = classMap[type] || "text-slate-500";
    
    return (
         <span className={colorClass} title={type}>
            {getIconForType(type, size)}
         </span>
    );
}

import { 
    Crown, Trophy, FileText, ClipboardList, Bug, 
    BarChartHorizontal, Landmark, Database, 
    AlertCircle, Beaker, FileQuestion, Layers
} from "lucide-react";

function getIconForType(type: string, size: number) {
    const props = { size, className: "inline-block" };
    switch (type) {
        case "Epic": return <Crown {...props} />;
        case "Feature": return <Trophy {...props} />;
        case "Requirement": return <FileText {...props} />;
        case "Change Request": return <FileQuestion {...props} />;
        case "Task": return <ClipboardList {...props} />;
        case "Bug": return <Bug {...props} />;
        case "Phase": return <BarChartHorizontal {...props} />;
        case "PM Type": return <Landmark {...props} />;
        case "Area": return <Layers {...props} />;
        case "Test Case": return <Beaker {...props} />;
        case "Issue": return <AlertCircle {...props} />;
        default: return <FileText {...props} />;
    }
}
