// Projektscoping smoke test.
//
// Usage:
//   node test-projektscoping.mjs                     # local, default password
//   node test-projektscoping.mjs <baseUrl>           # other env (e.g. prod)
//   node test-projektscoping.mjs <baseUrl> <pw>      # custom test-account password
//
// Exits 0 on full pass, 1 on any assertion failure. Designed to be run
// autonomously by an agent — every step prints PASS/FAIL with context.
//
// What it verifies:
//   1. Login with the test account works
//   2. /de/projektscoping renders (no blank-page regression)
//   3. The "Neues Projekt" button text has no leading "+" (was a double-plus bug)
//   4. Creating a US project navigates to the detail page
//   5. The detail counter shows "von 149" (US catalog seed completeness)
//   6. The created project gets archived again to keep the list clean

import { chromium } from 'playwright';

const baseUrl = process.argv[2] || 'http://localhost:3000';
const password = process.argv[3] || 'NexusTest2026!';
const EXPECTED_US_ITEMS = 149;

const failures = [];
function check(label, cond, detail = '') {
    if (cond) {
        console.log(`  PASS  ${label}`);
    } else {
        console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
        failures.push(label);
    }
}

console.log(`Projektscoping smoke test → ${baseUrl}`);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

try {
    // -- 1. Login --
    console.log('\n[1] Login');
    await page.goto(`${baseUrl}/api/auth/signin`, { waitUntil: 'networkidle', timeout: 30000 });

    const localEmailInput = await page.$('input[name="email"]');
    if (localEmailInput) {
        console.log('  -> using local credentials provider');
        await page.fill('input[name="email"]', 'test@rsm-nexus.dev');
        await page.fill('input[name="password"]', password);
        await page.click('button:has-text("Sign in with Test Account")');
    } else {
        console.log('  -> using Microsoft Entra ID provider');
        const entraBtn = await page.$('button:has-text("Sign in with Microsoft Entra ID")');
        if (entraBtn) {
            await entraBtn.click();
        } else {
            await page.click('form[action*="microsoft-entra-id"] button');
        }
        
        // Wait for microsoft login page
        await page.waitForURL('**/login.microsoftonline.com/**', { timeout: 15000 });
        
        // Fill email
        await page.waitForSelector('input[name="loginfmt"]', { state: 'visible', timeout: 15000 });
        await page.fill('input[name="loginfmt"]', 'test@rsm-nexus.dev');
        await page.click('input[type="submit"]');

        // Fill password
        await page.waitForSelector('input[name="passwd"]', { state: 'visible', timeout: 15000 });
        await page.fill('input[name="passwd"]', password);
        await page.click('input[type="submit"]');

        // Handle "Stay signed in?" prompt (click No / idBtn_Back)
        try {
            const staySignedInBtn = await page.waitForSelector('input[id="idBtn_Back"]', { state: 'visible', timeout: 5000 });
            if (staySignedInBtn) await staySignedInBtn.click();
        } catch (e) {
            // Prompt might not appear
        }
    }
    await page.waitForURL('**/de**', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    check('logged in', !page.url().includes('/api/auth/signin'), `current url: ${page.url()}`);

    // -- 2. List page renders --
    console.log('\n[2] List page renders (regression: was blank before #270)');
    // Use domcontentloaded — networkidle is too strict on the SPA and occasionally times out.
    await page.goto(`${baseUrl}/de/projektscoping`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2500);
    const createBtn = await page.$('button:has-text("Neues Projekt")');
    check('"Neues Projekt" button present', createBtn !== null);
    await page.screenshot({ path: 'screenshots/projektscoping-list.png', fullPage: true });

    // -- 3. Button text has no leading "+" --
    console.log('\n[3] Button text does not contain literal "+"');
    if (createBtn) {
        const txt = (await createBtn.textContent() || '').trim();
        check('button text === "Neues Projekt"', txt === 'Neues Projekt', `actual: "${txt}"`);
    } else {
        check('button text === "Neues Projekt"', false, 'button not found');
    }

    // -- 4. Open create dialog and submit --
    console.log('\n[4] Create US project');
    let detailUrl = null;
    if (createBtn) {
        await createBtn.click();
        await page.waitForTimeout(500);
        const projectName = `Smoke ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;
        await page.fill('input[maxlength="200"]', projectName);
        // Region defaults to US in the dialog — only assert if the radio/select needs a click.
        // Look for an explicit US selector if present:
        const usRadio = await page.$('input[type="radio"][value="US"]');
        if (usRadio) await usRadio.click();
        await page.click('button[type="submit"]');
        await page.waitForURL(/\/projektscoping\/\d+/, { timeout: 10000 }).catch(() => {});
        // Wait for the detail page to fully render — counter is the first non-loading element.
        await page.waitForSelector('text=/von \\d+ Items/', { timeout: 15000 }).catch(() => {});
        detailUrl = page.url();
        check('navigated to detail page', /\/projektscoping\/\d+/.test(detailUrl), `url: ${detailUrl}`);
        await page.screenshot({ path: 'screenshots/projektscoping-detail.png', fullPage: true });
    } else {
        check('navigated to detail page', false, 'create button missing — cannot create');
    }

    // -- 5. Catalog completeness: 149 US items --
    console.log(`\n[5] US catalog shows ${EXPECTED_US_ITEMS} items`);
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        const bodyText = await page.locator('body').innerText();
        const counterMatch = bodyText.match(/von\s+(\d+)\s+Items/i);
        if (counterMatch) {
            const total = Number(counterMatch[1]);
            check(`counter shows "von ${EXPECTED_US_ITEMS} Items"`, total === EXPECTED_US_ITEMS,
                `found: "von ${total} Items"`);
        } else {
            check(`counter shows "von ${EXPECTED_US_ITEMS} Items"`, false,
                'no "von N Items" pattern found on detail page');
        }
    } else {
        check(`counter shows "von ${EXPECTED_US_ITEMS} Items"`, false, 'no detail page to inspect');
    }

    // -- 5b. Budget panel renders + Excel-parity check --
    console.log('\n[5b] Budget panel renders + Excel-parity check');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        const dayRateInput = await page.$('input[placeholder*="Tagessatz"]');
        if (dayRateInput) {
            await dayRateInput.fill('800');
            await page.waitForTimeout(800);
            check('day rate input accepts 800', true);
        } else {
            check('day rate input present', false, 'placeholder input not found');
        }

        const firstGroup = await page.$('button:has-text("Order to Cash")');
        if (firstGroup) await firstGroup.click();
        await page.waitForTimeout(500);

        const firstCheckbox = await page.$('input[type="checkbox"]');
        if (firstCheckbox) {
            await firstCheckbox.click();
            await page.waitForTimeout(800);
            const bodyText = await page.locator('body').innerText();

            // Parse Subtotal and Total as ($ or €) + numeric value + optional "k" suffix.
            // The formatter renders >=1000 as "$1.6k", <1000 as "$847".
            function parseAmount(re) {
                const m = bodyText.match(re);
                if (!m) return null;
                const num = parseFloat(m[1].replace(',', '.'));
                return m[2] === 'k' ? num * 1000 : num;
            }
            const subtotal = parseAmount(/Subtotal[\s\S]{0,60}?[$€]([\d.,]+)(k?)/);
            const total = parseAmount(/(?:^|[\s\n])Total[\s\S]{0,40}?[$€]([\d.,]+)(k?)/);

            check('budget total appears after toggle', total !== null,
                total !== null ? `Total: ${total}` : 'no Total pattern matched');

            if (subtotal !== null && total !== null && subtotal > 0) {
                // Excel-parity: total = subtotal × (1 + admin_fee_pct) with default 0.05.
                // Allow ±2 % drift because of the "$1.6k" 1-decimal rounding.
                const ratio = total / subtotal;
                const ok = ratio >= 1.03 && ratio <= 1.07;
                check('total ≈ subtotal × 1.05 (admin fee math)', ok,
                    `subtotal=${subtotal} total=${total} ratio=${ratio.toFixed(3)}`);
            } else {
                check('total ≈ subtotal × 1.05 (admin fee math)', false,
                    `parse: subtotal=${subtotal} total=${total}`);
            }
        } else {
            check('first checkbox present', false, 'no checkbox found in accordion');
        }
    } else {
        check('budget panel renders', false, 'no detail page to inspect');
    }

    // -- 7. Add catalog license + verify Year-1 right-panel --
    console.log('\n[7] Add license from catalog + verify Year-1 total');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        // Click "+ Aus Katalog"
        const fromCatalogBtn = await page.$('button:has-text("Aus Katalog")');
        if (fromCatalogBtn) {
            await fromCatalogBtn.click();
            await page.waitForTimeout(800);
            // Picker should be open — click first license row (data-license-pick attr)
            const firstLicense = await page.$('[data-license-pick]');
            if (firstLicense) {
                await firstLicense.click();
                await page.waitForTimeout(2000); // let API POST + load() + state settle

                const bodyText = await page.locator('body').innerText();
                const year1Match = bodyText.match(/Year-1\s*Lizenz[\s\S]{0,60}?[$€]([\d.,]+)(k?)/i);
                check('Year-1 Lizenz appears in right panel', year1Match !== null,
                    year1Match ? `matched: "${year1Match[0]}"` : 'no Year-1 pattern matched on detail page');

                if (year1Match) {
                    const num = parseFloat(year1Match[1].replace(',', '.'));
                    const total = year1Match[2] === 'k' ? num * 1000 : num;
                    check('Year-1 Lizenz > 0', total > 0, `parsed: ${total}`);
                }
            } else {
                check('catalog picker shows first license', false, 'picker opened but no [data-license-pick] element');
            }
        } else {
            check('"+ Aus Katalog" button present', false, 'button not found on detail page');
        }
    } else {
        check('license add prerequisites met', false, 'no detail page');
    }

    // -- 8. Technical tab — add modification + verify subtotal --
    console.log('\n[8] Technical tab — add modification');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl + '/technical', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2500);

        const addBtn = await page.$('button:has-text("+ Zeile")');
        if (addBtn) {
            await addBtn.click();
            await page.waitForTimeout(1500); // wait for row to appear after API + reload

            const daysInput = await page.$('input[data-mod-days]');
            if (daysInput) {
                await daysInput.fill('3');
                // Tab out / blur to commit; debounce + reload
                await daysInput.evaluate(el => el.blur());
                await page.waitForTimeout(2000);

                const bodyText = await page.locator('body').innerText();
                const totalMatch = bodyText.match(/Total\s*Technical[\s\S]{0,60}?[$€]([\d.,]+)(k?)/i);
                check('Technical Total appears after modification add', totalMatch !== null,
                    totalMatch ? totalMatch[0] : 'no Total Technical match');

                if (totalMatch) {
                    const num = parseFloat(totalMatch[1].replace(',', '.'));
                    const total = totalMatch[2] === 'k' ? num * 1000 : num;
                    check('Technical Total > 0', total > 0, `parsed: ${total}`);
                }
            } else {
                check('days input visible after add', false, 'no [data-mod-days] input found');
            }
        } else {
            check('"+ Zeile" button visible on Technical tab', false, 'button not found');
        }

        // Navigate back to scope tab for the archive step
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
    } else {
        check('technical-tab prerequisites met', false, 'no detail page');
    }

    // -- 9. Accelerator pricing — toggle item + verify Right-Panel block --
    console.log('\n[9] Accelerator pricing');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2500);

        // Open the "Enhanced Functionality (RSM Accelerators)" group.
        // The group name in the catalog is "Enhanced Functionality (RSM Accelerators)".
        const accGroupBtn = await page.$('button:has-text("RSM Accelerators")');
        if (accGroupBtn) {
            await accGroupBtn.click();
            await page.waitForTimeout(800);

            // Look for a stable accelerator-badge attribute (set in scope-item-row.tsx).
            // If no badge present (no monthly_price seeded yet) → SKIP. Otherwise verify badge count.
            const badgeCount = await page.locator('[data-accelerator-badge]').count();

            if (badgeCount > 0) {
                check('At least one Accelerator badge visible ($X/mo)', true,
                    `${badgeCount} badge(s) found`);
            } else {
                console.log('  SKIP  no monthly_price seeded yet — Accelerator UI dormant');
            }
        } else {
            check('"RSM Accelerators" group visible in accordion', false, 'group not found');
        }
    } else {
        check('accelerator-tab prerequisites met', false, 'no detail page');
    }

    // -- 10. Migration tab — read-only plan derived from scope --
    console.log('\n[10] Migration tab');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl + '/migration', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(2500);
        const bodyText = await page.locator('body').innerText();
        check('Migration title visible', /Migration\s*Plan/i.test(bodyText), 'header check');
        // RVM Package = always_in → should appear as in-scope
        check('RVM Package shows In Scope', /RVM\s*Package[\s\S]{0,80}?(✓|In Scope|Import)/i.test(bodyText),
            'always_in entry visible');
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
    } else {
        check('migration-tab prerequisites', false, 'no detail page');
    }

    // -- 11. Summary tab — One-Time + 5-Year-TCO --
    console.log('\n[11] Summary tab');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl + '/summary', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(3000);
        const bodyText = await page.locator('body').innerText();
        check('Executive Summary header visible', /Executive\s*Summary/i.test(bodyText), 'header check');
        check('5-Year TCO header visible', /5-Year/i.test(bodyText), 'tco section check');
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
    } else {
        check('summary-tab prerequisites', false, 'no detail page');
    }

    // -- 12. Timeline tab — Gantt with phases × months --
    console.log('\n[12] Timeline tab');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl + '/timeline', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(3000);
        const bodyText = await page.locator('body').innerText();
        check('Timeline header visible', /Projekt-Timeline/i.test(bodyText), 'header check');
        check('Implementation phase row visible', /Implementation/i.test(bodyText), 'phase row check');
        check('Month column header visible', /\bM1\b/.test(bodyText), 'M1 visible');
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
    } else {
        check('timeline-tab prerequisites', false, 'no detail page');
    }

    // -- 13. Export tab — PPTX download endpoint --
    console.log('\n[13] Export tab');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        await page.goto(detailUrl + '/export', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(3000);
        const bodyText = await page.locator('body').innerText();
        check('Export header visible', /Export\s*als\s*PowerPoint|Export\s*as\s*PowerPoint/i.test(bodyText), 'header check');
        const btn = await page.$('button[data-export-pptx]');
        check('PPTX download button visible', btn !== null, 'button check');
        await page.goto(detailUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
    } else {
        check('export-tab prerequisites', false, 'no detail page');
    }

    // -- 6. Cleanup: archive the smoke project --
    console.log('\n[6] Archive smoke project (cleanup)');
    if (detailUrl && /\/projektscoping\/\d+/.test(detailUrl)) {
        const archiveBtn = await page.$('button:has-text("Projekt archivieren")');
        if (archiveBtn) {
            // The archive confirm uses window.confirm — accept it.
            page.once('dialog', d => d.accept());
            await archiveBtn.click();
            // After archive, the page stays on the detail view but the action button
            // flips to "Projekt wiederherstellen" (unarchive). That's the success signal.
            await page.waitForSelector('button:has-text("Projekt wiederherstellen")', { timeout: 10000 }).catch(() => {});
            const unarchiveBtn = await page.$('button:has-text("Projekt wiederherstellen")');
            check('archived (unarchive button visible)', unarchiveBtn !== null,
                `url: ${page.url()}`);
        } else {
            console.log('  SKIP  archive button not found — leaving project in list');
        }
    } else {
        console.log('  SKIP  no detail page to archive from');
    }
} catch (err) {
    console.log(`\n  FAIL  uncaught error: ${err.message}`);
    failures.push(`uncaught: ${err.message}`);
} finally {
    await browser.close();
}

console.log('\n' + '='.repeat(50));
if (failures.length === 0) {
    console.log(`PASS  all assertions green (${baseUrl})`);
    process.exit(0);
} else {
    console.log(`FAIL  ${failures.length} assertion(s):`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
}
