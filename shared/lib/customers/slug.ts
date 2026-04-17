// shared/lib/customers/slug.ts

const UMLAUT_MAP: Record<string, string> = {
  "ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss",
  "Ä": "Ae", "Ö": "Oe", "Ü": "Ue",
};

export function sanitizeSlug(input: string): string {
  let s = input.trim();
  s = s.replace(/[äöüÄÖÜß]/g, (c) => UMLAUT_MAP[c] ?? c);
  s = s.toLowerCase();
  s = s.replace(/[^a-z0-9-]+/g, "-");
  s = s.replace(/-+/g, "-");
  s = s.replace(/^-+|-+$/g, "");
  if (!s) s = "customer";
  return s.slice(0, 64);
}

/**
 * Resolve a non-conflicting slug. Passes `isTaken(candidate)` for each try,
 * appending -2, -3, ... until unique.
 */
export async function resolveUniqueSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const clean = sanitizeSlug(base);
  if (!(await isTaken(clean))) return clean;
  for (let i = 2; i < 1000; i++) {
    const cand = `${clean}-${i}`.slice(0, 64);
    if (!(await isTaken(cand))) return cand;
  }
  throw new Error(`Could not resolve unique slug for '${base}'`);
}
