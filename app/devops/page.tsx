import { DevOpsDashboard } from "@/components/devops-dashboard";
import { UserBadge } from "@/components/user-badge";
import { ArrowLeft } from "lucide-react";

export default function DevOpsPage() {
    return (
        <div className="min-h-screen bg-[#0B1120] relative text-slate-200">
             {/* Background Elements */}
            <div className="absolute inset-0 bg-gradient-to-r from-cyan-900/10 via-blue-900/10 to-purple-900/10 blur-3xl -z-5" />
            
            <UserBadge />

            <main className="container mx-auto pt-10 px-4 pb-12">
                <div className="mb-8 flex items-center gap-6">
                    <a 
                        href="/" 
                        className="flex items-center gap-2 p-2 bg-slate-900/80 backdrop-blur-md rounded-full border border-white/10 text-sm text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                    >
                        <ArrowLeft className="h-5 w-5" />
                    </a>
                    <div>
                        <h1 className="text-3xl font-bold text-white mb-1">DevOps Management</h1>
                        <p className="text-slate-400">Clone work items and manage project templates.</p>
                    </div>
                </div>
                
                <DevOpsDashboard />
            </main>
        </div>
    );
}
