// scripts/feedback-worker/lib/event-emitter.mjs
/**
 * Buffered event emitter with retry. Events land via POST /api/feedback-worker/events
 * at the Nexus App (URL from FEEDBACK_WORKER_API_URL). On transient failure events
 * are retained in an in-process queue and retried on the next emit(). On shutdown
 * pending events are lost — acceptable for M1 (state-labels on the GHE issue are
 * the canonical source of truth, the events are observability glue).
 */

const queue = [];
let flushing = false;

export function createEmitter({ apiUrl, apiKey, workerId, fetchImpl = fetch }) {
  const base = apiUrl.replace(/\/$/, '');

  async function post(payload) {
    const res = await fetchImpl(`${base}/api/feedback-worker/events`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`events POST ${res.status}: ${text.substring(0, 200)}`);
    }
  }

  async function flush() {
    if (flushing) return;
    flushing = true;
    try {
      while (queue.length > 0) {
        const next = queue[0];
        try {
          await post(next);
          queue.shift();
        } catch (err) {
          console.warn(`[emitter] flush failed, will retry: ${err.message}`);
          break;
        }
      }
    } finally {
      flushing = false;
    }
  }

  return {
    emit(event, issue, message, payload) {
      queue.push({
        workerId,
        issueNumber: issue.number,
        issueTitle: issue.title,
        issueUrl: issue.html_url ?? null,
        event,
        message: message ?? null,
        payload: payload ?? null,
        timestamp: new Date().toISOString(),
      });
      flush().catch(() => {});
    },
    async flushNow() {
      await flush();
    },
  };
}

export function createHeartbeat({ apiUrl, apiKey, workerId, hostname, fetchImpl = fetch }) {
  const base = apiUrl.replace(/\/$/, '');
  return async function heartbeat(status, metadata) {
    try {
      const res = await fetchImpl(`${base}/api/feedback-worker/heartbeat`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ workerId, hostname, status, metadata: metadata ?? null }),
      });
      if (!res.ok) {
        console.warn(`[heartbeat] ${res.status} ${res.statusText}`);
      }
    } catch (err) {
      console.warn(`[heartbeat] failed: ${err.message}`);
    }
  };
}
