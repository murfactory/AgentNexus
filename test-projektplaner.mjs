import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

const baseUrl = process.argv[2] || 'http://localhost:3002';
const password = process.argv[3] || 'NexusTest2026!';

console.log(`Testing Projektplaner against: ${baseUrl}`);

// --- Login ---
await page.goto(`${baseUrl}/api/auth/signin`, { waitUntil: 'networkidle', timeout: 30000 });
await page.fill('input[name="email"]', 'test@rsm-nexus.dev');
await page.fill('input[name="password"]', password);
await page.click('button:has-text("Sign in with Test Account")');
await page.waitForURL('**/de**', { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(2000);
console.log(`✓ Logged in → ${page.url()}`);

// --- 1. List page ---
await page.goto(`${baseUrl}/de/projektplaner`, { waitUntil: 'networkidle', timeout: 15000 });
await page.waitForTimeout(2000);
await page.screenshot({ path: 'screenshots/projektplaner-list.png', fullPage: true });
console.log('✓ screenshots/projektplaner-list.png');

// --- 2. Ensure at least one project exists; pick its id ---
// Try to find an existing project link on the page first.
let projectId = null;
const firstLink = await page.$('a[href*="/projektplaner/projekte/"]');
if (firstLink) {
  const href = await firstLink.getAttribute('href');
  const m = href && href.match(/\/projektplaner\/projekte\/([^/?#]+)/);
  if (m) projectId = m[1];
  console.log(`✓ Found existing project: ${projectId}`);
}

if (!projectId) {
  // Create a smoke-test project via API (cookies from logged-in page context).
  const cookies = await context.cookies();
  const cookieHeader = cookies.map(c => `${c.name}=${c.value}`).join('; ');
  const today = new Date();
  const addDays = (n) => {
    const d = new Date(today); d.setDate(d.getDate() + n); return d.toISOString().slice(0,10);
  };
  const body = {
    name: `Smoke Test ${today.toISOString().slice(0,19)}`,
    customerName: 'Playwright GmbH',
    startDate: addDays(0),
    endDate: addDays(84),
    status: 'active',
  };
  const res = await page.request.post(`${baseUrl}/api/projektplaner/projekte`, {
    data: body,
    headers: { cookie: cookieHeader, 'content-type': 'application/json' },
  });
  if (!res.ok()) {
    console.log(`✗ Could not create project: ${res.status()} ${await res.text()}`);
    await browser.close();
    process.exit(1);
  }
  const json = await res.json();
  projectId = json.id || json.project?.id || json.data?.id;
  console.log(`✓ Created project: ${projectId}`);
}

// --- 3. Detail — Timeline tab ---
await page.goto(`${baseUrl}/de/projektplaner/projekte/${projectId}`, { waitUntil: 'networkidle', timeout: 15000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: 'screenshots/projektplaner-detail-timeline.png', fullPage: true });
console.log('✓ screenshots/projektplaner-detail-timeline.png');

// --- 4. Detail — Status tab ---
const statusTab = await page.$('button:has-text("Status"), a:has-text("Status")');
if (statusTab) {
  await statusTab.click();
  await page.waitForTimeout(1500);
}
await page.screenshot({ path: 'screenshots/projektplaner-detail-status.png', fullPage: true });
console.log('✓ screenshots/projektplaner-detail-status.png');

// --- 5. Detail — Logs tab ---
const logsTab = await page.$('button:has-text("Logs"), a:has-text("Logs")');
if (logsTab) {
  await logsTab.click();
  await page.waitForTimeout(1500);
}
await page.screenshot({ path: 'screenshots/projektplaner-detail-logs.png', fullPage: true });
console.log('✓ screenshots/projektplaner-detail-logs.png');

// --- 6. PPT export smoke ---
// Use current ISO week-Monday.
const monday = (() => {
  const d = new Date();
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = (day === 0 ? -6 : 1 - day);
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
})();

const cookies = await context.cookies();
const cookieHeader = cookies.map(c => `${c.name}=${c.value}`).join('; ');
const exportUrl = `${baseUrl}/api/projektplaner/projekte/${projectId}/weekly-status/${monday}/export`;
const exportRes = await page.request.post(exportUrl, {
  headers: { cookie: cookieHeader },
});
const status = exportRes.status();
if (status === 200) {
  const buf = await exportRes.body();
  console.log(`✓ Export 200 OK — pptx bytes=${buf.length}`);
} else if (status === 400) {
  const text = await exportRes.text();
  if (/status/i.test(text) || /weekly/i.test(text) || /not found/i.test(text)) {
    console.log(`✓ Export 400 as expected (no status row yet): ${text.slice(0, 120)}`);
  } else {
    console.log(`⚠ Export 400 but unexpected body: ${text.slice(0, 200)}`);
  }
} else {
  console.log(`✗ Export unexpected status ${status}: ${(await exportRes.text()).slice(0, 200)}`);
}

await browser.close();
console.log('\nDone! Projektplaner smoke screenshots saved in screenshots/');
