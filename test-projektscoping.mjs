import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

const baseUrl = process.argv[2] || 'http://localhost:3000';
const password = process.argv[3] || 'NexusTest2026!';

console.log(`Testing Projektscoping against: ${baseUrl}`);

// --- Login ---
await page.goto(`${baseUrl}/api/auth/signin`, { waitUntil: 'networkidle', timeout: 30000 });
await page.fill('input[name="email"]', 'test@rsm-nexus.dev');
await page.fill('input[name="password"]', password);
await page.click('button:has-text("Sign in with Test Account")');
await page.waitForURL('**/de**', { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(2000);
console.log(`✓ Logged in → ${page.url()}`);

// --- 1. Dashboard ---
await page.goto(`${baseUrl}/de`, { waitUntil: 'networkidle', timeout: 15000 });
await page.waitForTimeout(2000);
await page.screenshot({ path: 'screenshots/projektscoping-dashboard.png', fullPage: true });
console.log('✓ screenshots/projektscoping-dashboard.png');

// --- 2. Liste ---
await page.goto(`${baseUrl}/de/projektscoping`, { waitUntil: 'networkidle', timeout: 15000 });
await page.waitForTimeout(2000);
await page.screenshot({ path: 'screenshots/projektscoping-list.png', fullPage: true });
console.log('✓ screenshots/projektscoping-list.png');

// --- 3. Admin Catalog (Test-Account has admin role per CLAUDE.md) ---
await page.goto(`${baseUrl}/de/settings/scope-catalog`, { waitUntil: 'networkidle', timeout: 15000 });
await page.waitForTimeout(2000);
await page.screenshot({ path: 'screenshots/projektscoping-admin-catalog.png', fullPage: true });
console.log('✓ screenshots/projektscoping-admin-catalog.png');

// --- 4. Create a smoke-test project, then visit detail ---
await page.goto(`${baseUrl}/de/projektscoping`, { waitUntil: 'networkidle', timeout: 15000 });
await page.waitForTimeout(1000);
const createBtn = await page.$('button:has-text("Neues Projekt")');
if (createBtn) {
  await createBtn.click();
  await page.waitForTimeout(500);
  await page.fill('input[maxlength="200"]', `Smoke Test ${new Date().toISOString().slice(0, 19)}`);
  await page.click('button[type="submit"]');
  // Dialog closes, we navigate to detail
  await page.waitForURL(/\/projektscoping\/\d+/, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'screenshots/projektscoping-detail.png', fullPage: true });
  console.log('✓ screenshots/projektscoping-detail.png');
} else {
  console.log('✗ Create button not found on list page — skipping detail test');
}

await browser.close();
console.log('Done.');
