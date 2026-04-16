#!/usr/bin/env node
/**
 * Dev Board Worker — polls the Staging API for pending tickets and runs
 * the Claude Code automation pipeline locally. Designed to run 24/7 as
 * a systemd service on an Azure VM.
 *
 * Required env vars:
 *   DEVBOARD_API_URL          (e.g. https://rsm-nxs-stg-4q7.azurewebsites.net)
 *   DEVBOARD_WORKER_API_KEY   (shared secret with Azure App)
 *   ANTHROPIC_AUTH_TOKEN      (Claude Code auth)
 *   GH_TOKEN                  (GitHub PAT for gh CLI)
 *
 * Optional:
 *   WORKER_ID                 (default: hostname)
 *   POLL_INTERVAL_MS          (default: 30000)
 *   CLAUDE_TIMEOUT_MS         (default: 600000 = 10min)
 */

import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { hostname } from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const execAsync = promisify(exec);

const API_URL = (process.env.DEVBOARD_API_URL || '').replace(/\/$/, '');
const API_KEY = process.env.DEVBOARD_WORKER_API_KEY;
const WORKER_ID = process.env.WORKER_ID || `worker-${hostname()}`;
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS) || 30000;
const CLAUDE_TIMEOUT_MS = Number(process.env.CLAUDE_TIMEOUT_MS) || 600000;

if (!API_URL || !API_KEY) {
  console.error('ERROR: DEVBOARD_API_URL and DEVBOARD_WORKER_API_KEY env vars required.');
  process.exit(1);
}

const headers = () => ({
  'Authorization': `Bearer ${API_KEY}`,
  'Content-Type': 'application/json',
});

async function api(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${res.status} ${res.statusText} on ${path}: ${text.substring(0, 300)}`);
  }
  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') || '';
  return ct.includes('application/json') ? res.json() : res.text();
}

async function heartbeat() {
  try {
    await api('/api/dev-board/worker/heartbeat', {
      method: 'POST',
      body: JSON.stringify({
        workerId: WORKER_ID,
        hostname: hostname(),
        metadata: { pid: process.pid, startedAt: new Date().toISOString(), version: '0.1.0' },
      }),
    });
  } catch (err) {
    console.warn('[heartbeat] failed:', err.message);
  }
}

async function fetchPending() {
  const data = await api('/api/dev-board/worker/pending');
  return data.cards || [];
}

async function claimCard(cardId) {
  try {
    const res = await fetch(`${API_URL}/api/dev-board/worker/claim/${cardId}`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ workerId: WORKER_ID }),
    });
    if (res.status === 409) return null; // already claimed
    if (!res.ok) throw new Error(`Claim failed: ${res.status}`);
    const data = await res.json();
    return data.card;
  } catch (err) {
    console.warn(`[claim ${cardId}] failed:`, err.message);
    return null;
  }
}

async function fetchPrompt(cardId, isRework) {
  const url = `/api/dev-board/cards/${cardId}/prompt?isRework=${isRework ? 'true' : 'false'}`;
  const res = await fetch(`${API_URL}${url}`, { headers: headers() });
  if (!res.ok) throw new Error(`Prompt fetch failed: ${res.status}`);
  return res.text();
}

async function reportResult(cardId, result) {
  try {
    await api('/api/dev-board/worker/callback', {
      method: 'POST',
      body: JSON.stringify({ cardId, ...result }),
    });
  } catch (err) {
    console.error(`[callback ${cardId}] failed:`, err.message);
  }
}

function sanitizeForShell(s) {
  return String(s || '').replace(/[`$"\\]/g, (c) => `\\${c}`);
}

