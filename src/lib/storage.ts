import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isProofExpired, PROOF_RETENTION_MS } from "@/lib/retention";
import { getActorEmailFromContext } from "@/lib/auth";
import {
  extractRowsWithConfig,
  fetchAndParseGoogleSheet,
} from "@/lib/google-sheet";
import {
  compareDebtBatchesAsc,
  formatBatchDateVN,
  formatVND,
  normalizeName,
  sortByVietnameseLastName,
} from "@/lib/vietnamese";
import type {
  AiStatus,
  AuditLogAction,
  CapitalDebtLog,
  CapitalMember,
  CapitalMemberSummary,
  Fund,
  FundAuditLog,
  FundAdmin,
  FundAdminRole,
  FundMode,
  MemberContactInput,
  PublicCapitalDebtBatch,
  PublicCapitalMember,
  PublicFund,
  PublicSubmission,
  SheetColumnConfig,
  Submission,
} from "@/types/fund";

const LOCAL_DATA_DIR = path.join(process.cwd(), ".local-data");
const LOCAL_DB_PATH = path.join(LOCAL_DATA_DIR, "db.json");
const LOCAL_QR_DIR = path.join(LOCAL_DATA_DIR, "uploads", "qr");
const LOCAL_PROOF_DIR = path.join(LOCAL_DATA_DIR, "uploads", "proofs");

const QR_BUCKET = "qr-codes";
const PROOF_BUCKET = "payment-proofs";

interface LocalDbSchema {
  funds: Fund[];
  submissions: Submission[];
  capitalMembers: CapitalMember[];
  capitalDebtLogs: CapitalDebtLog[];
  fundAuditLogs: FundAuditLog[];
}

let writeQueue: Promise<unknown> = Promise.resolve();

function withLocalLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function ensureLocalDirs(): Promise<void> {
  await fs.mkdir(LOCAL_QR_DIR, { recursive: true });
  await fs.mkdir(LOCAL_PROOF_DIR, { recursive: true });
}

