/**
 * Benchmark: run extractSymbols() against the entire BC 26 Base Application.
 * Expects path as arg 0, e.g.:
 *   npx tsx __benchmark_baseapp.ts "C:/Users/40559/Documents/Microsoft_Base Application_26.0.30643.34048/src"
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { extractSymbols, type ALSymbol } from './al-symbols.ts';

const ROOT = process.argv[2];
if (!ROOT) {
    console.error('Usage: tsx __benchmark_baseapp.ts <src-root>');
    process.exit(1);
}

function walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        const s = statSync(full);
        if (s.isDirectory()) walk(full, out);
        else if (entry.endsWith('.al')) out.push(full);
    }
    return out;
}

interface FileResult {
    filePath: string;
    symbolCount: number;
    symbols?: ALSymbol[];
    error?: string;
    elapsedMs: number;
}

const files = walk(ROOT);
console.log(`Found ${files.length} AL files.\n`);

const results: FileResult[] = [];
const byType = new Map<string, number>();
let total = 0;
const t0 = Date.now();

for (const f of files) {
    const rel = relative(ROOT, f).split(sep).join('/');
    const start = Date.now();
    try {
        const content = readFileSync(f, 'utf-8');
        const symbols = extractSymbols(content, rel);
        results.push({ filePath: rel, symbolCount: symbols.length, symbols, elapsedMs: Date.now() - start });
        for (const s of symbols) byType.set(s.type, (byType.get(s.type) ?? 0) + 1);
        total += symbols.length;
    } catch (err: any) {
        results.push({ filePath: rel, symbolCount: 0, error: err.message, elapsedMs: Date.now() - start });
    }
}

const elapsed = Date.now() - t0;

/* -------- aggregate stats -------- */

console.log('='.repeat(60));
console.log(`PROCESSED: ${files.length} files in ${elapsed}ms`);
console.log(`TOTAL SYMBOLS: ${total}`);
console.log(`AVG SYMBOLS/FILE: ${(total / files.length).toFixed(1)}`);
console.log();
console.log('BY TYPE:');
const sortedTypes = [...byType.entries()].sort((a, b) => b[1] - a[1]);
for (const [t, c] of sortedTypes) console.log(`  ${t.padEnd(20)} ${c}`);

/* -------- anomalies -------- */

console.log();
console.log('='.repeat(60));
console.log('ANOMALY DETECTION');
console.log('='.repeat(60));

const errored = results.filter(r => r.error);
console.log(`\nErrored files: ${errored.length}`);
for (const r of errored.slice(0, 10)) console.log(`  - ${r.filePath}: ${r.error}`);

const zeroSymbol = results.filter(r => !r.error && r.symbolCount === 0);
console.log(`\nFiles with 0 symbols: ${zeroSymbol.length}`);
for (const r of zeroSymbol.slice(0, 10)) console.log(`  - ${r.filePath}`);

// Symbols with lineEnd < lineStart or lineEnd beyond file length.
let badRange = 0;
const badRangeSamples: string[] = [];
for (const r of results) {
    if (!r.symbols) continue;
    const content = readFileSync(join(ROOT, r.filePath.split('/').join(sep)), 'utf-8');
    const lineCount = content.split('\n').length;
    for (const s of r.symbols) {
        if (s.lineEnd < s.lineStart || s.lineStart < 1 || s.lineEnd > lineCount) {
            badRange++;
            if (badRangeSamples.length < 10) {
                badRangeSamples.push(
                    `  - ${r.filePath}: ${s.type} "${s.name}" L${s.lineStart}-${s.lineEnd} (file has ${lineCount} lines)`
                );
            }
            break; // one per file is enough
        }
    }
}
console.log(`\nFiles with at least 1 bad line range: ${badRange}`);
for (const s of badRangeSamples) console.log(s);

/* -------- scale distribution -------- */

console.log();
console.log('='.repeat(60));
console.log('TOP 10 FILES BY SYMBOL COUNT');
console.log('='.repeat(60));
const topFiles = [...results].sort((a, b) => b.symbolCount - a.symbolCount).slice(0, 10);
for (const r of topFiles) {
    console.log(`  ${String(r.symbolCount).padStart(5)} symbols  ${r.filePath}`);
}

/* -------- spot-check famous files -------- */

console.log();
console.log('='.repeat(60));
console.log('SPOT CHECKS');
console.log('='.repeat(60));

const famous = [
    'Sales-Post.Codeunit.al',
    'SalesHeader.Table.al',
    'SalesLine.Table.al',
    'Customer.Table.al',
    'Item.Table.al',
    'SalesOrder.Page.al',
    'GenJnlPost.Codeunit.al',
];

for (const name of famous) {
    const hit = results.find(r => r.filePath.endsWith('/' + name) || r.filePath.endsWith(name));
    if (!hit) {
        console.log(`\n${name}: NOT FOUND`);
        continue;
    }
    console.log(`\n${name}  →  ${hit.filePath}  (${hit.symbolCount} symbols)`);
    if (!hit.symbols) continue;
    const byT = new Map<string, number>();
    for (const s of hit.symbols) byT.set(s.type, (byT.get(s.type) ?? 0) + 1);
    const parts = [...byT.entries()].map(([t, c]) => `${t}=${c}`).join(', ');
    console.log(`  ${parts}`);
    // Show first object-level symbol
    const obj = hit.symbols.find(s => s.objectId !== undefined);
    if (obj) {
        console.log(`  header: ${obj.signature}  (L${obj.lineStart}-${obj.lineEnd})`);
    }
    // Show a procedure sample
    const proc = hit.symbols.find(s => s.type === 'procedure');
    if (proc) {
        console.log(`  sample proc: ${proc.signature}  (L${proc.lineStart}-${proc.lineEnd})`);
    }
    const events = hit.symbols.filter(s => s.type === 'event');
    if (events.length) console.log(`  events: ${events.length}`);
    const subs = hit.symbols.filter(s => s.type === 'eventsubscriber');
    if (subs.length) console.log(`  eventsubscribers: ${subs.length}`);
}
