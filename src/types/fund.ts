export type AiStatus = "pending" | "verified" | "needs_review" | "manual_verified";
export type FundMode = "fixed" | "capital";

export interface CapitalMember {
  id: string;
  fund_id: string;
  name: string;
  total_debt: number;
  created_at: string;
}

export interface CapitalDebtLog {
  id: string;
  fund_id: string;
  member_id: string;
  delta_amount: number;
  note: string | null;
  created_at: string;
}

export interface CapitalMemberSummary extends CapitalMember {
  paid_amount: number;
  remaining_debt: number;
}

export interface PublicCapitalMember {
  id: string;
  name: string;
  total_debt: number;
  paid_amount: number;
  remaining_debt: number;
}

export interface QrMetadata {
  recipientName: string | null;
  accountNumber: string | null;
  bankName: string | null;
  embeddedAmount: number | null;
}

export interface BillVerificationResult {
  isPaymentReceipt: boolean;
  extractedAmount: number | null;
  extractedRecipient: string | null;
  matchesRecipient: boolean;
  matchesAmount: boolean;
  status: "verified" | "needs_review";
  note: string;
}

export interface Fund {
  id: string;
  slug: string;
  admin_token: string;
  title: string;
  description: string | null;
  mode: FundMode;
  amount_per_person: number;
  target_people: number;
  qr_image_url: string;
  qr_recipient_name: string | null;
  qr_account_number: string | null;
  qr_bank_name: string | null;
  expected_members: string[];
  created_at: string;
}

export type PublicFund = Omit<Fund, "admin_token">;

export interface Submission {
  id: string;
  fund_id: string;
  member_id: string | null;
  payer_name: string;
  amount_paid: number;
  proof_image_path: string | null;
  ai_status: AiStatus;
  ai_note: string | null;
  ai_extracted_amount: number | null;
  ai_extracted_recipient: string | null;
  submitted_after_seconds: number;
  created_at: string;
}

export type PublicSubmission = Omit<Submission, "proof_image_path">;

export interface AdminSubmission extends PublicSubmission {
  proof_url: string | null;
  proof_expired?: boolean;
}

export interface LocalSavedFund {
  slug: string;
  adminToken: string;
  title: string;
  mode?: FundMode;
  amountPerPerson: number;
  targetPeople: number;
  createdAt: string;
}
