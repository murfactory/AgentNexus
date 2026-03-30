import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getTimeEntriesForMonth, getTimeEntriesForWeek } from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // @ts-ignore - accessToken is added in auth callbacks
    const accessToken = session.accessToken as string;
    if (!accessToken) {
        return NextResponse.json({ error: "No access token — please sign in with Microsoft" }, { status: 401 });
    }

    const { period, offset } = await req.json();

    // Fetch entries
    let entries;
    if (period === "month") {
        entries = await getTimeEntriesForMonth(session.user.email, offset || 0);
    } else {
        entries = await getTimeEntriesForWeek(session.user.email, offset || 0);
    }

    // Generate Excel via ExcelJS
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Zeiteinträge");

    sheet.columns = [
        { header: "Datum", key: "date", width: 15 },
        { header: "Startzeit", key: "start", width: 12 },
        { header: "Endzeit", key: "end", width: 12 },
        { header: "Dauer (Min.)", key: "duration", width: 14 },
        { header: "Projekt", key: "project", width: 25 },
        { header: "Arbeitspaket", key: "wp", width: 25 },
        { header: "Beschreibung", key: "description", width: 40 },
        { header: "ONS", key: "ons", width: 20 },
        { header: "Interne Notiz", key: "note", width: 30 },
        { header: "Hauptleistung", key: "hl", width: 14 },
        { header: "Abrechenbar", key: "billable", width: 14 },
    ];

    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { horizontal: "center" };

    for (const entry of entries) {
        const startDate = new Date(entry.start_time);
        const endDate = entry.end_time ? new Date(entry.end_time) : null;
        sheet.addRow({
            date: startDate.toLocaleDateString("de-DE"),
            start: startDate.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }),
            end: endDate ? endDate.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "",
            duration: entry.duration_minutes || 0,
            project: entry.project_name || "",
            wp: entry.work_package_name || "",
            description: entry.description || "",
            ons: entry.ons || "",
            note: entry.internal_note || "",
            hl: entry.hauptleistung ? "Ja" : "Nein",
            billable: entry.wp_is_billable ? "Ja" : "Nein",
        });
    }

    const totalMinutes = entries.reduce((sum, e) => sum + (e.duration_minutes || 0), 0);
    const totalHours = (totalMinutes / 60).toFixed(1);
    const billableMinutes = entries
        .filter(e => !e.p_is_internal && e.wp_is_billable && e.hauptleistung)
        .reduce((sum, e) => sum + (e.duration_minutes || 0), 0);
    const billableHours = (billableMinutes / 60).toFixed(1);
    const fakturaQuote = totalMinutes > 0 ? ((billableMinutes / totalMinutes) * 100).toFixed(1) : "0.0";

    sheet.addRow({});
    sheet.addRow({ date: "Gesamt:", duration: totalMinutes, description: `${totalHours} Stunden` });

    const buffer = await workbook.xlsx.writeBuffer();
    const base64 = Buffer.from(buffer as ArrayBuffer).toString("base64");

    const periodLabel = period === "month" ? "Monat" : "Woche";
    const fileName = `Zeiteintraege_${periodLabel}_${new Date().toISOString().split("T")[0]}.xlsx`;

    // Build HTML email body
    const htmlBody = `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background: linear-gradient(135deg, #1e293b, #0f172a); padding: 32px; border-radius: 16px; color: white;">
                <h1 style="margin: 0 0 8px; font-size: 24px; font-weight: 700;">📊 Zeiterfassungs-Report</h1>
                <p style="margin: 0; color: #94a3b8; font-size: 14px;">${periodLabel} · ${new Date().toLocaleDateString("de-DE")}</p>
            </div>
            <div style="padding: 24px 0;">
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="padding: 16px; background: #f0f9ff; border-radius: 12px; text-align: center; width: 25%;">
                            <div style="font-size: 24px; font-weight: 800; color: #1e40af;">${totalHours}h</div>
                            <div style="font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 1px;">Gesamt</div>
                        </td>
                        <td style="width: 8px;"></td>
                        <td style="padding: 16px; background: #f0fdf4; border-radius: 12px; text-align: center; width: 25%;">
                            <div style="font-size: 24px; font-weight: 800; color: #166534;">${billableHours}h</div>
                            <div style="font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 1px;">Fakturierbar</div>
                        </td>
                        <td style="width: 8px;"></td>
                        <td style="padding: 16px; background: #faf5ff; border-radius: 12px; text-align: center; width: 25%;">
                            <div style="font-size: 24px; font-weight: 800; color: #7c3aed;">${fakturaQuote}%</div>
                            <div style="font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 1px;">Quote</div>
                        </td>
                        <td style="width: 8px;"></td>
                        <td style="padding: 16px; background: #fffbeb; border-radius: 12px; text-align: center; width: 25%;">
                            <div style="font-size: 24px; font-weight: 800; color: #92400e;">${entries.length}</div>
                            <div style="font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 1px;">Einträge</div>
                        </td>
                    </tr>
                </table>
            </div>
            <p style="font-size: 12px; color: #94a3b8; text-align: center; margin-top: 16px;">
                Gesendet von RSM WorkHub · ${new Date().toLocaleString("de-DE")}
            </p>
        </div>
    `;

    // Send via MS Graph
    const graphPayload = {
        message: {
            subject: `Zeiterfassung ${periodLabel} — ${totalHours}h (${entries.length} Einträge)`,
            body: { contentType: "HTML", content: htmlBody },
            toRecipients: [{ emailAddress: { address: session.user.email } }],
            attachments: [{
                "@odata.type": "#microsoft.graph.fileAttachment",
                name: fileName,
                contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                contentBytes: base64,
            }],
        },
        saveToSentItems: true,
    };

    const graphRes = await fetch("https://graph.microsoft.com/v1.0/me/sendMail", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(graphPayload),
    });

    if (!graphRes.ok) {
        const errorText = await graphRes.text();
        console.error("[send-report] Graph API error:", graphRes.status, errorText);
        return NextResponse.json(
            { error: `Email konnte nicht gesendet werden (${graphRes.status})`, details: errorText },
            { status: graphRes.status }
        );
    }

    return NextResponse.json({
        ok: true,
        message: `Report an ${session.user.email} gesendet`,
        stats: { totalHours, billableHours, fakturaQuote, entries: entries.length },
    });
}
