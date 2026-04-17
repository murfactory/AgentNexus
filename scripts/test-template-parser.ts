// Standalone test for extractPlaceholderKeys.
// Run: cd Nexus-App-doc-generator && npx tsx scripts/test-template-parser.mjs

import PizZip from "pizzip";
import { extractPlaceholderKeys, parseTemplate } from "../features/doc-generator/lib/template-parser.ts";

function buildDocx(bodyText) {
    const zip = new PizZip();
    zip.file("[Content_Types].xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);

    zip.folder("_rels").file(".rels",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);

    zip.folder("word").file("document.xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t xml:space="preserve">${bodyText}</w:t></w:r></w:p>
  </w:body>
</w:document>`);

    return zip.generate({ type: "nodebuffer" });
}

function assertEqual(actual, expected, label) {
    const actualJson = JSON.stringify(actual);
    const expectedJson = JSON.stringify(expected);
    if (actualJson !== expectedJson) {
        console.error(`FAIL: ${label}`);
        console.error(`  expected: ${expectedJson}`);
        console.error(`  actual:   ${actualJson}`);
        process.exit(1);
    } else {
        console.log(`PASS: ${label}`);
    }
}

{
    const buf = buildDocx("Hello {name}, welcome to {project}!");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, ["name", "project"], "simple placeholders");
}

{
    const buf = buildDocx("Project: {project_name}. Requirements: {#requirements}{id}{/requirements}");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, ["id", "project_name", "requirements"], "loop + simple");
}

{
    const buf = buildDocx("{name} and {name} again, and {name} once more");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, ["name"], "deduplication");
}

{
    const buf = buildDocx("{^empty}No data{/empty}");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, ["empty"], "inverted section");
}

{
    const buf = buildDocx("Just plain text here.");
    const keys = extractPlaceholderKeys(buf);
    assertEqual(keys, [], "no placeholders");
}

// ── parseTemplate (structured) ────────────────────────────────

// Test: top-level only
{
    const buf = buildDocx("Hello {name}, welcome to {project}!");
    const r = parseTemplate(buf);
    assertEqual(r.topLevelKeys, ["name", "project"], "parseTemplate: top-level only — keys");
    assertEqual(r.loops, [], "parseTemplate: top-level only — no loops");
}

// Test: one loop with columns, plus a top-level
{
    const buf = buildDocx("Projekt: {project_name} Reqs: {#requirements}{id} - {title} [{priority}]{/requirements}");
    const r = parseTemplate(buf);
    assertEqual(r.topLevelKeys, ["project_name"], "parseTemplate: loop+top — top-level");
    assertEqual(r.loops, [{ key: "requirements", columns: ["id", "priority", "title"] }], "parseTemplate: loop+top — loops");
}

// Test: multiple loops, only inner keys appear as columns (not at top level)
{
    const buf = buildDocx("{a} {#loop1}{x}{/loop1} {b} {#loop2}{y}{z}{/loop2} {c}");
    const r = parseTemplate(buf);
    assertEqual(r.topLevelKeys, ["a", "b", "c"], "parseTemplate: multi-loop — top-level");
    assertEqual(r.loops, [
        { key: "loop1", columns: ["x"] },
        { key: "loop2", columns: ["y", "z"] },
    ], "parseTemplate: multi-loop — loops");
}

// Test: inverted section treated like a loop
{
    const buf = buildDocx("{^empty}{msg}{/empty} {visible}");
    const r = parseTemplate(buf);
    assertEqual(r.topLevelKeys, ["visible"], "parseTemplate: inverted — top-level");
    assertEqual(r.loops, [{ key: "empty", columns: ["msg"] }], "parseTemplate: inverted — loops");
}

// Test: nested loops — inner keys attributed to outermost loop
{
    const buf = buildDocx("{#outer}{o}{#inner}{i}{/inner}{/outer}");
    const r = parseTemplate(buf);
    assertEqual(r.topLevelKeys, [], "parseTemplate: nested — top-level");
    assertEqual(r.loops, [{ key: "outer", columns: ["i", "o"] }], "parseTemplate: nested — keys roll up to outermost");
}

console.log("\nAll parser tests passed.");
