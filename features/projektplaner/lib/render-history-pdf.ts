import puppeteer from "puppeteer";
import type { Project, ProjectStatusSnapshot } from "../types";
import { isoWeek } from "./weeks";

const TEMPLATE_VERSION = "v1.0";

function escapeHtml(s: string | null | undefined): string {
  if (!s) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function dot(status: string): string {
  const color =
    status === "green"
      ? "#22c55e"
      : status === "yellow"
        ? "#eab308"
        : status === "red"
          ? "#ef4444"
          : "#9ca3af";
  return `<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${color};vertical-align:middle"></span>`;
}

function bullets(arr: string[]): string {
  if (!arr || arr.length === 0)
    return `<div style="color:#888;font-style:italic">Keine Eintr&auml;ge</div>`;
  return `<ul>${arr.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`;
}

function snapshotPage(s: ProjectStatusSnapshot): string {
  const kw = `KW ${String(isoWeek(s.report_date)).padStart(2, "0")} (${s.report_date.slice(0, 4)})`;
  const created =
    new Date(s.created_at).toISOString().replace("T", " ").slice(0, 16) +
    " UTC";
  return `
    <section class="snapshot-page">
      <header class="snap-header">
        <h2>${kw} &middot; ${s.report_date}</h2>
        <div class="snap-meta">
          Erfasst: ${created} &middot; durch ${escapeHtml(s.created_by_display_name ?? "user " + s.created_by)} &middot; Snapshot #${s.id}
        </div>
      </header>
      <table class="ampeln">
        <tr><td>${dot(s.overall_status)} <strong>Overall</strong></td><td>${escapeHtml(s.overall_note)}</td></tr>
        <tr><td>${dot(s.schedule_status)} <strong>Schedule</strong></td><td>${escapeHtml(s.schedule_note)}</td></tr>
        <tr><td>${dot(s.budget_status)} <strong>Budget</strong></td><td>${escapeHtml(s.budget_note)}</td></tr>
        <tr><td>${dot(s.scope_status)} <strong>Scope</strong></td><td>${escapeHtml(s.scope_note)}</td></tr>
        <tr><td>${dot(s.resources_status)} <strong>Resources</strong></td><td>${escapeHtml(s.resources_note)}</td></tr>
      </table>
      <div class="bullets-grid">
        <div><h3>Completed this week</h3>${bullets(s.completed_bullets)}</div>
        <div><h3>Upcoming next week</h3>${bullets(s.upcoming_bullets)}</div>
      </div>
    </section>
  `;
}

export async function renderHistoryPdf(
  project: Project,
  customerName: string | null,
  snapshots: ProjectStatusSnapshot[],
  generatedBy: string,
): Promise<Buffer> {
  const generatedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
  const totalSnaps = snapshots.length;
  const dateRange =
    totalSnaps === 0
      ? "&mdash;"
      : `${snapshots[snapshots.length - 1].report_date} bis ${snapshots[0].report_date}`;

  const cover = `
    <section class="cover">
      <h1>${escapeHtml(project.name)}</h1>
      <h2>Status-Historie &middot; vollst&auml;ndig</h2>
      <table class="cover-meta">
        <tr><td>Kunde</td><td>${escapeHtml(customerName ?? "Internal")}</td></tr>
        <tr><td>Anzahl Snapshots</td><td>${totalSnaps}</td></tr>
        <tr><td>KW-Range</td><td>${dateRange}</td></tr>
        <tr><td>Erzeugt am</td><td>${generatedAt} UTC durch ${escapeHtml(generatedBy)}</td></tr>
        <tr><td>Template</td><td>${TEMPLATE_VERSION}</td></tr>
      </table>
      <p class="audit-note">Dieses Dokument wurde unver&auml;ndert aus den unver&auml;nderlichen Status-Snapshots erzeugt.
      Jeder Snapshot ist mit Autor und Zeitstempel signiert. Edits an Snapshots sind im System nicht m&ouml;glich.</p>
    </section>
  `;

  const pages = snapshots.map(snapshotPage).join("\n");

  const html = `
    <!doctype html>
    <html lang="de">
      <head>
        <meta charset="utf-8" />
        <title>Status-Historie ${escapeHtml(project.name)}</title>
        <style>
          @page { size: A4; margin: 18mm; }
          body { font-family: -apple-system, system-ui, "Segoe UI", Helvetica, Arial, sans-serif; color: #111; font-size: 11pt; line-height: 1.4; }
          h1 { font-size: 22pt; margin-bottom: 4pt; }
          h2 { font-size: 14pt; margin-top: 0; color: #444; }
          h3 { font-size: 11pt; margin: 8pt 0 4pt; }
          .cover { page-break-after: always; }
          .cover-meta td { padding: 3pt 8pt 3pt 0; vertical-align: top; }
          .cover-meta tr td:first-child { color: #666; width: 35mm; }
          .audit-note { margin-top: 12pt; font-style: italic; color: #555; }
          .snapshot-page { page-break-after: always; }
          .snap-header h2 { font-size: 16pt; margin-bottom: 2pt; }
          .snap-meta { color: #666; font-size: 9pt; margin-bottom: 8pt; }
          .ampeln { width: 100%; border-collapse: collapse; margin: 8pt 0; }
          .ampeln td { padding: 4pt 8pt; border-bottom: 1px solid #eee; vertical-align: top; }
          .ampeln td:first-child { width: 35mm; }
          .bullets-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12pt; margin-top: 8pt; }
          ul { margin: 4pt 0 4pt 16pt; padding: 0; }
          li { margin-bottom: 2pt; }
          footer.page-footer { position: fixed; bottom: 6mm; left: 0; right: 0; font-size: 8pt; color: #888; text-align: center; }
        </style>
      </head>
      <body>
        ${cover}
        ${pages}
      </body>
    </html>
  `;

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle0" });
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: `<div></div>`,
      footerTemplate: `<div style="font-size:7pt;color:#888;width:100%;text-align:center;margin:0 18mm">
        Status-Historie &middot; ${escapeHtml(project.name)} &middot; Template ${TEMPLATE_VERSION} &middot; Seite <span class="pageNumber"></span>/<span class="totalPages"></span>
      </div>`,
      margin: { top: "20mm", bottom: "18mm", left: "18mm", right: "18mm" },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
