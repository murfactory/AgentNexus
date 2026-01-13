import { DevOpsDashboard } from "@/components/devops-dashboard";
import { UserBadge } from "@/components/user-badge";
import { ArrowLeft } from "lucide-react";

export default function DevOpsPage() {
    return (
        <div className="min-h-screen bg-[#0B1120] relative text-slate-200">
             {/* Background Elements */}
            <div className="absolute inset-0 bg-gradient-to-r from-cyan-900/10 via-blue-900/10 to-purple-900/10 blur-3xl -z-5" />
            
            <UserBadge />

            {/* Back Button - Top Right */}
            <a 
                href="/" 
                className="absolute top-6 right-6 flex items-center gap-2 px-4 py-2 bg-slate-900/80 backdrop-blur-md rounded-full border border-white/10 text-sm text-slate-400 hover:text-white hover:bg-slate-800 transition-colors z-50"
            >
                <ArrowLeft className="h-4 w-4" />
                <span>Back to Home</span>
            </a>
            
            <main className="container mx-auto pt-24 px-4 pb-12">
                <div className="mb-8">
                    <h1 className="text-3xl font-bold text-white mb-2">DevOps Management</h1>
                    <p className="text-slate-400">Clone work items and manage project templates.</p>
                </div>
                
                <DevOpsDashboard />
            </main>
        </div>
    );
}
