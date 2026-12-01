import { NextRequest, NextResponse } from "next/server";
import {
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
  syncFundFromGoogleSheet,
  toPublicFund,
  updateFundSettings,
  verifyAdminToken,
} from "@/lib/storage";
import type { SheetColumnConfig } from "@/types/fund";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const token =
      req.nextUrl.searchParams.get("token") ??
      req.headers.get("x-admin-token");

    const fund = await getFundBySlug(slug);
    if (!fund) {
      return NextResponse.json(
        { error: "Không tìm thấy đợt thu này." },
        { status: 404 }
      );
    }

    if (!verifyAdminToken(fund, token)) {
      return NextResponse.json(
        { error: "Không có quyền đồng bộ Google Sheet." },
        { status: 403 }
      );
    }

    if (fund.mode !== "capital") {
      return NextResponse.json(
        { error: "Tính năng này chỉ áp dụng cho chế độ Thu hồi vốn." },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      sheetUrl?: string;
      sheetConfig?: SheetColumnConfig;
    };

    const isConfigChange = Boolean(body.sheetUrl && body.sheetConfig);
    if (body.sheetUrl && body.sheetConfig) {
      await updateFundSettings(fund.id, {
        sheet_url: body.sheetUrl.trim(),
        sheet_config: body.sheetConfig,
      });
    }

    const syncResult = await syncFundFromGoogleSheet(fund.id, { isConfigChange });
    const [updatedFund, members, submissions, debtLogs, auditLogs] =
      await Promise.all([
        getFundBySlug(slug),
        listCapitalMembers(fund.id),
        listSubmissionsByFundId(fund.id),
        listCapitalDebtLogs(fund.id),
        listFundAuditLogs(fund.id),
      ]);

    return NextResponse.json({
      syncResult,
      fund: toPublicFund(updatedFund ?? fund),
      capitalMembers: computeCapitalMemberSummaries(members, submissions),
      debtLogs,
      auditLogs,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Không thể đồng bộ Google Sheet lúc này.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
