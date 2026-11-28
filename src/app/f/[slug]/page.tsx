import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getFundBySlug,
  listSubmissionsByFundId,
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
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-4 text-center">
        <div className="max-w-sm rounded-xl border border-[#E5E7EB] bg-white p-6 space-y-3">
          <h1 className="text-base font-semibold text-[#111111]">
            Không tìm thấy đợt thu tiền
          </h1>
          <p className="text-xs text-[#6B7280]">
            Đường link có thể bị sai hoặc đợt thu không tồn tại.
          </p>
          <Link
            href="/"
            className="inline-flex items-center rounded-lg bg-[#111111] px-4 py-2 text-xs font-medium text-white hover:bg-[#262626]"
          >
            Về trang chủ tratienchotoi.vn
          </Link>
        </div>
      </div>
    );
  }

  const submissions = await listSubmissionsByFundId(fund.id);
  const publicSubmissions = sortByVietnameseLastName(
    submissions.map(toPublicSubmission),
    (s) => s.payer_name
  );

  return (
    <PublicFundClient
      initialFund={toPublicFund(fund)}
      initialSubmissions={publicSubmissions}
    />
  );
}

void notFound;
