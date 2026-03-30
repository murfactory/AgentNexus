"use client";

import { useState } from "react";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Plus, Trash2, Edit2, Database, FileText, Code, LayoutGrid } from "lucide-react";

export interface ALObject {
  id: number;
  type: "Table" | "Page" | "PageExtension" | "TableExtension" | "Codeunit" | "Enum";
  name: string;
  description: string;
}

interface SolutionBlueprintProps {
  objects: ALObject[];
  onAddObject?: () => void;
  onDeleteObject?: (id: number) => void;
  onEditObject?: (id: number) => void;
}

const getObjectIcon = (type: ALObject["type"]) => {
  switch (type) {
    case "Table":
      return <Database className="h-5 w-5 text-cyan-400" />;
    case "Page":
    case "PageExtension":
      return <LayoutGrid className="h-5 w-5 text-cyan-400" />;
    case "TableExtension":
      return <FileText className="h-5 w-5 text-cyan-400" />;
    case "Codeunit":
      return <Code className="h-5 w-5 text-cyan-400" />;
    case "Enum":
      return <Database className="h-5 w-5 text-cyan-400" />;
    default:
      return <Database className="h-5 w-5 text-cyan-400" />;
  }
};

export function SolutionBlueprint({ 
  objects, 
  onAddObject,
  onDeleteObject,
  onEditObject 
}: SolutionBlueprintProps) {
  return (
    <section className="flex justify-center px-4 py-8">
      <div className="w-full max-w-5xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <FileText className="h-6 w-6 text-cyan-400" />
            Solution Blueprint
          </h2>
          {onAddObject && (
            <Button
              onClick={onAddObject}
              className="bg-cyan-500 hover:bg-cyan-600 text-white"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Object
            </Button>
          )}
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {objects.map((obj) => (
            <Card 
              key={obj.id} 
              className="bg-slate-900/50 backdrop-blur-xl border border-white/10 shadow-2xl hover:shadow-cyan-500/20 transition-all"
            >
              <CardContent className="p-4">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    {getObjectIcon(obj.type)}
                    <div>
                      <h3 className="text-lg font-semibold text-white">{obj.name}</h3>
                      <p className="text-sm text-gray-400">ID: {obj.id}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {onEditObject && (
                      <Button
                        onClick={() => onEditObject(obj.id)}
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-gray-400 hover:text-white hover:bg-white/10"
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                    )}
                    {onDeleteObject && (
                      <Button
                        onClick={() => onDeleteObject(obj.id)}
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-red-400 hover:text-red-300 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
                <p className="text-sm text-gray-300">{obj.description}</p>
              </CardContent>
            </Card>
          ))}
        </div>
        
        {objects.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-400 text-lg">
              No objects in blueprint yet. Start a conversation to begin.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
