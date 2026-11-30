export type AiStatus = "pending" | "verified" | "needs_review" | "manual_verified";
export type FundMode = "fixed" | "capital";

export type AuditLogAction =
  | "add_member"
  | "delete_member"
  | "restore_member"
  | "adjust_debt"
  | "undo_debt"
  | "approve_submission"
  | "edit_submission"
  | "delete_submission"
  | "restore_submission"
  | "undo_submission"
  | "update_slots";

export interface FundAuditLog {
  id: string;
  fund_id: string;
  action: AuditLogAction;
  target_name: string | null;
  amount: number | null;
  detail: string | null;
  created_at: string;
}

export interface CapitalMember {
  id: string;
  fund_id: string;
  name: string;
  total_debt: number;
  deleted_at?: string | null;
  created_at: string;
}

export interface CapitalDebtLog {
  id: string;
  fund_id: string;
  member_id: string;
  delta_amount: number;
  note: string | null;
  deleted_at?: string | null;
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
  quick_amount_slots: number[];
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
  deleted_at?: string | null;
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
