import Link from "next/link";
import { notFound } from "next/navigation";
import {
  computeCapitalMemberSummaries,
  getFundBySlug,
  listCapitalMembers,
  listSubmissionsByFundId,
  toPublicCapitalMember,
  toPublicFund,
  toPublicSubmission,
} from "@/lib/storage";
import { sortByVietnameseLastName } from "@/lib/vietnamese";
import { PublicFundClient } from "@/components/PublicFundClient";

export const dynamic = "force-dynamic";

export default async function PublicFundPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const fund = await getFundBySlug(slug);

  if (!fund) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#070D19] px-4 text-center">
        <div className="max-w-sm rounded-2xl border border-[#1E2D4A] bg-[#0F172A] p-6 space-y-3 shadow-lg">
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

  const [submissions, rawCapitalMembers] = await Promise.all([
    listSubmissionsByFundId(fund.id),
    fund.mode === "capital" ? listCapitalMembers(fund.id) : Promise.resolve([]),
  ]);
  const publicSubmissions = sortByVietnameseLastName(
    submissions.map(toPublicSubmission),
    (s) => s.payer_name
  );
  const capitalMembers =
    fund.mode === "capital"
      ? computeCapitalMemberSummaries(rawCapitalMembers, submissions).map(
          toPublicCapitalMember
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