async function runGit(cmd, cwd, logs) {
  logs.push(`$ git ${cmd}`);
  try {
    const { stdout, stderr } = await execAsync(`git ${cmd}`, { cwd, timeout: 60000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    if (stdout.trim()) logs.push(stdout.trim().substring(0, 300));
    if (stderr && !stderr.includes('Already up to date') && !stderr.includes('Switched to')) {
      logs.push(`  stderr: ${stderr.trim().substring(0, 200)}`);
    }
    return stdout.trim();
  } catch (err) {
    const msg = err.stderr?.trim() || err.message;
    logs.push(`  ERROR: ${msg}`);
    throw new Error(`git ${cmd}: ${msg}`);
  }
}

async function processCard(card) {
  const logs = [];
  const log = (m) => { logs.push(`[${new Date().toISOString().substring(11, 19)}] ${m}`); console.log(`[${card.work_item_id}] ${m}`); };

  const repo = card._repo;
  const isRework = card._isRework;

  log(`═══ Starte ${isRework ? 'REWORK' : 'Implementation'} für AB#${card.work_item_id}: ${card.title} ═══`);

  if (!repo || !repo.localPath) {
    await reportResult(card.id, { status: 'failed', error: 'Kein Repo-Mapping konfiguriert', logs });
    return;
  }

  try {
    // 1. Verify repo exists
    if (!fs.existsSync(repo.localPath)) {
      throw new Error(`Repo-Pfad existiert nicht: ${repo.localPath}`);
    }

    // 2. Compute branch name
    const slug = (card.title || 'task')
      .toLowerCase()
      .replace(/[äöüß]/g, (c) => ({ 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' }[c] || c))
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 40);
    const branchName = `feature/AB#${card.work_item_id}-${slug}`;
    const baseBranch = repo.baseBranch || 'main';

    // 3. Setup git env with repo PAT if provided
    const gitEnv = { ...process.env };
    if (repo.patSecret) gitEnv.GH_TOKEN = repo.patSecret;

    // 4. Git setup
    log('═══ Git Setup ═══');
    await runGit('status --porcelain', repo.localPath, logs).then(s => s && runGit('stash', repo.localPath, logs));
    await runGit('fetch origin', repo.localPath, logs);
    await runGit(`checkout ${baseBranch}`, repo.localPath, logs);
    await runGit(`pull origin ${baseBranch}`, repo.localPath, logs);

    if (isRework) {
      try {
        await runGit(`checkout ${branchName}`, repo.localPath, logs);
        await runGit(`pull origin ${branchName} --rebase`, repo.localPath, logs).catch(() => log('Kein Remote — weiter mit lokal.'));
        log(`REWORK auf bestehendem Branch ${branchName}`);
      } catch {
        await runGit(`checkout -b ${branchName}`, repo.localPath, logs);
        log(`Neuer Branch erstellt (REWORK-Flag gesetzt aber Branch war neu)`);
      }
    } else {
      try {
        await runGit(`checkout -b ${branchName}`, repo.localPath, logs);
      } catch {
        log(`Branch ${branchName} existiert bereits → wechsle`);
        await runGit(`checkout ${branchName}`, repo.localPath, logs);
      }
    }

    // 5. Fetch prompt
    log('═══ Prompt laden ═══');
    const prompt = await fetchPrompt(card.id, isRework);
    log(`Prompt: ${prompt.length} Zeichen`);

    // 6. Run Claude Code
    log('═══ Claude Code läuft ═══');
    const promptFile = path.join(os.tmpdir(), `devboard-prompt-${card.work_item_id}-${Date.now()}.md`);
    fs.writeFileSync(promptFile, prompt, 'utf-8');

    try {
      const { stdout, stderr } = await execAsync(
        `claude -p "${sanitizeForShell(promptFile)}" --output-format text`,
        { cwd: repo.localPath, timeout: CLAUDE_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024, env: { ...process.env, ANTHROPIC_AUTH_TOKEN: process.env.ANTHROPIC_AUTH_TOKEN } }
      );
      if (stderr) log(`Claude stderr: ${stderr.substring(0, 300)}`);
      log(`Claude Output: ${(stdout || '').substring(0, 300)}...`);
    } finally {
      try { fs.unlinkSync(promptFile); } catch {}
    }

    // 7. Commit & Push
    log('═══ Commit & Push ═══');
    const changes = await runGit('status --porcelain', repo.localPath, logs);
    let prUrl = card.pr_url || null;

    if (changes) {
      await runGit('add -A', repo.localPath, logs);
      const prefix = isRework ? 'fix' : 'feat';
      const suffix = isRework ? ' (rework)' : '';
      const msg = `${prefix}(AB#${card.work_item_id})${suffix}: ${sanitizeForShell(card.title || '').substring(0, 80)}\\n\\nAutomated by Dev Board Worker ${WORKER_ID}.\\nWork Item: AB#${card.work_item_id}\\nProject: ${card.devops_project}`;
      await runGit(`commit -m "${msg}"`, repo.localPath, logs);
      await runGit(`push -u origin ${branchName}`, repo.localPath, logs);
      log('Push erfolgreich.');

      // 8. Create PR (only if not rework)
      if (!isRework) {
        try {
          const title = `feat(AB#${card.work_item_id}): ${(card.title || '').substring(0, 60)}`;
          const body = `Automated by Dev Board. AB#${card.work_item_id}`;
          const { stdout } = await execAsync(
            `gh pr create --title "${sanitizeForShell(title)}" --body "${sanitizeForShell(body)}" --base ${baseBranch}`,
            { cwd: repo.localPath, timeout: 30000, env: gitEnv }
          );
          prUrl = stdout.trim();
          log(`PR erstellt: ${prUrl}`);
        } catch (err) {
          log(`PR-Erstellung fehlgeschlagen: ${err.message?.substring(0, 200)}`);
        }
      }
    } else {
      log('WARNUNG: Keine Änderungen nach Claude Code.');
    }

    await reportResult(card.id, {
      status: 'success',
      branchName,
      prUrl,
      logs,
    });
    log(`✓ AB#${card.work_item_id} abgeschlossen.`);
  } catch (err) {
    log(`FEHLER: ${err.message}`);
    await reportResult(card.id, {
      status: 'failed',
      error: err.message,
      logs,
    });
  }
}

async function mainLoop() {
  console.log(`[worker] ${WORKER_ID} starting, polling ${API_URL} every ${POLL_INTERVAL_MS}ms`);
  await heartbeat();
  let busy = false;

  setInterval(heartbeat, Math.min(POLL_INTERVAL_MS * 2, 120000));

  while (true) {
    if (busy) { await new Promise(r => setTimeout(r, POLL_INTERVAL_MS)); continue; }
    busy = true;
    try {
      const pending = await fetchPending();
      if (pending.length === 0) {
        // idle
      } else {
        console.log(`[worker] ${pending.length} pending ticket(s) gefunden`);
        for (const card of pending) {
          const claimed = await claimCard(card.id);
          if (!claimed) continue; // someone else got it
          await processCard({ ...card, ...claimed });
          break; // one at a time, then poll again
        }
      }
    } catch (err) {
      console.error('[worker] loop error:', err.message);
    } finally {
      busy = false;
    }
    await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
  }
}

process.on('SIGINT', () => { console.log('\n[worker] SIGINT — shutting down.'); process.exit(0); });
process.on('SIGTERM', () => { console.log('\n[worker] SIGTERM — shutting down.'); process.exit(0); });

mainLoop().catch((err) => {
  console.error('[worker] fatal:', err);
  process.exit(1);
});
