"use client";

import { useState, memo, useMemo, useCallback } from "react";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Search, ChevronDown, ChevronUp, Users } from "lucide-react";

interface User {
    descriptor: string;
    displayName: string;
    mailAddress?: string;
}

interface UserSelectorProps {
    users: User[];
    selectedDescriptors: string[];
    onSelectionChange: (descriptors: string[]) => void;
}

export const UserSelector = memo(function UserSelector({ users, selectedDescriptors, onSelectionChange }: UserSelectorProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");

    const toggleSelection = useCallback((descriptor: string) => {
        if (selectedDescriptors.includes(descriptor)) {
            onSelectionChange(selectedDescriptors.filter(d => d !== descriptor));
        } else {
            onSelectionChange([...selectedDescriptors, descriptor]);
            setSearchQuery(""); // Optional: clear search on select
        }
    }, [selectedDescriptors, onSelectionChange]);
    
    const filteredUsers = useMemo(() => {
        if (!searchQuery) return users;
        const q = searchQuery.toLowerCase();
        return users.filter(u => u.displayName.toLowerCase().includes(q) || u.mailAddress?.toLowerCase().includes(q));
    }, [users, searchQuery]);

    return (
        <div className="border border-slate-600 rounded-md bg-slate-800/50 overflow-hidden">
            <div 
                className="p-3 bg-slate-800 hover:bg-slate-700/50 cursor-pointer flex justify-between items-center transition-colors select-none"
                onClick={() => setIsOpen(!isOpen)}
            >
                <div className="flex items-center gap-2 text-sm text-slate-200">
                    <Users className="h-4 w-4 text-cyan-400" />
                    <span>
                        {selectedDescriptors.length === 0 ? "Select Team Members..." : `${selectedDescriptors.length} Users Selected`}
                    </span>
                </div>
                {isOpen ? <ChevronUp className="h-4 w-4 text-slate-400"/> : <ChevronDown className="h-4 w-4 text-slate-400"/>}
            </div>
            
            {isOpen && (
                <>
                    <div className="p-2 border-y border-slate-700 bg-slate-900/50">
                        <div className="relative">
                            <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-500" />
                            <Input
                                autoFocus
                                placeholder="Search users..."
                                className="pl-8 bg-slate-800 border-slate-700 text-slate-100 h-9 focus:border-cyan-500 transition-colors"
                                onChange={(e) => setSearchQuery(e.target.value)}
                                value={searchQuery}
                            />
                        </div>
                    </div>
                    <ScrollArea className="h-[200px] p-1 bg-slate-900/20">
                        <div className="space-y-1 p-1">
                            {filteredUsers.map(u => (
                                <div 
                                    key={u.descriptor} 
                                    className={`
                                        flex items-center gap-3 p-2 rounded cursor-pointer transition-colors
                                        ${selectedDescriptors.includes(u.descriptor) ? 'bg-cyan-900/30 border border-cyan-800/50' : 'hover:bg-white/5 border border-transparent'}
                                    `}
                                    onClick={() => toggleSelection(u.descriptor)}
                                >
                                    <Checkbox 
                                        checked={selectedDescriptors.includes(u.descriptor)}
                                        onCheckedChange={() => toggleSelection(u.descriptor)}
                                        className="border-slate-500 data-[state=checked]:bg-cyan-600 data-[state=checked]:border-cyan-600"
                                    />
                                    <div className="flex flex-col">
                                        <span className="text-sm text-slate-200 font-medium">{u.displayName}</span>
                                        {u.mailAddress && <span className="text-xs text-slate-500">{u.mailAddress}</span>}
                                    </div>
                                </div>
                            ))}
                            {users.length === 0 && <div className="p-4 text-center text-sm text-slate-500">No users loaded.</div>}
                            {users.length > 0 && filteredUsers.length === 0 && (
                                <div className="p-4 text-center text-sm text-slate-500">No matching users found.</div>
                            )}
                        </div>
                    </ScrollArea>
                    <div className="p-2 border-t border-slate-700 bg-slate-900/50 text-center">
                        <Button 
                            size="sm" 
                            variant="ghost" 
                            className="w-full h-8 text-xs text-slate-400 hover:text-white"
                            onClick={() => setIsOpen(false)}
                        >
                            Close List
                        </Button>
                    </div>
                </>
            )}
        </div>
    );
});
