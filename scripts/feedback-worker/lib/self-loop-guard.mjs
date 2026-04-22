// scripts/feedback-worker/lib/self-loop-guard.mjs
import { getRecentMergedAutoFixes } from './github-issues.mjs';

/**
 * Prüft, ob ein Issue-Body auf eine Datei zielt, die ein vorheriger auto-fix der
 * letzten 24 h angefasst hat. Grobe Heuristik: gh liefert uns nur die geänderten
 * Files der letzten auto-fix PRs — wir matchen per Substring oder path-Segment
 * gegen den Issue-Body (URL, Pfade, Feature-Namen).
 *
 * Rückgabe: { isLoop: boolean, matchedFiles: string[], reason: string }
 */
export async function checkSelfLoop({ issue, repo, token }) {
  const prs = await getRecentMergedAutoFixes({ repo, token, hoursBack: 24 }).catch(() => []);
  if (prs.length === 0) return { isLoop: false, matchedFiles: [], reason: '' };

  const body = String(issue.body || '').toLowerCase();
  const matched = [];

  for (const pr of prs) {
    const files = (pr.files || []).map((f) => f.path || f.filename || '').filter(Boolean);
    for (const f of files) {
      const pathLower = f.toLowerCase();
      if (!pathLower) continue;
      const segments = pathLower.split('/').filter((s) => s.length > 3);
      for (const seg of segments) {
        if (body.includes(seg)) {
          matched.push(f);
          break;
        }
      }
    }
  }

  if (matched.length === 0) return { isLoop: false, matchedFiles: [], reason: '' };
  const unique = [...new Set(matched)].slice(0, 5);
  return {
    isLoop: true,
    matchedFiles: unique,
    reason: `Issue erwähnt Dateien, die in den letzten 24h durch einen auto-fix verändert wurden: ${unique.join(', ')}`,
  };
}
