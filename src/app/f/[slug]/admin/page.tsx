import { after } from "next/server";
import Link from "next/link";
import {
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listFundAuditLogs,
  listSubmissionsByFundId,
  purgeExpiredProofsForFund,
  syncFundFromGoogleSheet,
  toPublicFund,
  toPublicSubmission,
  verifyAdminToken,
} from "@/lib/storage";
import { sortByVietnameseLastName } from "@/lib/vietnamese";
import { AdminFundClient } from "@/components/AdminFundClient";
import type { AdminSubmission } from "@/types/fund";

export const dynamic = "force-dynamic";

export default async function AdminFundPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { slug } = await params;
  const { token } = await searchParams;

  const fund = await getFundBySlug(slug);
  if (!fund) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#070D19] px-4 text-center">
        <div className="max-w-sm rounded-2xl border border-[#1E2D4A] bg-[#0F172A] p-6 space-y-3 shadow-lg">
          <h1 className="text-base font-semibold text-slate-100">
            Không tìm thấy đợt thu tiền
          </h1>
          <Link
            href="/"
            className="inline-flex items-center rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-4 py-2 text-xs font-medium text-white"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  if (!token || !verifyAdminToken(fund, token)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#070D19] px-4 text-center">
        <div className="max-w-sm rounded-2xl border border-[#1E2D4A] bg-[#0F172A] p-6 space-y-3 shadow-lg">
          <h1 className="text-base font-semibold text-slate-100">
            Link quản trị không hợp lệ
          </h1>
          <p className="text-xs text-slate-400">
            Vui lòng mở đúng đường link quản trị bí mật đã được cấp khi tạo đợt thu.
          </p>
          <Link
            href={`/f/${slug}`}
            className="inline-flex items-center rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-4 py-2 text-xs font-medium text-white"
          >
            Mở trang công khai
          </Link>
        </div>
      </div>
    );
  }

  await purgeExpiredProofsForFund(fund);

  if (fund.mode === "capital" && fund.sheet_url && fund.sheet_config) {
    const lastMs = fund.sheet_last_synced_at
      ? Date.parse(fund.sheet_last_synced_at)
      : 0;
    if (!lastMs || Date.now() - lastMs >= 6 * 3600 * 1000) {
      after(async () => {
        await syncFundFromGoogleSheet(fund.id).catch(() => undefined);
      });
    }
  }

  const [submissions, rawCapitalMembers, debtLogs, auditLogs] = await Promise.all([
    listSubmissionsByFundId(fund.id),
    fund.mode === "capital" ? listCapitalMembers(fund.id) : Promise.resolve([]),
    fund.mode === "capital" ? listCapitalDebtLogs(fund.id) : Promise.resolve([]),
    listFundAuditLogs(fund.id),
  ]);
  const sorted = sortByVietnameseLastName(submissions, (s) => s.payer_name);
  const adminSubmissions: AdminSubmission[] = sorted.map((sub) => ({
    ...toPublicSubmission(sub),
    proof_url: sub.proof_image_path
      ? `/api/funds/${slug}/proof/${sub.id}?token=${encodeURIComponent(
          token
        )}`
      : null,
    proof_expired: !sub.proof_image_path,
  }));

  const capitalMembers =
    fund.mode === "capital"
      ? computeCapitalMemberSummaries(rawCapitalMembers, submissions)
      : [];

  return (
    <AdminFundClient
      initialFund={toPublicFund(fund)}
      initialSubmissions={adminSubmissions}
      initialCapitalMembers={capitalMembers}
      initialDebtLogs={debtLogs}
      initialAuditLogs={auditLogs}
      adminToken={token}
    />
  );
}
