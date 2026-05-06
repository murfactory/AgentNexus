"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { CopyProjectTab } from "./copy-project-tab";
import { FromDocumentTab } from "./from-document/from-document-tab";
import { FromCsvTab } from "./from-csv/from-csv-tab";
import { DesignerTab } from "./designer/designer-tab";
import { usePageTitle } from "@/shared/components/page-title";

export function DevOpsDashboard() {
  usePageTitle("Azure DevOps");
  return (
    <div className="p-6">
      <Tabs defaultValue="copy" className="w-full">
        <TabsList className="grid w-full max-w-4xl grid-cols-4 bg-slate-800 text-slate-400 p-1">
          <TabsTrigger value="copy" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Projekt kopieren
          </TabsTrigger>
          <TabsTrigger value="from-document" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Aus Dokument anlegen
          </TabsTrigger>
          <TabsTrigger value="from-csv" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Test Cases aus CSV
          </TabsTrigger>
          <TabsTrigger value="designer" className="data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            Test Cases mit KI designen
          </TabsTrigger>
        </TabsList>
        <TabsContent value="copy" className="mt-6">
          <CopyProjectTab />
        </TabsContent>
        <TabsContent value="from-document" className="mt-6">
          <FromDocumentTab />
        </TabsContent>
        <TabsContent value="from-csv" className="mt-6">
          <FromCsvTab />
        </TabsContent>
        <TabsContent value="designer" className="mt-6">
          <DesignerTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
