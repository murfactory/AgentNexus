// scripts/feedback-worker/lib/slugify.mjs
const UMLAUT_MAP = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss', 'Ä': 'Ae', 'Ö': 'Oe', 'Ü': 'Ue' };

export function slugify(text, maxLen = 40) {
  return String(text || '')
    .toLowerCase()
    .replace(/[äöüßÄÖÜ]/g, (c) => UMLAUT_MAP[c] || c)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, maxLen);
}

export function branchName(issueNumber, title) {
  const slug = slugify(title, 40);
  return `auto-fix/issue-${issueNumber}${slug ? `-${slug}` : ''}`;
}

export function formatCommitTitle(type, title, issueNumber) {
  const prefix = type === 'feature' ? 'feat(auto-feedback)' : 'fix(auto-feedback)';
  const maxTitle = 100;
  const clean = String(title || '').replace(/\s+/g, ' ').trim().substring(0, maxTitle);
  return `${prefix}: ${clean} (#${issueNumber})`;
}

export function formatPrTitle(title, issueNumber) {
  const maxTitle = 90;
  const clean = String(title || '').replace(/\s+/g, ' ').trim().substring(0, maxTitle);
  return `🤖 auto-fix #${issueNumber}: ${clean}`;
}
