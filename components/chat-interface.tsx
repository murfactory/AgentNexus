"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

export function ChatInterface() {
  const [input, setInput] = useState("");

  const handleGenerate = () => {
    console.log("Generate clicked:", input);
    // TODO: Implement AI generation logic
  };

  return (
    <section className="flex justify-center px-4 py-12">
      <div className="relative w-full max-w-3xl">
        {/* Cyan/Green glow effect behind the card */}
        <div className="absolute -inset-1 bg-gradient-to-r from-cyan-400 via-green-400 to-cyan-400 rounded-2xl blur-2xl opacity-40" />
        
        <Card className="relative bg-slate-800 shadow-2xl border-2 border-slate-700">
          <CardContent className="p-6">
            <Textarea
              placeholder="Describe your extension (e.g., Add a 'Bonus' field to Customer table...)"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="min-h-[160px] resize-none text-base border-0 focus-visible:ring-0 p-0 mb-4 bg-slate-900 text-white placeholder-gray-400"
            />
            <div className="flex justify-end">
              <Button
                onClick={handleGenerate}
                size="lg"
                className="bg-cyan-500 text-white hover:bg-cyan-600 font-semibold px-8"
              >
                Generate
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
