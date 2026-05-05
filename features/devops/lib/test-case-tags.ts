import type { TestCase } from "./test-case-types";

export function slugify(s: string): string {
    return s
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

export interface TagsConfig {
    customerSlug?: string;
    domainTag?: string;
}

/**
 * Build the DARCO-style tag list:
 *   [customerSlug, domainTag, idPrefix, areaSlug, processSlug, sourceSlug]
 * Empty entries are dropped, duplicates removed, all values slugified.
 */
export function buildTags(tc: TestCase, cfg: TagsConfig): string[] {
    const idPrefix = tc.testCaseId?.split("-")[0]?.toLowerCase() ?? "";
    const candidates = [
        cfg.customerSlug,
        cfg.domainTag,
        idPrefix,
        tc.area && slugify(tc.area),
        tc.process && slugify(tc.process),
        tc.source && slugify(tc.source),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of candidates) {
        if (!c) continue;
        const slug = slugify(c);
        if (!slug || seen.has(slug)) continue;
        seen.add(slug);
        out.push(slug);
    }
    return out;
}
