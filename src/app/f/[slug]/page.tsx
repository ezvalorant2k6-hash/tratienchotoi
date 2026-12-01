import { after } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalDebtLogs,
  listCapitalMembers,
  listSubmissionsByFundId,
  syncFundFromGoogleSheet,
  toPublicCapitalMember,
  toPublicFund,
  toPublicSubmission,
} from "@/lib/storage";
import { sortByVietnameseLastName } from "@/lib/vietnamese";
import { PublicFundClient } from "@/components/PublicFundClient";

export const dynamic = "force-dynamic";

const SIX_HOURS_MS = 6 * 3600 * 1000;

export default async function PublicFundPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const fund = await getFundBySlug(slug);

  if (!fund) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#060B16] px-4 text-center">
        <div className="max-w-sm rounded-2xl border border-slate-700/60 bg-[#0F172A] p-6 space-y-3 shadow-lg">
          <h1 className="text-base font-semibold text-slate-100">
            Không tìm thấy đợt thu tiền
          </h1>
          <p className="text-xs text-slate-400">
            Đường link có thể bị sai hoặc đợt thu không tồn tại.
          </p>
          <Link
            href="/"
            className="inline-flex items-center rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-4 py-2 text-xs font-medium text-white hover:from-blue-500 hover:to-sky-400"
          >
            Về trang chủ tratienchotoi.vn
          </Link>
        </div>
      </div>
    );
  }

  if (fund.mode === "capital" && fund.sheet_url && fund.sheet_config) {
    const lastMs = fund.sheet_last_synced_at
      ? Date.parse(fund.sheet_last_synced_at)
      : 0;
    if (!lastMs || Date.now() - lastMs >= SIX_HOURS_MS) {
      after(async () => {
        await syncFundFromGoogleSheet(fund.id).catch(() => undefined);
      });
    }
  }

  const [submissions, rawCapitalMembers, debtLogs] = await Promise.all([
    listSubmissionsByFundId(fund.id),
    fund.mode === "capital" ? listCapitalMembers(fund.id) : Promise.resolve([]),
    fund.mode === "capital" ? listCapitalDebtLogs(fund.id) : Promise.resolve([]),
  ]);
  const publicSubmissions = sortByVietnameseLastName(
    submissions.map(toPublicSubmission),
    (s) => s.payer_name
  );
  const capitalMembers =
    fund.mode === "capital"
      ? computeCapitalMemberSummaries(rawCapitalMembers, submissions).map(
          (summary) =>
            toPublicCapitalMember(
              summary,
              debtLogs.filter((l) => l.member_id === summary.id)
            )
        )
      : [];

  return (
    <PublicFundClient
      initialFund={toPublicFund(fund)}
      initialSubmissions={publicSubmissions}
      initialCapitalMembers={capitalMembers}
    />
  );
}

void notFound;
