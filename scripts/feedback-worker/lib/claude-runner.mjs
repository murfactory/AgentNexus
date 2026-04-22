// scripts/feedback-worker/lib/claude-runner.mjs
import { spawn } from 'node:child_process';
import { writeFile, unlink, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const DECISION_RE = /<<<DECISION>>>\s*([\s\S]*?)\s*<<<END>>>/;
const PLAN_RE = /<<<PLAN>>>\s*([\s\S]*?)\s*<<<END>>>/;

function safeJsonParse(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

export function extractDecision(output) {
  const m = output.match(DECISION_RE);
  if (!m) return null;
  return safeJsonParse(m[1]);
}

export function extractPlan(output) {
  const all = [...output.matchAll(new RegExp(PLAN_RE, 'g'))];
  if (all.length === 0) return null;
  return safeJsonParse(all[all.length - 1][1]);
}

/**
 * Runs the Claude Code CLI in non-interactive mode with bypassed permissions.
 * Emits 'claude-output' events every time a new chunk of stdout arrives (buffered
 * to full lines). Returns { code, stdout, stderr, killedReason }.
 *
 * killedReason is 'stall' | 'hard' | null.
 */
export async function runClaude({
  promptText,
  cwd,
  anthropicAuthToken,
  maxTurns = 50,
  softTimeoutMs = 30 * 60_000,
  hardTimeoutMs = 60 * 60_000,
  stallTimeoutMs = 5 * 60_000,
  onChunk,
}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'feedback-prompt-'));
  const promptFile = path.join(dir, 'prompt.md');
  await writeFile(promptFile, promptText, 'utf-8');

  return new Promise((resolve) => {
    const child = spawn('claude', [
      '-p',
      promptFile,
      '--output-format', 'text',
      '--permission-mode', 'bypassPermissions',
      '--max-turns', String(maxTurns),
    ], {
      cwd,
      env: { ...process.env, ANTHROPIC_AUTH_TOKEN: anthropicAuthToken ?? process.env.ANTHROPIC_AUTH_TOKEN },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let killedReason = null;
    let lastOutputAt = Date.now();
    const start = Date.now();
    let lineBuf = '';

    const stall = setInterval(() => {
      const elapsedTotal = Date.now() - start;
      const elapsedStall = Date.now() - lastOutputAt;
      if (elapsedTotal > hardTimeoutMs) {
        killedReason = 'hard';
        try { child.kill('SIGKILL'); } catch {}
      } else if (elapsedTotal > softTimeoutMs && elapsedStall > stallTimeoutMs) {
        killedReason = 'stall';
        try { child.kill('SIGTERM'); } catch {}
      }
    }, 5000);

    child.stdout.on('data', (buf) => {
      const chunk = buf.toString('utf-8');
      stdout += chunk;
      lastOutputAt = Date.now();
      lineBuf += chunk;
      const nl = lineBuf.lastIndexOf('\n');
      if (nl >= 0) {
        const lines = lineBuf.slice(0, nl).split('\n');
        lineBuf = lineBuf.slice(nl + 1);
        for (const line of lines) {
          if (line.trim() && onChunk) onChunk(line);
        }
      }
    });
    child.stderr.on('data', (buf) => {
      stderr += buf.toString('utf-8');
      lastOutputAt = Date.now();
    });
    child.on('error', (err) => {
      clearInterval(stall);
      resolve({ code: -1, stdout, stderr: stderr + `\n[spawn error] ${err.message}`, killedReason });
    });
    child.on('close', (code) => {
      clearInterval(stall);
      if (lineBuf.trim() && onChunk) onChunk(lineBuf.trim());
      unlink(promptFile).catch(() => {});
      resolve({ code, stdout, stderr, killedReason });
    });
  });
}
