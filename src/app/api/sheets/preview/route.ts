import { NextRequest, NextResponse } from "next/server";
import {
  detectSheetConfig,
  extractRowsWithConfig,
  fetchAndParseGoogleSheet,
} from "@/lib/google-sheet";
import type { SheetColumnConfig } from "@/types/fund";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      sheetUrl?: string;
      customConfig?: SheetColumnConfig;
    };

    const sheetUrl = String(body.sheetUrl ?? "").trim();
    if (!sheetUrl) {
      return NextResponse.json(
        { error: "Vui lòng dán đường link Google Sheet." },
        { status: 400 }
      );
    }

    const { rows } = await fetchAndParseGoogleSheet(sheetUrl);
    const detected = detectSheetConfig(rows);
    const activeConfig = body.customConfig ?? detected.config;
    const headers = rows[activeConfig.headerRow] ?? detected.headers;
    const extracted = extractRowsWithConfig(rows, activeConfig);

    return NextResponse.json({
      headers,
      detectedConfig: activeConfig,
      previewItems: extracted.slice(0, 6),
      totalValidRows: extracted.length,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Không thể đọc Google Sheet này.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
