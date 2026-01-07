"use client";

import { useState } from "react";
import { HeroSection } from "@/components/hero-section";
import { ChatInterface } from "@/components/chat-interface";
import { SolutionBlueprint } from "@/components/solution-blueprint";
import { UniverseBackground } from "@/components/universe-background";
import type { ALObject, InteractionState } from "@/types";

export default function Home() {
  const [selectedModel, setSelectedModel] = useState("glm-4.7");
  const [interactionState, setInteractionState] = useState<"idle" | "drafting" | "blueprint" | "generating">("idle");
  const [blueprintObjects, setBlueprintObjects] = useState<ALObject[]>([]);

  const handleAddObject = () => {
    const newId = blueprintObjects.length > 0 ? Math.max(...blueprintObjects.map(o => o.id)) + 1 : 50100;
    const newObject: ALObject = {
      id: newId,
      type: "Table",
      name: "New Object",
      description: "Click to edit this object",
    };
    setBlueprintObjects([...blueprintObjects, newObject]);
  };

  const handleDeleteObject = (id: number) => {
    setBlueprintObjects(blueprintObjects.filter(obj => obj.id !== id));
  };

  const handleEditObject = (id: number) => {
    alert(`Edit object ${id} - Modal coming soon!`);
  };

  return (
    <div className="min-h-screen bg-[#0B1120] relative overflow-hidden">
      {/* Universe Particle Background */}
      <UniverseBackground />
      
      {/* Ambient Glow Atmosphere */}
      <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/20 via-blue-500/20 to-purple-500/20 blur-3xl -z-5" />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#0B1120]/80 to-[#0B1120] -z-0" />
      
      <main className="flex flex-col relative z-10">
        <HeroSection 
          selectedModel={selectedModel} 
          setSelectedModel={setSelectedModel} 
        />
        <ChatInterface 
          selectedModel={selectedModel}
          interactionState={interactionState}
          setInteractionState={setInteractionState}
          blueprintObjects={blueprintObjects}
          setBlueprintObjects={setBlueprintObjects}
        />
        {interactionState === "blueprint" && blueprintObjects.length > 0 ? (
          <SolutionBlueprint
            objects={blueprintObjects}
            onAddObject={handleAddObject}
            onDeleteObject={handleDeleteObject}
            onEditObject={handleEditObject}
          />
        ) : null}
      </main>
    </div>
  );
}
