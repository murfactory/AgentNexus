
import { CheckCircle, XCircle, X } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/shared/lib/utils";

interface NotificationProps {
    message: string;
    type: 'success' | 'error';
    onClose: () => void;
}

export function Notification({ message, type, onClose }: NotificationProps) {
    useEffect(() => {
        const timer = setTimeout(() => {
            onClose();
        }, 5000);
        return () => clearTimeout(timer);
    }, [onClose]);

    return (
        <div className={cn(
            "fixed bottom-4 right-4 z-50 flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg border animate-in slide-in-from-right-full duration-300",
            type === 'success' 
                ? "bg-emerald-950/90 border-emerald-500/50 text-emerald-100" 
                : "bg-red-950/90 border-red-500/50 text-red-100"
        )}>
            {type === 'success' ? (
                <CheckCircle className="h-5 w-5 text-emerald-400" />
            ) : (
                <XCircle className="h-5 w-5 text-red-400" />
            )}
            <p className="text-sm font-medium pr-2">{message}</p>
            <button 
                onClick={onClose}
                className={cn(
                    "p-1 rounded-md transition-colors",
                    type === 'success' ? "hover:bg-emerald-800/50" : "hover:bg-red-800/50"
                )}
            >
                <X className="h-4 w-4" />
            </button>
        </div>
    );
}
