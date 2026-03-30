import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getTimeEntriesForMonth, getTimeEntriesForWeek } from "@/shared/lib/db/workspace-client";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const period = req.nextUrl.searchParams.get("period") || "week";
    const offset = parseInt(req.nextUrl.searchParams.get("offset") || "0");

    let entries;
    if (period === "month") {
        entries = await getTimeEntriesForMonth(session.user.email, offset);
    } else {
        entries = await getTimeEntriesForWeek(session.user.email, offset);
    }

    // Dynamic import to keep bundle small
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Zeiteinträge");

    // Headers matching the original Todo app's Excel format  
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

    // Style header row
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { horizontal: "center" };

    // Data rows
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

    // Summary row
    const totalMinutes = entries.reduce((sum, e) => sum + (e.duration_minutes || 0), 0);
    sheet.addRow({});
    sheet.addRow({
        date: "Gesamt:",
        duration: totalMinutes,
        description: `${(totalMinutes / 60).toFixed(1)} Stunden`,
    });

    // Generate buffer
    const buffer = await workbook.xlsx.writeBuffer();
    const uint8 = new Uint8Array(buffer as ArrayBuffer);

    const fileName = `Zeiteintraege_${period === "month" ? "Monat" : "Woche"}_${new Date().toISOString().split("T")[0]}.xlsx`;

    return new NextResponse(uint8, {
        headers: {
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="${fileName}"`,
        },
    });
}
