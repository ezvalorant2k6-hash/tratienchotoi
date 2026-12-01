import { NextRequest, NextResponse } from "next/server";
import {
  addCapitalMembers,
  appendFundAuditLog,
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
  verifyAdminToken,
} from "@/lib/storage";
import { parseMemberContactsList } from "@/lib/vietnamese";
import type { MemberContactInput } from "@/types/fund";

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
        { error: "Không có quyền thêm người mới." },
        { status: 403 }
      );
    }

    if (fund.mode !== "capital") {
      return NextResponse.json(
        { error: "Đợt thu này không thuộc chế độ thu hồi vốn." },
        { status: 400 }
      );
    }

    const body = (await req.json()) as {
      contacts?: MemberContactInput[];
      names?: string[];
      rawNames?: string;
    };

    const entries: MemberContactInput[] = Array.isArray(body.contacts)
      ? body.contacts.filter((c) => c && typeof c.name === "string" && c.name.trim())
      : Array.isArray(body.names)
        ? parseMemberContactsList(body.names.join("\n"))
        : parseMemberContactsList(String(body.rawNames ?? ""));

    if (entries.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng nhập ít nhất 1 tên hợp lệ." },
        { status: 400 }
      );
    }

    const { added, skipped, updatedEmails } = await addCapitalMembers(
      fund.id,
      entries
    );

    if (added.length > 0 || updatedEmails > 0) {
      await appendFundAuditLog({
        fund_id: fund.id,
        action: "add_member",
        target_name:
          added.length === 1
            ? added[0].name
            : added.length > 1
              ? `${added.length} người (${added
                  .slice(0, 3)
                  .map((m) => m.name)
                  .join(", ")}${added.length > 3 ? "..." : ""})`
              : null,
        detail:
          added.length > 0
            ? `Thêm ${added.length} người vào danh sách`
            : `Cập nhật Gmail cho ${updatedEmails} người`,
      });
    }

    const [members, submissions, debtLogs, auditLogs] = await Promise.all([
      listCapitalMembers(fund.id),
      listSubmissionsByFundId(fund.id),
      listCapitalDebtLogs(fund.id),
      listFundAuditLogs(fund.id),
    ]);

    return NextResponse.json({
      addedCount: added.length,
      addedIds: added.map((m) => m.id),
      updatedEmails,
      skipped,
      capitalMembers: computeCapitalMemberSummaries(members, submissions),
      debtLogs,
      auditLogs,
    });
  } catch (error) {
    console.error("[POST /api/funds/[slug]/members] error:", error);
    return NextResponse.json(
      { error: "Không thể thêm người mới lúc này." },
      { status: 500 }
    );
  }
}
