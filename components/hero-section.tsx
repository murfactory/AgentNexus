"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface HeroSectionProps {
  selectedModel: string;
  setSelectedModel: (model: string) => void;
}

export function HeroSection({ selectedModel, setSelectedModel }: HeroSectionProps) {
  return (
    <section className="flex flex-col items-center justify-center px-4 pt-20 pb-8 text-center">
      <h1 className="text-5xl md:text-6xl lg:text-7xl font-bold tracking-tight mb-6 text-white">
        Build Business Central Apps.
        <br />
        <span className="text-cyan-400">Instantly.</span> Native AL.
      </h1>
      <p className="text-xl md:text-2xl text-gray-400 font-light max-w-2xl mb-8">
        Idea → Chat → Ready-to-Deploy AL-Go Project
      </p>
      
      {/* Model Selector with Glass Effect */}
      <div className="w-full max-w-xs mb-4">
        <Select value={selectedModel} onValueChange={setSelectedModel}>
          <SelectTrigger className="w-full bg-slate-900/50 backdrop-blur-xl border border-white/10 text-white shadow-2xl transition-all hover:shadow-cyan-500/20">
            <SelectValue placeholder="Select AI Model" />
          </SelectTrigger>
          <SelectContent className="bg-slate-900/80 backdrop-blur-xl border border-white/10 text-white shadow-2xl">
            <SelectItem value="glm-4.7" className="hover:bg-cyan-500/20 focus:bg-cyan-500/30">GLM-4.7 (via Z.ai)</SelectItem>
            <SelectItem value="gpt-4o" className="hover:bg-cyan-500/20 focus:bg-cyan-500/30">GPT-4o (via Z.ai)</SelectItem>
            <SelectItem value="claude-3-5-sonnet" className="hover:bg-cyan-500/20 focus:bg-cyan-500/30">Claude 3.5 Sonnet (via Z.ai)</SelectItem>
            <SelectItem value="azure-openai" className="hover:bg-cyan-500/20 focus:bg-cyan-500/30">Azure OpenAI (Production)</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </section>
  );
}
