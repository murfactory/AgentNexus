/**
 * Next.js instrumentation hook — runs once on server boot.
 *
 * Defensively unset legacy OpenAI env vars that the `openai` npm-SDK reads
 * implicitly. If `OPENAI_BASE_URL` or `OPENAI_API_KEY` are still present in
 * the App Service config, the `AzureOpenAI` client throws
 * "baseURL and endpoint are mutually exclusive" because the SDK auto-picks
 * the legacy baseURL while we explicitly pass `endpoint` for Azure.
 *
 * Since the app uses Azure Foundry exclusively (via AZURE_OPENAI_*), these
 * legacy vars must not leak into the runtime — strip them once at boot.
 */
export async function register() {
  if (process.env.OPENAI_BASE_URL) {
    console.warn('[instrumentation] Stripping OPENAI_BASE_URL to prevent AzureOpenAI conflict');
    delete process.env.OPENAI_BASE_URL;
  }
  if (process.env.OPENAI_API_KEY) {
    console.warn('[instrumentation] Stripping OPENAI_API_KEY (use AZURE_OPENAI_API_KEY for Foundry)');
    delete process.env.OPENAI_API_KEY;
  }
}
