import Link from "next/link";
import {
  getFundBySlug,
  listSubmissionsByFundId,
  purgeExpiredProofsForFund,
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
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-4 text-center">
        <div className="max-w-sm rounded-xl border border-[#E5E7EB] bg-white p-6 space-y-3">
          <h1 className="text-base font-semibold text-[#111111]">
            Không tìm thấy đợt thu tiền
          </h1>
          <Link
            href="/"
            className="inline-flex items-center rounded-lg bg-[#111111] px-4 py-2 text-xs font-medium text-white"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  if (!token || !verifyAdminToken(fund, token)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-4 text-center">
        <div className="max-w-sm rounded-xl border border-[#E5E7EB] bg-white p-6 space-y-3">
          <h1 className="text-base font-semibold text-[#111111]">
            Link quản trị không hợp lệ
          </h1>
          <p className="text-xs text-[#6B7280]">
            Vui lòng mở đúng đường link quản trị bí mật đã được cấp khi tạo đợt thu.
          </p>
          <Link
            href={`/f/${slug}`}
            className="inline-flex items-center rounded-lg bg-[#111111] px-4 py-2 text-xs font-medium text-white"
          >
            Mở trang công khai
          </Link>
        </div>
      </div>
    );
  }

  await purgeExpiredProofsForFund(fund);

  const submissions = await listSubmissionsByFundId(fund.id);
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

  return (
    <AdminFundClient
      initialFund={toPublicFund(fund)}
      initialSubmissions={adminSubmissions}
      adminToken={token}
    />
  );
}
