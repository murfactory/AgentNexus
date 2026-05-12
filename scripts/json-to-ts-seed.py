"""Convert a JSON catalog (from extract-scope-catalog.py) to a TS seed file.

Usage: python scripts/json-to-ts-seed.py <input.json> <output.ts> <CONST_NAME>
Example: python scripts/json-to-ts-seed.py C:\\temp\\us-seed.json shared/data/scope-catalog/us.ts US_SEED
"""
import json
import sys


def esc(s: str) -> str:
    return s.replace('\\', '\\\\').replace("'", "\\'")


def emit(d: dict, const_name: str) -> str:
    region = d['region']
    lines = [
        f"// shared/data/scope-catalog/{region.lower()}.ts",
        "// Generated from the RSM Excel scope sheet via scripts/extract-scope-catalog.py",
        "// + scripts/json-to-ts-seed.py. Edit by hand from here on; this file is the",
        "// source-of-truth for the seed migration.",
        "import type { CatalogRegionSeed } from './types';",
        "",
        f"export const {const_name}: CatalogRegionSeed = {{",
        f"    region: '{region}',",
        "    groups: [",
    ]
    for gi, g in enumerate(d['groups']):
        lines.append("        {")
        lines.append(f"            code: '{esc(g['code'])}',")
        lines.append(f"            name: '{esc(g['name'])}',")
        lines.append(f"            sort_order: {(gi + 1) * 10},")
        lines.append("            sections: [")
        for si, s in enumerate(g['sections']):
            lines.append("                {")
            lines.append(f"                    code: '{esc(s['code'])}',")
            lines.append(f"                    name: '{esc(s['name'])}',")
            lines.append(f"                    default_multiplier: {s.get('default_multiplier', 1)},")
            lines.append(f"                    sort_order: {(si + 1) * 10},")
            lines.append("                    items: [")
            for ii, it in enumerate(s['items']):
                opts = []
                opts.append(f"code: '{esc(it['code'])}'")
                opts.append(f"name: '{esc(it['name'])}'")
                if it.get('description'):
                    opts.append(f"description: '{esc(it['description'])}'")
                opts.append(f"multiplier: {it['multiplier']}")
                if it.get('default_in_scope'):
                    opts.append("default_in_scope: true")
                opts.append(f"sort_order: {(ii + 1) * 10}")
                lines.append(f"                        {{ {', '.join(opts)} }},")
            lines.append("                    ],")
            lines.append("                },")
        lines.append("            ],")
        lines.append("        },")
    lines.append("    ],")
    lines.append("};")
    lines.append("")
    return "\n".join(lines)


if __name__ == '__main__':
    if len(sys.argv) < 4:
        print("Usage: python scripts/json-to-ts-seed.py <input.json> <output.ts> <CONST_NAME>", file=sys.stderr)
        sys.exit(2)
    in_path, out_path, const_name = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(in_path, encoding='utf-8') as f:
        d = json.load(f)
    ts = emit(d, const_name)
    with open(out_path, 'w', encoding='utf-8') as f:
        f.write(ts)
    print(f'Wrote {out_path} ({len(ts)} bytes)')