async function readLocalDb(): Promise<LocalDbSchema> {
  await ensureLocalDirs();
  try {
    const raw = await fs.readFile(LOCAL_DB_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<LocalDbSchema>;
    return {
      funds: Array.isArray(parsed.funds)
        ? parsed.funds.map((f) => ({
            ...f,
            mode: f.mode ?? "fixed",
            quick_amount_slots: Array.isArray(f.quick_amount_slots)
              ? f.quick_amount_slots
              : [],
            sheet_url: f.sheet_url ?? null,
            sheet_config: f.sheet_config ?? null,
            sheet_last_synced_at: f.sheet_last_synced_at ?? null,
          }))
        : [],
      submissions: Array.isArray(parsed.submissions)
        ? parsed.submissions.map((s) => ({
            ...s,
            member_id: s.member_id ?? null,
            payer_note: s.payer_note ?? null,
            debt_log_ids: Array.isArray(s.debt_log_ids) ? s.debt_log_ids : [],
            deleted_at: s.deleted_at ?? null,
          }))
        : [],
      capitalMembers: Array.isArray(parsed.capitalMembers)
        ? parsed.capitalMembers.map((m) => ({
            ...m,
            email: m.email ?? null,
            deleted_at: m.deleted_at ?? null,
          }))
        : [],
      capitalDebtLogs: Array.isArray(parsed.capitalDebtLogs)
        ? parsed.capitalDebtLogs.map((l) => ({
            ...l,
            batch_date: l.batch_date ?? null,
            sheet_row_key: l.sheet_row_key ?? null,
            paid_submission_id: l.paid_submission_id ?? null,
            deleted_at: l.deleted_at ?? null,
          }))
        : [],
      fundAuditLogs: Array.isArray(parsed.fundAuditLogs)
        ? parsed.fundAuditLogs
        : [],
    };
  } catch {
    return {
      funds: [],
      submissions: [],
      capitalMembers: [],
      capitalDebtLogs: [],
      fundAuditLogs: [],
    };
  }
}

async function writeLocalDb(db: LocalDbSchema): Promise<void> {
  await ensureLocalDirs();
  const tempPath = `${LOCAL_DB_PATH}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(db, null, 2), "utf-8");
  await fs.rename(tempPath, LOCAL_DB_PATH);
}

function extFromMime(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/jpeg":
    case "image/jpg":
    default:
      return "jpg";
  }
}

function mimeFromFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "image/jpeg";
}

export function generateSlug(): string {
  return crypto.randomBytes(6).toString("base64url").slice(0, 8);
}

export function generateAdminToken(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function verifyAdminToken(fund: Fund, token: string | null): boolean {
  if (!token) return false;
  const expected = Buffer.from(fund.admin_token, "utf-8");
  const actual = Buffer.from(token.trim(), "utf-8");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function toPublicFund(fund: Fund): PublicFund {
  const { admin_token: _ignored, ...rest } = fund;
  void _ignored;
  return {
    ...rest,
    mode: rest.mode ?? "fixed",
    quick_amount_slots: Array.isArray(rest.quick_amount_slots)
      ? rest.quick_amount_slots
      : [],
    sheet_url: rest.sheet_url ?? null,
    sheet_config: rest.sheet_config ?? null,
    sheet_last_synced_at: rest.sheet_last_synced_at ?? null,
  };
}

export function toPublicSubmission(sub: Submission): PublicSubmission {
  const { proof_image_path: _ignored, ...rest } = sub;
  void _ignored;
  return {
    ...rest,
    member_id: rest.member_id ?? null,
    payer_note: rest.payer_note ?? null,
    debt_log_ids: Array.isArray(rest.debt_log_ids) ? rest.debt_log_ids : [],
  };
}

export interface CreateFundInput {
  title: string;
  description: string | null;
  mode: FundMode;
  amount_per_person: number;
  target_people: number;
  expected_members: string[];
  memberContacts?: MemberContactInput[];
  sheet_url?: string | null;
  sheet_config?: SheetColumnConfig | null;
  qrBuffer: Buffer;
  qrMimeType: string;
  qr_recipient_name: string | null;
  qr_account_number: string | null;
  qr_bank_name: string | null;
}

export async function createFund(input: CreateFundInput): Promise<Fund> {
  const id = crypto.randomUUID();
  const slug = generateSlug();
  const admin_token = generateAdminToken();
  const created_at = new Date().toISOString();
  const ext = extFromMime(input.qrMimeType);
  const qrFilename = `${slug}-${Date.now()}.${ext}`;

  let qr_image_url: string;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { error: uploadErr } = await supabase.storage
      .from(QR_BUCKET)
      .upload(qrFilename, input.qrBuffer, {
        contentType: input.qrMimeType,
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`Không thể tải ảnh QR lên Supabase: ${uploadErr.message}`);
    }

    const { data: pubUrl } = supabase.storage
      .from(QR_BUCKET)
      .getPublicUrl(qrFilename);
    qr_image_url = pubUrl.publicUrl;

    const record: Fund = {
      id,
      slug,
      admin_token,
      title: input.title,
      description: input.description,
      mode: input.mode,
      amount_per_person: input.amount_per_person,
      target_people: input.target_people,
      qr_image_url,
      qr_recipient_name: input.qr_recipient_name,
      qr_account_number: input.qr_account_number,
      qr_bank_name: input.qr_bank_name,
      expected_members: input.expected_members,
      quick_amount_slots: [],
      sheet_url: input.sheet_url ?? null,
      sheet_config: input.sheet_config ?? null,
      sheet_last_synced_at: null,
      created_at,
    };

    const { data, error } = await supabase
      .from("funds")
      .insert(record)
      .select()
      .single();

    if (error || !data) {
      throw new Error(`Không thể lưu đợt thu vào Supabase: ${error?.message}`);
    }

    const contactList: MemberContactInput[] =
      input.memberContacts && input.memberContacts.length > 0
        ? input.memberContacts
        : input.expected_members.map((name) => ({ name, email: null }));

    if (input.mode === "capital" && contactList.length > 0) {
      const seen = new Set<string>();
      const memberRows: CapitalMember[] = [];
      for (const item of contactList) {
        const clean = item.name.trim();
        const key = normalizeName(clean);
        if (!clean || !key || seen.has(key)) continue;
        seen.add(key);
        memberRows.push({
          id: crypto.randomUUID(),
          fund_id: id,
          name: clean,
          email: item.email ?? null,
          total_debt: 0,
          deleted_at: null,
          created_at,
        });
      }
      if (memberRows.length > 0) {
        const { error: memberErr } = await supabase
          .from("capital_members")
          .insert(memberRows);
        if (memberErr) {
          throw new Error(
            `Không thể lưu danh sách ban đầu: ${memberErr.message}`
          );
        }
      }
    }

    return {
      ...(data as Fund),
      mode: (data as Fund).mode ?? "fixed",
      quick_amount_slots: Array.isArray((data as Fund).quick_amount_slots)
        ? (data as Fund).quick_amount_slots
        : [],
      sheet_url: (data as Fund).sheet_url ?? null,
      sheet_config: (data as Fund).sheet_config ?? null,
      sheet_last_synced_at: (data as Fund).sheet_last_synced_at ?? null,
    };
  }

  // Local fallback mode
  await ensureLocalDirs();
  await fs.writeFile(path.join(LOCAL_QR_DIR, qrFilename), input.qrBuffer);
  qr_image_url = `/api/uploads/qr/${qrFilename}`;

  const record: Fund = {
    id,
    slug,
    admin_token,
    title: input.title,
    description: input.description,
    mode: input.mode,
    amount_per_person: input.amount_per_person,
    target_people: input.target_people,
    qr_image_url,
    qr_recipient_name: input.qr_recipient_name,
    qr_account_number: input.qr_account_number,
    qr_bank_name: input.qr_bank_name,
    expected_members: input.expected_members,
    quick_amount_slots: [],
    sheet_url: input.sheet_url ?? null,
    sheet_config: input.sheet_config ?? null,
    sheet_last_synced_at: null,
    created_at,
  };

  return withLocalLock(async () => {
    const db = await readLocalDb();
    db.funds.push(record);
    const contactList: MemberContactInput[] =
      input.memberContacts && input.memberContacts.length > 0
        ? input.memberContacts
        : input.expected_members.map((name) => ({ name, email: null }));

    if (input.mode === "capital" && contactList.length > 0) {
      const seen = new Set<string>();
      for (const item of contactList) {
        const clean = item.name.trim();
        const key = normalizeName(clean);
        if (!clean || !key || seen.has(key)) continue;
        seen.add(key);
        db.capitalMembers.push({
          id: crypto.randomUUID(),
          fund_id: id,
          name: clean,
          email: item.email ?? null,
          total_debt: 0,
          deleted_at: null,
          created_at,
        });
      }
    }
    await writeLocalDb(db);
    return record;
  });
}

export async function updateFundQrMetadata(
  fundId: string,
  patch: {
    qr_recipient_name: string | null;
    qr_account_number: string | null;
    qr_bank_name: string | null;
  }
): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("funds")
      .update(patch)
      .eq("id", fundId);
    if (error) {
      console.error("[storage.updateFundQrMetadata] error:", error);
    }
    return;
  }

  await withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.funds.findIndex((f) => f.id === fundId);
    if (idx === -1) return;
    db.funds[idx] = {
      ...db.funds[idx],
      ...patch,
    };
    await writeLocalDb(db);
  });
}

export async function getFundBySlug(slug: string): Promise<Fund | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("funds")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (error || !data) return null;
    const f = data as Fund;
    return {
      ...f,
      mode: f.mode ?? "fixed",
      quick_amount_slots: Array.isArray(f.quick_amount_slots)
        ? f.quick_amount_slots
        : [],
      sheet_url: f.sheet_url ?? null,
      sheet_config: f.sheet_config ?? null,
      sheet_last_synced_at: f.sheet_last_synced_at ?? null,
    };
  }

  const db = await readLocalDb();
  const found = db.funds.find((f) => f.slug === slug);
  return found
    ? {
        ...found,
        mode: found.mode ?? "fixed",
        quick_amount_slots: Array.isArray(found.quick_amount_slots)
          ? found.quick_amount_slots
          : [],
        sheet_url: found.sheet_url ?? null,
        sheet_config: found.sheet_config ?? null,
        sheet_last_synced_at: found.sheet_last_synced_at ?? null,
      }
    : null;
}

export async function getFundById(fundId: string): Promise<Fund | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("funds")
      .select("*")
      .eq("id", fundId)
      .maybeSingle();
    if (error || !data) return null;
    const f = data as Fund;
    return {
      ...f,
      mode: f.mode ?? "fixed",
      quick_amount_slots: Array.isArray(f.quick_amount_slots)
        ? f.quick_amount_slots
        : [],
      sheet_url: f.sheet_url ?? null,
      sheet_config: f.sheet_config ?? null,
      sheet_last_synced_at: f.sheet_last_synced_at ?? null,
    };
  }

  const db = await readLocalDb();
  const found = db.funds.find((f) => f.id === fundId);
  return found
    ? {
        ...found,
        mode: found.mode ?? "fixed",
        quick_amount_slots: Array.isArray(found.quick_amount_slots)
          ? found.quick_amount_slots
          : [],
        sheet_url: found.sheet_url ?? null,
        sheet_config: found.sheet_config ?? null,
        sheet_last_synced_at: found.sheet_last_synced_at ?? null,
      }
    : null;
}

export async function listSubmissionsByFundId(
  fundId: string
): Promise<Submission[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("submissions")
      .select("*")
      .eq("fund_id", fundId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });
    if (error || !data) return [];
    return (data as Submission[]).map((s) => ({
      ...s,
      member_id: s.member_id ?? null,
      deleted_at: s.deleted_at ?? null,
    }));
  }

  const db = await readLocalDb();
  return db.submissions
    .filter((s) => s.fund_id === fundId && !s.deleted_at)
    .map((s) => ({
      ...s,
      member_id: s.member_id ?? null,
      deleted_at: s.deleted_at ?? null,
    }));
}

export async function getSubmissionById(
  fundId: string,
  submissionId: string,
  options?: { includeDeleted?: boolean }
): Promise<Submission | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from("submissions")
      .select("*")
      .eq("fund_id", fundId)
      .eq("id", submissionId);
    if (!options?.includeDeleted) {
      query = query.is("deleted_at", null);
    }
    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;
    return {
      ...(data as Submission),
      member_id: (data as Submission).member_id ?? null,
      deleted_at: (data as Submission).deleted_at ?? null,
    };
  }

  const db = await readLocalDb();
  const found = db.submissions.find(
    (s) =>
      s.fund_id === fundId &&
      s.id === submissionId &&
      (options?.includeDeleted ? true : !s.deleted_at)
  );
  return found
    ? {
        ...found,
        member_id: found.member_id ?? null,
        deleted_at: found.deleted_at ?? null,
      }
    : null;
}

export interface CreateSubmissionInput {
  fund_id: string;
  fundSlug: string;
  member_id?: string | null;
  payer_name: string;
  amount_paid: number;
  payer_note?: string | null;
  debt_log_ids?: string[];
  proofBuffer: Buffer;
  proofMimeType: string;
  ai_status: AiStatus;
  ai_note: string | null;
  ai_extracted_amount: number | null;
  ai_extracted_recipient: string | null;
  submitted_after_seconds: number;
}

export async function createSubmission(
  input: CreateSubmissionInput
): Promise<Submission> {
  const id = crypto.randomUUID();
  const created_at = new Date().toISOString();
  const ext = extFromMime(input.proofMimeType);
  const proofPath = `${input.fundSlug}/${id}.${ext}`;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { error: uploadErr } = await supabase.storage
      .from(PROOF_BUCKET)
      .upload(proofPath, input.proofBuffer, {
        contentType: input.proofMimeType,
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(
        `Không thể lưu ảnh minh chứng lên Supabase: ${uploadErr.message}`
      );
    }

    const debtLogIds = Array.isArray(input.debt_log_ids)
      ? input.debt_log_ids
      : [];
    const record: Submission = {
      id,
      fund_id: input.fund_id,
      member_id: input.member_id ?? null,
      payer_name: input.payer_name,
      amount_paid: input.amount_paid,
      proof_image_path: proofPath,
      ai_status: input.ai_status,
      ai_note: input.ai_note,
      ai_extracted_amount: input.ai_extracted_amount,
      ai_extracted_recipient: input.ai_extracted_recipient,
      payer_note: input.payer_note ?? null,
      debt_log_ids: debtLogIds,
      submitted_after_seconds: input.submitted_after_seconds,
      created_at,
    };

    const { data, error } = await supabase
      .from("submissions")
      .insert(record)
      .select()
      .single();

    if (error || !data) {
      throw new Error(`Không thể lưu lượt nộp: ${error?.message}`);
    }

    if (debtLogIds.length > 0) {
      await supabase
        .from("capital_debt_logs")
        .update({ paid_submission_id: id })
        .eq("fund_id", input.fund_id)
        .in("id", debtLogIds)
        .is("paid_submission_id", null);
    }

    return data as Submission;
  }

  // Local fallback mode
  const localProofName = `${input.fundSlug}_${id}.${ext}`;
  await ensureLocalDirs();
  await fs.writeFile(
    path.join(LOCAL_PROOF_DIR, localProofName),
    input.proofBuffer
  );

  const debtLogIds = Array.isArray(input.debt_log_ids) ? input.debt_log_ids : [];
  const record: Submission = {
    id,
    fund_id: input.fund_id,
    member_id: input.member_id ?? null,
    payer_name: input.payer_name,
    amount_paid: input.amount_paid,
    proof_image_path: localProofName,
    ai_status: input.ai_status,
    ai_note: input.ai_note,
    ai_extracted_amount: input.ai_extracted_amount,
    ai_extracted_recipient: input.ai_extracted_recipient,
    payer_note: input.payer_note ?? null,
    debt_log_ids: debtLogIds,
    submitted_after_seconds: input.submitted_after_seconds,
    created_at,
  };

  return withLocalLock(async () => {
    const db = await readLocalDb();
    db.submissions.push(record);
    if (debtLogIds.length > 0) {
      const idSet = new Set(debtLogIds);
      db.capitalDebtLogs = db.capitalDebtLogs.map((l) =>
        l.fund_id === input.fund_id && idSet.has(l.id) && !l.paid_submission_id
          ? { ...l, paid_submission_id: id }
          : l
      );
    }
    await writeLocalDb(db);
    return record;
  });
}

export async function updateSubmission(
  fundId: string,
  submissionId: string,
  patch: Partial<
    Pick<
      Submission,
      | "ai_status"
      | "amount_paid"
      | "payer_name"
      | "ai_note"
      | "ai_extracted_amount"
      | "ai_extracted_recipient"
    >
  >
): Promise<Submission | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("submissions")
      .update(patch)
      .eq("fund_id", fundId)
      .eq("id", submissionId)
      .select()
      .maybeSingle();

    if (error || !data) return null;
    return data as Submission;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.submissions.findIndex(
      (s) => s.fund_id === fundId && s.id === submissionId
    );
    if (idx === -1) return null;

    db.submissions[idx] = {
      ...db.submissions[idx],
      ...patch,
    };
    await writeLocalDb(db);
    return db.submissions[idx];
  });
}

export async function deleteSubmission(
  fundId: string,
  submissionId: string
): Promise<Submission | null> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured()) {
    const existing = await getSubmissionById(fundId, submissionId);
    if (!existing) return null;

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("submissions")
      .update({ deleted_at: now })
      .eq("fund_id", fundId)
      .eq("id", submissionId)
      .is("deleted_at", null)
      .select()
      .maybeSingle();

    if (error || !data) return null;

    await supabase
      .from("capital_debt_logs")
      .update({ paid_submission_id: null })
      .eq("fund_id", fundId)
      .eq("paid_submission_id", submissionId);

    return data as Submission;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.submissions.findIndex(
      (s) => s.fund_id === fundId && s.id === submissionId && !s.deleted_at
    );
    if (idx === -1) return null;

    db.submissions[idx] = { ...db.submissions[idx], deleted_at: now };
    db.capitalDebtLogs = db.capitalDebtLogs.map((l) =>
      l.fund_id === fundId && l.paid_submission_id === submissionId
        ? { ...l, paid_submission_id: null }
        : l
    );
    await writeLocalDb(db);
    return db.submissions[idx];
  });
}

export async function restoreSubmission(
  fundId: string,
  submissionId: string
): Promise<Submission | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("submissions")
      .update({ deleted_at: null })
      .eq("fund_id", fundId)
      .eq("id", submissionId)
      .not("deleted_at", "is", null)
      .select()
      .maybeSingle();

    if (error || !data) return null;
    const restored = data as Submission;
    if (Array.isArray(restored.debt_log_ids) && restored.debt_log_ids.length > 0) {
      await supabase
        .from("capital_debt_logs")
        .update({ paid_submission_id: restored.id })
        .eq("fund_id", fundId)
        .in("id", restored.debt_log_ids)
        .is("paid_submission_id", null);
    }
    return restored;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.submissions.findIndex(
      (s) => s.fund_id === fundId && s.id === submissionId && Boolean(s.deleted_at)
    );
    if (idx === -1) return null;

    const restored = { ...db.submissions[idx], deleted_at: null };
    db.submissions[idx] = restored;
    if (Array.isArray(restored.debt_log_ids) && restored.debt_log_ids.length > 0) {
      const idSet = new Set(restored.debt_log_ids);
      db.capitalDebtLogs = db.capitalDebtLogs.map((l) =>
        l.fund_id === fundId && idSet.has(l.id) && !l.paid_submission_id
          ? { ...l, paid_submission_id: restored.id }
          : l
      );
    }
    await writeLocalDb(db);
    return restored;
  });
}

function extractQrObjectPath(qrImageUrl: string): string | null {
  const marker = `/${QR_BUCKET}/`;
  const idx = qrImageUrl.indexOf(marker);
  if (idx === -1) return null;
  const raw = qrImageUrl.slice(idx + marker.length).split("?")[0] ?? "";
  return raw ? decodeURIComponent(raw) : null;
}

/**
 * Xóa hoàn toàn 1 đợt thu tiền cùng toàn bộ lượt nộp, ảnh QR và ảnh minh chứng liên quan.
 */
export async function deleteFund(fund: Fund): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();

    const { data: subRows } = await supabase
      .from("submissions")
      .select("proof_image_path")
      .eq("fund_id", fund.id)
      .not("proof_image_path", "is", null);

    const proofPaths = (subRows ?? [])
      .map((r) => r.proof_image_path as string | null)
      .filter((p): p is string => Boolean(p));

    if (proofPaths.length > 0) {
      await supabase.storage
        .from(PROOF_BUCKET)
        .remove(proofPaths)
        .catch(() => undefined);
    }

    const qrObjectPath = extractQrObjectPath(fund.qr_image_url);
    if (qrObjectPath) {
      await supabase.storage
        .from(QR_BUCKET)
        .remove([qrObjectPath])
        .catch(() => undefined);
    }

    const { error } = await supabase
      .from("funds")
      .delete()
      .eq("id", fund.id);

    return !error;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const fundIdx = db.funds.findIndex((f) => f.id === fund.id);
    if (fundIdx === -1) return false;

    const [removedFund] = db.funds.splice(fundIdx, 1);
    const removedSubmissions = db.submissions.filter(
      (s) => s.fund_id === fund.id
    );
    db.submissions = db.submissions.filter((s) => s.fund_id !== fund.id);
    db.capitalMembers = db.capitalMembers.filter((m) => m.fund_id !== fund.id);
    db.capitalDebtLogs = db.capitalDebtLogs.filter((l) => l.fund_id !== fund.id);
    db.fundAuditLogs = db.fundAuditLogs.filter((a) => a.fund_id !== fund.id);

    await writeLocalDb(db);

    for (const sub of removedSubmissions) {
      if (sub.proof_image_path) {
        const safeName = path.basename(sub.proof_image_path);
        await fs
          .unlink(path.join(LOCAL_PROOF_DIR, safeName))
          .catch(() => undefined);
      }
    }

    if (removedFund.qr_image_url.startsWith("/api/uploads/qr/")) {
      const qrFile = path.basename(removedFund.qr_image_url.split("?")[0] ?? "");
      if (qrFile) {
        await fs
          .unlink(path.join(LOCAL_QR_DIR, qrFile))
          .catch(() => undefined);
      }
    }

    return true;
  });
}

/**
 * Tự động xóa toàn bộ ảnh minh chứng của 1 đợt thu khi quá 7 ngày kể từ lúc tạo link.
 * Dữ liệu tên, số tiền và trạng thái vẫn được giữ nguyên.
 */
export async function purgeExpiredProofsForFund(fund: Fund): Promise<number> {
  if (!isProofExpired(fund.created_at)) return 0;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("submissions")
      .select("id, proof_image_path")
      .eq("fund_id", fund.id)
      .not("proof_image_path", "is", null);

    if (error || !data || data.length === 0) return 0;

    const paths = data
      .map((row) => row.proof_image_path as string | null)
      .filter((p): p is string => Boolean(p));

    if (paths.length > 0) {
      await supabase.storage
        .from(PROOF_BUCKET)
        .remove(paths)
        .catch(() => undefined);
    }

    await supabase
      .from("submissions")
      .update({ proof_image_path: null })
      .eq("fund_id", fund.id)
      .not("proof_image_path", "is", null);

    return paths.length;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    let purgedCount = 0;

    for (const sub of db.submissions) {
      if (sub.fund_id === fund.id && sub.proof_image_path) {
        const safeName = path.basename(sub.proof_image_path);
        await fs
          .unlink(path.join(LOCAL_PROOF_DIR, safeName))
          .catch(() => undefined);
        sub.proof_image_path = null;
        purgedCount += 1;
      }
    }

    if (purgedCount > 0) {
      await writeLocalDb(db);
    }
    return purgedCount;
  });
}

export async function purgeAllExpiredProofs(): Promise<{
  fundsProcessed: number;
  proofsDeleted: number;
}> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const cutoffIso = new Date(Date.now() - PROOF_RETENTION_MS).toISOString();
    const { data, error } = await supabase
      .from("funds")
      .select("*")
      .lte("created_at", cutoffIso);

    if (error || !data) {
      return { fundsProcessed: 0, proofsDeleted: 0 };
    }

    let proofsDeleted = 0;
    for (const fund of data as Fund[]) {
      proofsDeleted += await purgeExpiredProofsForFund(fund);
    }
    return { fundsProcessed: data.length, proofsDeleted };
  }

  const db = await readLocalDb();
  const expiredFunds = db.funds.filter((f) => isProofExpired(f.created_at));
  let proofsDeleted = 0;
  for (const fund of expiredFunds) {
    proofsDeleted += await purgeExpiredProofsForFund(fund);
  }
  return { fundsProcessed: expiredFunds.length, proofsDeleted };
}

export async function readProofImage(
  proofImagePath: string | null
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!proofImagePath) return null;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.storage
      .from(PROOF_BUCKET)
      .download(proofImagePath);

    if (error || !data) return null;
    const buffer = Buffer.from(await data.arrayBuffer());
    return {
      buffer,
      mimeType: data.type || mimeFromFilename(proofImagePath),
    };
  }

  const safeName = path.basename(proofImagePath);
  if (!safeName || safeName !== proofImagePath) return null;

  try {
    const buffer = await fs.readFile(path.join(LOCAL_PROOF_DIR, safeName));
    return {
      buffer,
      mimeType: mimeFromFilename(safeName),
    };
  } catch {
    return null;
  }
}

export async function readLocalQrImage(
  filename: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeName = path.basename(filename);
  if (!safeName || safeName !== filename) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(safeName)) return null;

  try {
    const buffer = await fs.readFile(path.join(LOCAL_QR_DIR, safeName));
    return {
      buffer,
      mimeType: mimeFromFilename(safeName),
    };
  } catch {
    return null;
  }
}


export async function listCapitalMembers(
  fundId: string
): Promise<CapitalMember[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("capital_members")
      .select("*")
      .eq("fund_id", fundId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });
    if (error || !data) return [];
    return (data as CapitalMember[]).map((m) => ({
      ...m,
      email: m.email ?? null,
      deleted_at: m.deleted_at ?? null,
    }));
  }

  const db = await readLocalDb();
  return db.capitalMembers
    .filter((m) => m.fund_id === fundId && !m.deleted_at)
    .map((m) => ({
      ...m,
      email: m.email ?? null,
      deleted_at: m.deleted_at ?? null,
    }));
}

export async function getCapitalMemberById(
  fundId: string,
  memberId: string,
  options?: { includeDeleted?: boolean }
): Promise<CapitalMember | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from("capital_members")
      .select("*")
      .eq("fund_id", fundId)
      .eq("id", memberId);
    if (!options?.includeDeleted) {
      query = query.is("deleted_at", null);
    }
    const { data, error } = await query.maybeSingle();
    if (error || !data) return null;
    return {
      ...(data as CapitalMember),
      email: (data as CapitalMember).email ?? null,
      deleted_at: (data as CapitalMember).deleted_at ?? null,
    };
  }

  const db = await readLocalDb();
  const found = db.capitalMembers.find(
    (m) =>
      m.fund_id === fundId &&
      m.id === memberId &&
      (options?.includeDeleted ? true : !m.deleted_at)
  );
  return found
    ? {
        ...found,
        email: found.email ?? null,
        deleted_at: found.deleted_at ?? null,
      }
    : null;
}

export async function listCapitalDebtLogs(
  fundId: string,
  memberId?: string
): Promise<CapitalDebtLog[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    let query = supabase
      .from("capital_debt_logs")
      .select("*")
      .eq("fund_id", fundId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(1000);
    if (memberId) {
      query = query.eq("member_id", memberId);
    }
    const { data, error } = await query;
    if (error || !data) return [];
    return (data as CapitalDebtLog[])
      .map((l) => ({
        ...l,
        batch_date: l.batch_date ?? null,
        sheet_row_key: l.sheet_row_key ?? null,
        paid_submission_id: l.paid_submission_id ?? null,
        deleted_at: l.deleted_at ?? null,
      }))
      .sort(compareDebtBatchesAsc);
  }

  const db = await readLocalDb();
  return db.capitalDebtLogs
    .filter(
      (l) =>
        l.fund_id === fundId &&
        !l.deleted_at &&
        (!memberId || l.member_id === memberId)
    )
    .map((l) => ({
      ...l,
      batch_date: l.batch_date ?? null,
      sheet_row_key: l.sheet_row_key ?? null,
      paid_submission_id: l.paid_submission_id ?? null,
    }))
    .sort(compareDebtBatchesAsc)
    .slice(0, 1000);
}

export async function addCapitalMembers(
  fundId: string,
  entries: Array<string | MemberContactInput>
): Promise<{
  added: CapitalMember[];
  skipped: string[];
  updatedEmails: number;
  updatedEmailTargets: Array<{ name: string; email: string }>;
}> {
  const existing = await listCapitalMembers(fundId);
  const existingByKey = new Map(existing.map((m) => [normalizeName(m.name), m]));
  const seen = new Set(existing.map((m) => normalizeName(m.name)));
  const now = new Date().toISOString();
  const toAdd: CapitalMember[] = [];
  const skipped: string[] = [];
  const emailUpdates: Array<{ id: string; name: string; email: string }> = [];

  for (const rawEntry of entries) {
    const clean =
      typeof rawEntry === "string"
        ? rawEntry.trim()
        : rawEntry.name.trim();
    const email =
      typeof rawEntry === "string" ? null : (rawEntry.email ?? null);
    const key = normalizeName(clean);
    if (!clean || !key) continue;

    if (seen.has(key)) {
      const match = existingByKey.get(key);
      if (match && !match.email && email) {
        emailUpdates.push({ id: match.id, name: match.name, email });
      }
      skipped.push(clean);
      continue;
    }

    seen.add(key);
    toAdd.push({
      id: crypto.randomUUID(),
      fund_id: fundId,
      name: clean,
      email,
      total_debt: 0,
      deleted_at: null,
      created_at: now,
    });
  }

  if (toAdd.length === 0 && emailUpdates.length === 0) {
    return { added: [], skipped, updatedEmails: 0, updatedEmailTargets: [] };
  }

  const allNames = [...existing, ...toAdd].map((m) => m.name);
  const updatedEmailTargets = emailUpdates.map(({ name, email }) => ({
    name,
    email,
  }));

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    let insertedRows: CapitalMember[] = [];
    if (toAdd.length > 0) {
      const { data, error } = await supabase
        .from("capital_members")
        .insert(toAdd)
        .select();
      if (error) {
        throw new Error(`Không thể thêm người mới: ${error.message}`);
      }
      insertedRows = (data ?? toAdd) as CapitalMember[];
      await supabase
        .from("funds")
        .update({
          expected_members: allNames,
          target_people: allNames.length,
        })
        .eq("id", fundId);
    }

    for (const upd of emailUpdates) {
      await supabase
        .from("capital_members")
        .update({ email: upd.email })
        .eq("id", upd.id)
        .eq("fund_id", fundId);
    }

    return {
      added: insertedRows,
      skipped,
      updatedEmails: emailUpdates.length,
      updatedEmailTargets,
    };
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    db.capitalMembers.push(...toAdd);
    for (const upd of emailUpdates) {
      const idx = db.capitalMembers.findIndex((m) => m.id === upd.id);
      if (idx !== -1) {
        db.capitalMembers[idx] = { ...db.capitalMembers[idx], email: upd.email };
      }
    }
    if (toAdd.length > 0) {
      const fundIdx = db.funds.findIndex((f) => f.id === fundId);
      if (fundIdx !== -1) {
        db.funds[fundIdx] = {
          ...db.funds[fundIdx],
          expected_members: allNames,
          target_people: allNames.length,
        };
      }
    }
    await writeLocalDb(db);
    return {
      added: toAdd,
      skipped,
      updatedEmails: emailUpdates.length,
      updatedEmailTargets,
    };
  });
}

export async function adjustCapitalMemberDebt(
  fundId: string,
  memberId: string,
  deltaAmount: number,
  note?: string | null
): Promise<{ member: CapitalMember; log: CapitalDebtLog } | null> {
  const existing = await getCapitalMemberById(fundId, memberId);
  if (!existing) return null;

  const nextDebt = Math.max(0, existing.total_debt + deltaAmount);
  const actualDelta = nextDebt - existing.total_debt;
  if (actualDelta === 0) {
    throw new Error("Số dư công nợ không thay đổi (đang ở mức 0đ).");
  }

  const cleanNote = note?.trim() ? note.trim().slice(0, 120) : null;
  const logRecord: CapitalDebtLog = {
    id: crypto.randomUUID(),
    fund_id: fundId,
    member_id: memberId,
    delta_amount: actualDelta,
    note: cleanNote,
    sheet_row_key: null,
    paid_submission_id: null,
    deleted_at: null,
    created_at: new Date().toISOString(),
  };

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data: updatedMember, error: updateErr } = await supabase
      .from("capital_members")
      .update({ total_debt: nextDebt })
      .eq("id", memberId)
      .eq("fund_id", fundId)
      .select()
      .single();

    if (updateErr || !updatedMember) {
      throw new Error(`Không thể cập nhật số nợ: ${updateErr?.message}`);
    }

    const { data: insertedLog, error: logErr } = await supabase
      .from("capital_debt_logs")
      .insert(logRecord)
      .select()
      .single();

    if (logErr) {
      console.error("[storage.adjustCapitalMemberDebt] log error:", logErr);
    }

    return {
      member: updatedMember as CapitalMember,
      log: (insertedLog as CapitalDebtLog | null) ?? logRecord,
    };
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.capitalMembers.findIndex(
      (m) => m.fund_id === fundId && m.id === memberId
    );
    if (idx === -1) return null;
    const updated: CapitalMember = {
      ...db.capitalMembers[idx],
      total_debt: nextDebt,
    };
    db.capitalMembers[idx] = updated;
    db.capitalDebtLogs.push(logRecord);
    await writeLocalDb(db);
    return { member: updated, log: logRecord };
  });
}

export async function deleteCapitalMember(
  fundId: string,
  memberId: string
): Promise<CapitalMember | null> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("capital_members")
      .update({ deleted_at: now })
      .eq("fund_id", fundId)
      .eq("id", memberId)
      .is("deleted_at", null)
      .select()
      .maybeSingle();
    if (error || !data) return null;

    const remaining = await listCapitalMembers(fundId);
    const names = remaining.map((m) => m.name);
    await supabase
      .from("funds")
      .update({
        expected_members: names,
        target_people: names.length,
      })
      .eq("id", fundId);
    return data as CapitalMember;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.capitalMembers.findIndex(
      (m) => m.fund_id === fundId && m.id === memberId && !m.deleted_at
    );
    if (idx === -1) return null;
    const updated: CapitalMember = {
      ...db.capitalMembers[idx],
      deleted_at: now,
    };
    db.capitalMembers[idx] = updated;
    const remainingNames = db.capitalMembers
      .filter((m) => m.fund_id === fundId && !m.deleted_at)
      .map((m) => m.name);
    const fundIdx = db.funds.findIndex((f) => f.id === fundId);
    if (fundIdx !== -1) {
      db.funds[fundIdx] = {
        ...db.funds[fundIdx],
        expected_members: remainingNames,
        target_people: remainingNames.length,
      };
    }
    await writeLocalDb(db);
    return updated;
  });
}

export async function deleteCapitalMembersBulk(
  fundId: string,
  memberIds: string[]
): Promise<CapitalMember[]> {
  const uniqueIds = Array.from(
    new Set(memberIds.map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return [];

  const now = new Date().toISOString();

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("capital_members")
      .update({ deleted_at: now })
      .eq("fund_id", fundId)
      .in("id", uniqueIds)
      .is("deleted_at", null)
      .select();

    if (error || !data || data.length === 0) return [];

    const remaining = await listCapitalMembers(fundId);
    const names = remaining.map((m) => m.name);
    await supabase
      .from("funds")
      .update({
        expected_members: names,
        target_people: names.length,
      })
      .eq("id", fundId);
    return data as CapitalMember[];
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idSet = new Set(uniqueIds);
    const deleted: CapitalMember[] = [];

    db.capitalMembers = db.capitalMembers.map((m) => {
      if (m.fund_id === fundId && idSet.has(m.id) && !m.deleted_at) {
        const updated: CapitalMember = { ...m, deleted_at: now };
        deleted.push(updated);
        return updated;
      }
      return m;
    });

    if (deleted.length === 0) return [];

    const remainingNames = db.capitalMembers
      .filter((m) => m.fund_id === fundId && !m.deleted_at)
      .map((m) => m.name);
    const fundIdx = db.funds.findIndex((f) => f.id === fundId);
    if (fundIdx !== -1) {
      db.funds[fundIdx] = {
        ...db.funds[fundIdx],
        expected_members: remainingNames,
        target_people: remainingNames.length,
      };
    }
    await writeLocalDb(db);
    return deleted;
  });
}

export async function restoreCapitalMember(
  fundId: string,
  memberId: string
): Promise<CapitalMember | null> {
  const target = await getCapitalMemberById(fundId, memberId, {
    includeDeleted: true,
  });
  if (!target) return null;
  if (!target.deleted_at) return target;

  const activeMembers = await listCapitalMembers(fundId);
  const conflict = activeMembers.some(
    (m) => normalizeName(m.name) === normalizeName(target.name)
  );
  if (conflict) {
    throw new Error(`Tên "${target.name}" đã tồn tại trong danh sách.`);
  }

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("capital_members")
      .update({ deleted_at: null })
      .eq("fund_id", fundId)
      .eq("id", memberId)
      .select()
      .maybeSingle();
    if (error || !data) return null;

    const refreshed = await listCapitalMembers(fundId);
    const names = refreshed.map((m) => m.name);
    await supabase
      .from("funds")
      .update({
        expected_members: names,
        target_people: names.length,
      })
      .eq("id", fundId);
    return data as CapitalMember;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.capitalMembers.findIndex(
      (m) => m.fund_id === fundId && m.id === memberId
    );
    if (idx === -1) return null;
    const restored: CapitalMember = {
      ...db.capitalMembers[idx],
      deleted_at: null,
    };
    db.capitalMembers[idx] = restored;
    const remainingNames = db.capitalMembers
      .filter((m) => m.fund_id === fundId && !m.deleted_at)
      .map((m) => m.name);
    const fundIdx = db.funds.findIndex((f) => f.id === fundId);
    if (fundIdx !== -1) {
      db.funds[fundIdx] = {
        ...db.funds[fundIdx],
        expected_members: remainingNames,
        target_people: remainingNames.length,
      };
    }
    await writeLocalDb(db);
    return restored;
  });
}

export async function undoCapitalDebtLog(
  fundId: string,
  memberId: string,
  logId: string
): Promise<{ member: CapitalMember; undoneLog: CapitalDebtLog } | null> {
  const existingMember = await getCapitalMemberById(fundId, memberId);
  if (!existingMember) return null;

  const now = new Date().toISOString();

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data: logRow, error: logFetchErr } = await supabase
      .from("capital_debt_logs")
      .select("*")
      .eq("id", logId)
      .eq("fund_id", fundId)
      .eq("member_id", memberId)
      .is("deleted_at", null)
      .maybeSingle();

    if (logFetchErr || !logRow) return null;
    const targetLog = logRow as CapitalDebtLog;
    const nextDebt = Math.max(0, existingMember.total_debt - targetLog.delta_amount);

    const { data: updatedMember, error: updErr } = await supabase
      .from("capital_members")
      .update({ total_debt: nextDebt })
      .eq("id", memberId)
      .eq("fund_id", fundId)
      .select()
      .maybeSingle();

    if (updErr || !updatedMember) {
      throw new Error(`Không thể hoàn tác số nợ: ${updErr?.message}`);
    }

    await supabase
      .from("capital_debt_logs")
      .update({ deleted_at: now })
      .eq("id", logId)
      .eq("fund_id", fundId);

    return {
      member: updatedMember as CapitalMember,
      undoneLog: { ...targetLog, deleted_at: now },
    };
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const logIdx = db.capitalDebtLogs.findIndex(
      (l) =>
        l.id === logId &&
        l.fund_id === fundId &&
        l.member_id === memberId &&
        !l.deleted_at
    );
    const memberIdx = db.capitalMembers.findIndex(
      (m) => m.fund_id === fundId && m.id === memberId && !m.deleted_at
    );
    if (logIdx === -1 || memberIdx === -1) return null;

    const targetLog = db.capitalDebtLogs[logIdx];
    const nextDebt = Math.max(
      0,
      db.capitalMembers[memberIdx].total_debt - targetLog.delta_amount
    );
    const updatedMember: CapitalMember = {
      ...db.capitalMembers[memberIdx],
      total_debt: nextDebt,
    };
    const undoneLog: CapitalDebtLog = { ...targetLog, deleted_at: now };

    db.capitalMembers[memberIdx] = updatedMember;
    db.capitalDebtLogs[logIdx] = undoneLog;
    await writeLocalDb(db);
    return { member: updatedMember, undoneLog };
  });
}

export async function undoCapitalDebtLogsBulk(
  fundId: string,
  memberId: string,
  logIds: string[]
): Promise<{ member: CapitalMember; undoneLogs: CapitalDebtLog[] } | null> {
  const uniqueIds = Array.from(
    new Set(logIds.map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return null;

  const existingMember = await getCapitalMemberById(fundId, memberId);
  if (!existingMember) return null;

  const now = new Date().toISOString();

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data: logRows, error: logFetchErr } = await supabase
      .from("capital_debt_logs")
      .select("*")
      .eq("fund_id", fundId)
      .eq("member_id", memberId)
      .in("id", uniqueIds)
      .is("deleted_at", null);

    if (logFetchErr || !logRows || logRows.length === 0) return null;
    const targetLogs = logRows as CapitalDebtLog[];
    const deltaToReverse = targetLogs.reduce((sum, l) => sum + l.delta_amount, 0);
    const nextDebt = Math.max(0, existingMember.total_debt - deltaToReverse);

    const { data: updatedMember, error: updErr } = await supabase
      .from("capital_members")
      .update({ total_debt: nextDebt })
      .eq("id", memberId)
      .eq("fund_id", fundId)
      .select()
      .maybeSingle();

    if (updErr || !updatedMember) {
      throw new Error(`Không thể hoàn tác hàng loạt: ${updErr?.message}`);
    }

    await supabase
      .from("capital_debt_logs")
      .update({ deleted_at: now })
      .in(
        "id",
        targetLogs.map((l) => l.id)
      )
      .eq("fund_id", fundId);

    return {
      member: updatedMember as CapitalMember,
      undoneLogs: targetLogs.map((l) => ({ ...l, deleted_at: now })),
    };
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const memberIdx = db.capitalMembers.findIndex(
      (m) => m.fund_id === fundId && m.id === memberId && !m.deleted_at
    );
    if (memberIdx === -1) return null;

    const idSet = new Set(uniqueIds);
    const undoneLogs: CapitalDebtLog[] = [];

    db.capitalDebtLogs = db.capitalDebtLogs.map((l) => {
      if (
        l.fund_id === fundId &&
        l.member_id === memberId &&
        idSet.has(l.id) &&
        !l.deleted_at
      ) {
        const updated = { ...l, deleted_at: now };
        undoneLogs.push(updated);
        return updated;
      }
      return l;
    });

    if (undoneLogs.length === 0) return null;
    const deltaToReverse = undoneLogs.reduce((sum, l) => sum + l.delta_amount, 0);
    const nextDebt = Math.max(
      0,
      db.capitalMembers[memberIdx].total_debt - deltaToReverse
    );
    const updatedMember: CapitalMember = {
      ...db.capitalMembers[memberIdx],
      total_debt: nextDebt,
    };
    db.capitalMembers[memberIdx] = updatedMember;
    await writeLocalDb(db);
    return { member: updatedMember, undoneLogs };
  });
}

export async function updateFundQuickAmountSlots(
  fundId: string,
  slots: number[]
): Promise<number[]> {
  const seen = new Set<number>();
  const cleaned: number[] = [];
  for (const raw of slots) {
    const val = Math.round(Number(raw));
    if (!Number.isFinite(val) || val < 1000 || val > 1_000_000_000) continue;
    if (seen.has(val)) continue;
    seen.add(val);
    cleaned.push(val);
    if (cleaned.length >= 5) break;
  }

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("funds")
      .update({ quick_amount_slots: cleaned })
      .eq("id", fundId);
    if (error) {
      throw new Error(`Không thể lưu mốc tiền nhanh: ${error.message}`);
    }
    return cleaned;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.funds.findIndex((f) => f.id === fundId);
    if (idx !== -1) {
      db.funds[idx] = { ...db.funds[idx], quick_amount_slots: cleaned };
      await writeLocalDb(db);
    }
    return cleaned;
  });
}

export interface FundAuditLogInput {
  fund_id: string;
  action: AuditLogAction;
  target_name?: string | null;
  amount?: number | null;
  detail?: string | null;
}

export async function appendFundAuditLogsBatch(
  inputs: FundAuditLogInput[]
): Promise<FundAuditLog[]> {
  if (inputs.length === 0) return [];
  const actorEmail = await getActorEmailFromContext();
  const baseMs = Date.now();
  const records: FundAuditLog[] = inputs.map((input, idx) => ({
    id: crypto.randomUUID(),
    fund_id: input.fund_id,
    action: input.action,
    target_name: input.target_name ?? null,
    amount: input.amount ?? null,
    detail: input.detail?.trim() ? input.detail.trim().slice(0, 200) : null,
    actor_email: actorEmail,
    created_at: new Date(baseMs + idx).toISOString(),
  }));

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("fund_audit_logs")
      .insert(records)
      .select();
    if (error) {
      console.error("[storage.appendFundAuditLogsBatch] error:", error);
      return records;
    }
    return (data as FundAuditLog[] | null) ?? records;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    db.fundAuditLogs.push(...records);
    await writeLocalDb(db);
    return records;
  });
}

export async function appendFundAuditLog(
  input: FundAuditLogInput
): Promise<FundAuditLog> {
  const [created] = await appendFundAuditLogsBatch([input]);
  return created;
}

export async function listFundAuditLogs(
  fundId: string
): Promise<FundAuditLog[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("fund_audit_logs")
      .select("*")
      .eq("fund_id", fundId)
      .order("created_at", { ascending: false })
      .limit(150);
    if (error || !data) return [];
    return data as FundAuditLog[];
  }

  const db = await readLocalDb();
  return db.fundAuditLogs
    .filter((a) => a.fund_id === fundId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 150);
}

export function computeCapitalMemberSummaries(
  members: CapitalMember[],
  submissions: Array<Pick<Submission, "member_id" | "payer_name" | "amount_paid">>
): CapitalMemberSummary[] {
  const paidByMemberId = new Map<string, number>();
  const paidByNormalizedName = new Map<string, number>();

  for (const sub of submissions) {
    if (sub.member_id) {
      paidByMemberId.set(
        sub.member_id,
        (paidByMemberId.get(sub.member_id) ?? 0) + sub.amount_paid
      );
    } else {
      const key = normalizeName(sub.payer_name);
      if (key) {
        paidByNormalizedName.set(
          key,
          (paidByNormalizedName.get(key) ?? 0) + sub.amount_paid
        );
      }
    }
  }

  const summaries = members.map((member) => {
    const paidFromId = paidByMemberId.get(member.id) ?? 0;
    const paidFromName = paidByNormalizedName.get(normalizeName(member.name)) ?? 0;
    const paid_amount = paidFromId + paidFromName;
    const remaining_debt = Math.max(0, member.total_debt - paid_amount);
    return {
      ...member,
      paid_amount,
      remaining_debt,
    };
  });

  return sortByVietnameseLastName(summaries, (m) => m.name);
}

export function toPublicCapitalMember(
  summary: CapitalMemberSummary,
  memberDebtLogs: CapitalDebtLog[] = []
): PublicCapitalMember {
  const unpaid_batches: PublicCapitalDebtBatch[] = memberDebtLogs
    .filter(
      (l) =>
        l.member_id === summary.id &&
        !l.deleted_at &&
        l.delta_amount > 0 &&
        !l.paid_submission_id
    )
    .sort(compareDebtBatchesAsc)
    .map((l) => ({
      id: l.id,
      delta_amount: l.delta_amount,
      note: l.note,
      batch_date: l.batch_date ?? null,
      created_at: l.created_at,
    }));

  return {
    id: summary.id,
    name: summary.name,
    total_debt: summary.total_debt,
    paid_amount: summary.paid_amount,
    remaining_debt: summary.remaining_debt,
    unpaid_batches,
  };
}

export async function updateCapitalMemberEmail(
  fundId: string,
  memberId: string,
  email: string | null
): Promise<CapitalMember | null> {
  const cleanEmail = email?.trim() ? email.trim().toLowerCase() : null;
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("capital_members")
      .update({ email: cleanEmail })
      .eq("fund_id", fundId)
      .eq("id", memberId)
      .is("deleted_at", null)
      .select()
      .maybeSingle();
    if (error || !data) return null;
    return data as CapitalMember;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.capitalMembers.findIndex(
      (m) => m.fund_id === fundId && m.id === memberId && !m.deleted_at
    );
    if (idx === -1) return null;
    const updated = { ...db.capitalMembers[idx], email: cleanEmail };
    db.capitalMembers[idx] = updated;
    await writeLocalDb(db);
    return updated;
  });
}

export async function updateFundSettings(
  fundId: string,
  patch: {
    title?: string;
    description?: string | null;
    qrBuffer?: Buffer;
    qrMimeType?: string;
    sheet_url?: string | null;
    sheet_config?: SheetColumnConfig | null;
  }
): Promise<Fund | null> {
  const existing = await getFundById(fundId);
  if (!existing) return null;

  const updates: Partial<Fund> = {};
  if (patch.title !== undefined) updates.title = patch.title;
  if (patch.description !== undefined) updates.description = patch.description;
  if (patch.sheet_url !== undefined) updates.sheet_url = patch.sheet_url;
  if (patch.sheet_config !== undefined) updates.sheet_config = patch.sheet_config;

  if (patch.qrBuffer && patch.qrMimeType) {
    const ext = extFromMime(patch.qrMimeType);
    const qrFilename = `${existing.slug}-${Date.now()}.${ext}`;

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseAdmin();
      const { error: uploadErr } = await supabase.storage
        .from(QR_BUCKET)
        .upload(qrFilename, patch.qrBuffer, {
          contentType: patch.qrMimeType,
          upsert: false,
        });
      if (uploadErr) {
        throw new Error(`Không thể tải ảnh QR mới: ${uploadErr.message}`);
      }
      const oldQr = extractQrObjectPath(existing.qr_image_url);
      if (oldQr) {
        await supabase.storage.from(QR_BUCKET).remove([oldQr]).catch(() => undefined);
      }
      const { data: pubUrl } = supabase.storage
        .from(QR_BUCKET)
        .getPublicUrl(qrFilename);
      updates.qr_image_url = pubUrl.publicUrl;
    } else {
      await ensureLocalDirs();
      await fs.writeFile(path.join(LOCAL_QR_DIR, qrFilename), patch.qrBuffer);
      if (existing.qr_image_url.startsWith("/api/uploads/qr/")) {
        const oldName = path.basename(
          existing.qr_image_url.split("?")[0] ?? ""
        );
        if (oldName) {
          await fs
            .unlink(path.join(LOCAL_QR_DIR, oldName))
            .catch(() => undefined);
        }
      }
      updates.qr_image_url = `/api/uploads/qr/${qrFilename}`;
    }

    updates.qr_recipient_name = null;
    updates.qr_account_number = null;
    updates.qr_bank_name = null;
  }

  if (Object.keys(updates).length === 0) return existing;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("funds")
      .update(updates)
      .eq("id", fundId)
      .select()
      .maybeSingle();
    if (error || !data) return null;
    const f = data as Fund;
    return {
      ...f,
      mode: f.mode ?? "fixed",
      quick_amount_slots: Array.isArray(f.quick_amount_slots)
        ? f.quick_amount_slots
        : [],
      sheet_url: f.sheet_url ?? null,
      sheet_config: f.sheet_config ?? null,
      sheet_last_synced_at: f.sheet_last_synced_at ?? null,
    };
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.funds.findIndex((f) => f.id === fundId);
    if (idx === -1) return null;
    db.funds[idx] = { ...db.funds[idx], ...updates };
    await writeLocalDb(db);
    return db.funds[idx];
  });
}

function getSheetRowRowIndexKey(sheetRowKey: string | null | undefined): number | null {
  if (!sheetRowKey) return null;
  const m = sheetRowKey.match(/^row:(\d+):/);
  return m ? Number(m[1]) : null;
}

export async function syncFundFromGoogleSheet(
  fundId: string,
  options?: { isInitialSync?: boolean; isConfigChange?: boolean }
): Promise<{
  addedMembers: number;
  addedBatches: number;
  updatedBatches: number;
  removedBatches: number;
  updatedEmails: number;
  syncedAt: string;
}> {
  const fund = await getFundById(fundId);
  if (!fund) {
    throw new Error("Không tìm thấy đợt thu.");
  }
  if (!fund.sheet_url || !fund.sheet_config) {
    throw new Error("Đợt thu chưa kết nối Google Sheet.");
  }

  const { rows } = await fetchAndParseGoogleSheet(fund.sheet_url);
  const extracted = extractRowsWithConfig(rows, fund.sheet_config);
  const syncedAt = new Date().toISOString();

  // Bước 1: Tạo người mới / cập nhật email thiếu (luôn giữ lại thành viên cũ kể cả khi Sheet rút gọn)
  const contactMap = new Map<string, MemberContactInput>();
  for (const item of extracted) {
    const key = normalizeName(item.name);
    const prev = contactMap.get(key);
    if (!prev) {
      contactMap.set(key, { name: item.name, email: item.email });
    } else if (!prev.email && item.email) {
      prev.email = item.email;
    }
  }

  const memberSync = await addCapitalMembers(
    fundId,
    Array.from(contactMap.values())
  );

  const activeMembers = await listCapitalMembers(fundId);
  const memberByKey = new Map(
    activeMembers.map((m) => [normalizeName(m.name), m])
  );
  const memberById = new Map(activeMembers.map((m) => [m.id, m]));

  // Bước 2: Đọc toàn bộ đợt nợ đang active của đợt thu (tách riêng tay vs từ Sheet)
  let allActiveLogs: CapitalDebtLog[] = [];
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data: activeRows } = await supabase
      .from("capital_debt_logs")
      .select("*")
      .eq("fund_id", fundId)
      .is("deleted_at", null);
    allActiveLogs = (activeRows ?? []) as CapitalDebtLog[];
  } else {
    const db = await readLocalDb();
    allActiveLogs = db.capitalDebtLogs.filter(
      (l) => l.fund_id === fundId && !l.deleted_at
    );
  }

  const existingSheetLogs = allActiveLogs.filter((l) => Boolean(l.sheet_row_key));
  const paidSheetLogs = existingSheetLogs.filter((l) => Boolean(l.paid_submission_id));
  const unpaidSheetLogs = existingSheetLogs.filter((l) => !l.paid_submission_id);

  // Theo dõi các log chưa trả đã khớp để những log còn dư bị gỡ bỏ (thay thế hoàn toàn Sheet cũ)
  const matchedPaidIds = new Set<string>();
  const matchedUnpaidIds = new Set<string>();

  const dateBackfillsOnPaid: Array<{ id: string; batchDate: string }> = [];
  const unpaidUpdates: Array<{
    oldLog: CapitalDebtLog;
    nextAmount: number;
    nextNote: string | null;
    nextBatchDate: string | null;
    nextSheetRowKey: string;
    amountChanged: boolean;
  }> = [];
  const newLogs: CapitalDebtLog[] = [];

  const isSameNoteAndMember = (
    log: CapitalDebtLog,
    memberId: string,
    note: string | null
  ) =>
    log.member_id === memberId &&
    Boolean(note) &&
    Boolean(log.note) &&
    normalizeName(log.note!) === normalizeName(note!);

  for (const item of extracted) {
    const member = memberByKey.get(normalizeName(item.name));
    if (!member) continue;

    // 2a. Khớp với đợt từ Sheet đã thanh toán (giữ nguyên bill đã nộp, chỉ bù ngày nếu thiếu)
    const matchedPaid =
      paidSheetLogs.find(
        (l) =>
          !matchedPaidIds.has(l.id) &&
          l.member_id === member.id &&
          l.sheet_row_key === item.sheetRowKey
      ) ??
      paidSheetLogs.find(
        (l) =>
          !matchedPaidIds.has(l.id) &&
          isSameNoteAndMember(l, member.id, item.note)
      );

    if (matchedPaid) {
      matchedPaidIds.add(matchedPaid.id);
      if (!matchedPaid.batch_date && item.batchDate) {
        dateBackfillsOnPaid.push({ id: matchedPaid.id, batchDate: item.batchDate });
      }
      continue;
    }

    // 2b. Khớp với đợt từ Sheet chưa thanh toán:
    // Ưu tiên khớp chính xác sheet_row_key -> cùng (người + mã vận đơn) -> cùng (người + số dòng nếu không có mã vận đơn)
    const matchedUnpaid =
      unpaidSheetLogs.find(
        (l) =>
          !matchedUnpaidIds.has(l.id) &&
          l.member_id === member.id &&
          l.sheet_row_key === item.sheetRowKey
      ) ??
      unpaidSheetLogs.find(
        (l) =>
          !matchedUnpaidIds.has(l.id) &&
          isSameNoteAndMember(l, member.id, item.note)
      ) ??
      (!item.note
        ? unpaidSheetLogs.find(
            (l) =>
              !matchedUnpaidIds.has(l.id) &&
              l.member_id === member.id &&
              !l.note &&
              getSheetRowRowIndexKey(l.sheet_row_key) === item.rowIndex
          )
        : undefined);

    if (matchedUnpaid) {
      matchedUnpaidIds.add(matchedUnpaid.id);
      const nextBatchDate = item.batchDate ?? null;
      const prevBatchDate = matchedUnpaid.batch_date ?? null;
      const amountChanged = matchedUnpaid.delta_amount !== item.amount;
      const changed =
        amountChanged ||
        (matchedUnpaid.note ?? null) !== (item.note ?? null) ||
        prevBatchDate !== nextBatchDate ||
        matchedUnpaid.sheet_row_key !== item.sheetRowKey;

      if (changed) {
        unpaidUpdates.push({
          oldLog: matchedUnpaid,
          nextAmount: item.amount,
          nextNote: item.note,
          nextBatchDate,
          nextSheetRowKey: item.sheetRowKey,
          amountChanged,
        });
      }
      continue;
    }

    // 2c. Dòng mới hoàn toàn từ Sheet
    newLogs.push({
      id: crypto.randomUUID(),
      fund_id: fundId,
      member_id: member.id,
      delta_amount: item.amount,
      note: item.note,
      batch_date: item.batchDate ?? null,
      sheet_row_key: item.sheetRowKey,
      paid_submission_id: null,
      deleted_at: null,
      created_at: syncedAt,
    });
  }

  // Các đợt từ Sheet chưa trả nhưng KHÔNG còn trong Sheet mới -> xóa mềm để thay thế hoàn toàn
  const removedLogs = unpaidSheetLogs.filter((l) => !matchedUnpaidIds.has(l.id));
  const removedIdSet = new Set(removedLogs.map((l) => l.id));

  // Tính lại tổng nợ chuẩn xác theo toàn bộ log active sau khi thay thế
  const updatedById = new Map(unpaidUpdates.map((u) => [u.oldLog.id, u]));
  const totalByMemberId = new Map<string, number>();
  for (const log of allActiveLogs) {
    if (removedIdSet.has(log.id)) continue;
    const upd = updatedById.get(log.id);
    const amount = upd ? upd.nextAmount : log.delta_amount;
    totalByMemberId.set(
      log.member_id,
      (totalByMemberId.get(log.member_id) ?? 0) + amount
    );
  }
  for (const nl of newLogs) {
    totalByMemberId.set(
      nl.member_id,
      (totalByMemberId.get(nl.member_id) ?? 0) + nl.delta_amount
    );
  }

  const memberTotalPatches: Array<{ memberId: string; totalDebt: number }> = [];
  for (const m of activeMembers) {
    const computedDebt = Math.max(0, totalByMemberId.get(m.id) ?? 0);
    if (m.total_debt !== computedDebt) {
      memberTotalPatches.push({ memberId: m.id, totalDebt: computedDebt });
    }
  }

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();

    for (const bf of dateBackfillsOnPaid) {
      await supabase
        .from("capital_debt_logs")
        .update({ batch_date: bf.batchDate })
        .eq("id", bf.id)
        .eq("fund_id", fundId);
    }

    for (const upd of unpaidUpdates) {
      await supabase
        .from("capital_debt_logs")
        .update({
          delta_amount: upd.nextAmount,
          note: upd.nextNote,
          batch_date: upd.nextBatchDate,
          sheet_row_key: upd.nextSheetRowKey,
        })
        .eq("id", upd.oldLog.id)
        .eq("fund_id", fundId);
    }

    if (removedLogs.length > 0) {
      await supabase
        .from("capital_debt_logs")
        .update({ deleted_at: syncedAt })
        .in(
          "id",
          removedLogs.map((l) => l.id)
        )
        .eq("fund_id", fundId);
    }

    if (newLogs.length > 0) {
      const { error: logErr } = await supabase
        .from("capital_debt_logs")
        .insert(newLogs);
      if (logErr) {
        throw new Error(`Không thể lưu đợt nợ từ Sheet: ${logErr.message}`);
      }
    }

    for (const patch of memberTotalPatches) {
      await supabase
        .from("capital_members")
        .update({ total_debt: patch.totalDebt })
        .eq("id", patch.memberId)
        .eq("fund_id", fundId);
    }

    await supabase
      .from("funds")
      .update({ sheet_last_synced_at: syncedAt })
      .eq("id", fundId);
  } else {
    await withLocalLock(async () => {
      const db = await readLocalDb();
      const paidBfMap = new Map(
        dateBackfillsOnPaid.map((bf) => [bf.id, bf.batchDate])
      );
      const patchMap = new Map(
        memberTotalPatches.map((p) => [p.memberId, p.totalDebt])
      );

      db.capitalDebtLogs = db.capitalDebtLogs.map((l) => {
        if (l.fund_id !== fundId) return l;
        if (removedIdSet.has(l.id)) {
          return { ...l, deleted_at: syncedAt };
        }
        const paidDate = paidBfMap.get(l.id);
        if (paidDate) {
          return { ...l, batch_date: paidDate };
        }
        const upd = updatedById.get(l.id);
        if (upd) {
          return {
            ...l,
            delta_amount: upd.nextAmount,
            note: upd.nextNote,
            batch_date: upd.nextBatchDate,
            sheet_row_key: upd.nextSheetRowKey,
          };
        }
        return l;
      });

      if (newLogs.length > 0) {
        db.capitalDebtLogs.push(...newLogs);
      }

      db.capitalMembers = db.capitalMembers.map((m) => {
        const nextDebt = patchMap.get(m.id);
        return nextDebt !== undefined ? { ...m, total_debt: nextDebt } : m;
      });

      const fIdx = db.funds.findIndex((f) => f.id === fundId);
      if (fIdx !== -1) {
        db.funds[fIdx] = { ...db.funds[fIdx], sheet_last_synced_at: syncedAt };
      }
      await writeLocalDb(db);
    });
  }

  const changedAmountUpdates = unpaidUpdates.filter((u) => u.amountChanged);
  const meaningfulChanges =
    memberSync.added.length > 0 ||
    memberSync.updatedEmails > 0 ||
    newLogs.length > 0 ||
    changedAmountUpdates.length > 0 ||
    removedLogs.length > 0;

  if (meaningfulChanges) {
    if (options?.isInitialSync) {
      await appendFundAuditLog({
        fund_id: fundId,
        action: "sync_sheet",
        detail: `Đồng bộ Google Sheet lần đầu: +${memberSync.added.length} người, +${newLogs.length} đợt nợ`,
      });
    } else if (options?.isConfigChange) {
      await appendFundAuditLog({
        fund_id: fundId,
        action: "sync_sheet",
        detail: `Cập nhật cấu hình Sheet: +${newLogs.length} đợt mới, ${changedAmountUpdates.length} đợt sửa tiền, -${removedLogs.length} đợt cũ`,
      });
    } else {
      const detailedLogs: FundAuditLogInput[] = [];
      for (const added of memberSync.added) {
        detailedLogs.push({
          fund_id: fundId,
          action: "add_member",
          target_name: added.name,
          detail: "Thêm từ Google Sheet",
        });
      }
      for (const upd of memberSync.updatedEmailTargets) {
        detailedLogs.push({
          fund_id: fundId,
          action: "update_member_email",
          target_name: upd.name,
          detail: `Cập nhật Gmail từ Sheet: ${upd.email}`,
        });
      }
      for (const upd of changedAmountUpdates) {
        const memberName = memberById.get(upd.oldLog.member_id)?.name ?? null;
        const diff = upd.nextAmount - upd.oldLog.delta_amount;
        const detailParts = [
          "Từ Sheet · Cập nhật",
          upd.nextBatchDate ? formatBatchDateVN(upd.nextBatchDate) : null,
          upd.nextNote,
          `${formatVND(upd.oldLog.delta_amount)} → ${formatVND(upd.nextAmount)}`,
        ].filter(Boolean);
        detailedLogs.push({
          fund_id: fundId,
          action: "adjust_debt",
          target_name: memberName,
          amount: diff,
          detail: detailParts.join(" · "),
        });
      }
      for (const rem of removedLogs) {
        const memberName = memberById.get(rem.member_id)?.name ?? null;
        const detailParts = [
          "Từ Sheet · Gỡ đợt không còn trên trang tính",
          rem.note,
        ].filter(Boolean);
        detailedLogs.push({
          fund_id: fundId,
          action: "undo_debt",
          target_name: memberName,
          amount: -rem.delta_amount,
          detail: detailParts.join(" · "),
        });
      }
      for (const log of newLogs) {
        const memberName = memberById.get(log.member_id)?.name ?? null;
        const detailParts = [
          "Từ Sheet",
          log.batch_date ? formatBatchDateVN(log.batch_date) : null,
          log.note,
        ].filter(Boolean);
        detailedLogs.push({
          fund_id: fundId,
          action: "adjust_debt",
          target_name: memberName,
          amount: log.delta_amount,
          detail: detailParts.join(" · "),
        });
      }
      await appendFundAuditLogsBatch(detailedLogs);
    }
  }

  return {
    addedMembers: memberSync.added.length,
    addedBatches: newLogs.length,
    updatedBatches: changedAmountUpdates.length,
    removedBatches: removedLogs.length,
    updatedEmails: memberSync.updatedEmails,
    syncedAt,
  };
}

export async function syncAllDueGoogleSheets(
  maxAgeMs = 6 * 3600 * 1000
): Promise<{ checked: number; synced: number; failed: number }> {
  let targetFunds: Fund[] = [];

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from("funds")
      .select("*")
      .eq("mode", "capital")
      .not("sheet_url", "is", null);
    targetFunds = (data ?? []) as Fund[];
  } else {
    const db = await readLocalDb();
    targetFunds = db.funds.filter((f) => f.mode === "capital" && Boolean(f.sheet_url));
  }

  let synced = 0;
  let failed = 0;
  const nowMs = Date.now();

  for (const fund of targetFunds) {
    if (!fund.sheet_url || !fund.sheet_config) continue;
    const lastMs = fund.sheet_last_synced_at
      ? Date.parse(fund.sheet_last_synced_at)
      : 0;
    if (maxAgeMs > 0 && lastMs && nowMs - lastMs < maxAgeMs) continue;

    try {
      await syncFundFromGoogleSheet(fund.id);
      synced += 1;
    } catch (err) {
      failed += 1;
      console.error(`[syncAllDueGoogleSheets] fund ${fund.slug} error:`, err);
    }
  }

  return { checked: targetFunds.length, synced, failed };
}

// ---------------------------------------------------------------------------
// Quản trị viên (đăng nhập Google TÙY CHỌN) — chỉ dùng khi đã cấu hình Supabase
// ---------------------------------------------------------------------------

function requireSupabaseForAdmins(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error("Tính năng tài khoản cần kết nối Supabase.");
  }
  return getSupabaseAdmin();
}

export async function listFundAdmins(fundId: string): Promise<FundAdmin[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("fund_admins")
    .select("*")
    .eq("fund_id", fundId)
    .order("created_at", { ascending: true });
  if (error || !data) return [];
  return data as FundAdmin[];
}

export async function getFundAdminRole(
  fundId: string,
  email: string
): Promise<FundAdminRole | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("fund_admins")
    .select("role")
    .eq("fund_id", fundId)
    .eq("email", email.trim().toLowerCase())
    .maybeSingle();
  return (data?.role as FundAdminRole | undefined) ?? null;
}

export async function addFundAdmin(
  fundId: string,
  email: string,
  role: FundAdminRole,
  addedBy: string | null
): Promise<FundAdmin> {
  const supabase = requireSupabaseForAdmins();
  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await supabase
    .from("fund_admins")
    .upsert(
      { fund_id: fundId, email: cleanEmail, role, added_by: addedBy },
      { onConflict: "fund_id,email", ignoreDuplicates: true }
    )
    .select()
    .maybeSingle();
  if (error) {
    throw new Error(`Không thể thêm quản trị viên: ${error.message}`);
  }
  if (data) return data as FundAdmin;
  const existing = await listFundAdmins(fundId);
  const found = existing.find((a) => a.email === cleanEmail);
  if (!found) throw new Error("Không thể thêm quản trị viên.");
  return found;
}

export async function removeFundAdmin(
  fundId: string,
  email: string
): Promise<boolean> {
  const supabase = requireSupabaseForAdmins();
  const { error } = await supabase
    .from("fund_admins")
    .delete()
    .eq("fund_id", fundId)
    .eq("email", email.trim().toLowerCase())
    .neq("role", "owner");
  return !error;
}

export interface MyFundSummary {
  slug: string;
  title: string;
  mode: FundMode;
  created_at: string;
  role: FundAdminRole;
  admin_token: string;
}

export async function listFundsForEmail(
  email: string
): Promise<MyFundSummary[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabaseAdmin();
  const { data: rows } = await supabase
    .from("fund_admins")
    .select("fund_id, role")
    .eq("email", email.trim().toLowerCase());
  if (!rows || rows.length === 0) return [];

  const roleByFund = new Map<string, FundAdminRole>(
    rows.map((r) => [r.fund_id as string, r.role as FundAdminRole])
  );
  const { data: funds } = await supabase
    .from("funds")
    .select("id, slug, title, mode, created_at, admin_token")
    .in("id", Array.from(roleByFund.keys()))
    .order("created_at", { ascending: false });

  return (funds ?? []).map((f) => ({
    slug: f.slug as string,
    title: f.title as string,
    mode: ((f.mode as FundMode) ?? "fixed") as FundMode,
    created_at: f.created_at as string,
    role: roleByFund.get(f.id as string) ?? "admin",
    admin_token: f.admin_token as string,
  }));
}

/** Đổi mã bí mật của link quản trị (dùng khi gỡ quyền một quản trị viên). */
export async function rotateFundAdminToken(fundId: string): Promise<string> {
  const supabase = requireSupabaseForAdmins();
  const newToken = generateAdminToken();
  const { error } = await supabase
    .from("funds")
    .update({ admin_token: newToken })
    .eq("id", fundId);
  if (error) {
    throw new Error(`Không thể đổi mã link quản trị: ${error.message}`);
  }
  return newToken;
}
