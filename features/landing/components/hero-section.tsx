"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { AVAILABLE_MODELS } from "@/shared/config/models";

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
        Idea → Chat → Ready-to-Deploy App
      </p>

      {/* Model Selector with Glass Effect */}
      <div className="w-full max-w-xs mb-4">
        <Select value={selectedModel} onValueChange={setSelectedModel}>
          <SelectTrigger className="w-full bg-slate-900/50 backdrop-blur-xl border border-white/10 text-white shadow-2xl transition-all hover:shadow-cyan-500/20">
            <SelectValue placeholder="Select AI Model" />
          </SelectTrigger>
          <SelectContent className="bg-slate-900/80 backdrop-blur-xl border border-white/10 text-white shadow-2xl">
            {AVAILABLE_MODELS.map((m) => (
              <SelectItem
                key={m.value}
                value={m.value}
                className="hover:bg-cyan-500/20 focus:bg-cyan-500/30"
              >
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </section>
  );
}
