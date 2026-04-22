// app/[locale]/al-app-factory/sessions/[sessionId]/loading.tsx
export default function Loading() {
    return (
        <div className="flex min-h-[calc(100vh-3.5rem-2.5rem)] w-full text-gray-100 font-sans">
            <div className="w-64 bg-slate-900/50 border-r border-white/10 p-4 space-y-2">
                <div className="h-8 rounded bg-white/5 animate-pulse" />
                <div className="h-9 rounded bg-white/5 animate-pulse" />
                <div className="h-9 rounded bg-cyan-500/10 border border-cyan-500/30 animate-pulse" />
                <div className="h-9 rounded bg-white/5 animate-pulse" />
            </div>
            <div className="flex-1 flex flex-col">
                <div className="h-14 border-b border-white/5" />
                <div className="flex-1 p-6 space-y-4">
                    <div className="h-20 rounded-3xl bg-white/5 animate-pulse" />
                    <div className="h-20 rounded-3xl bg-white/5 animate-pulse max-w-[60%]" />
                    <div className="h-20 rounded-3xl bg-white/5 animate-pulse max-w-[75%] ml-auto" />
                </div>
            </div>
        </div>
    );
}
