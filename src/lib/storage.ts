import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isProofExpired, PROOF_RETENTION_MS } from "@/lib/retention";
import type {
  AiStatus,
  Fund,
  PublicFund,
  PublicSubmission,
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
      funds: Array.isArray(parsed.funds) ? parsed.funds : [],
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
    };
  } catch {
    return { funds: [], submissions: [] };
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
  return rest;
}

export function toPublicSubmission(sub: Submission): PublicSubmission {
  const { proof_image_path: _ignored, ...rest } = sub;
  void _ignored;
  return rest;
}

export interface CreateFundInput {
  title: string;
  description: string | null;
  amount_per_person: number;
  target_people: number;
  expected_members: string[];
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
      amount_per_person: input.amount_per_person,
      target_people: input.target_people,
      qr_image_url,
      qr_recipient_name: input.qr_recipient_name,
      qr_account_number: input.qr_account_number,
      qr_bank_name: input.qr_bank_name,
      expected_members: input.expected_members,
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

    return data as Fund;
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
    amount_per_person: input.amount_per_person,
    target_people: input.target_people,
    qr_image_url,
    qr_recipient_name: input.qr_recipient_name,
    qr_account_number: input.qr_account_number,
    qr_bank_name: input.qr_bank_name,
    expected_members: input.expected_members,
    created_at,
  };

  return withLocalLock(async () => {
    const db = await readLocalDb();
    db.funds.push(record);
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
    return data as Fund;
  }

  const db = await readLocalDb();
  return db.funds.find((f) => f.slug === slug) ?? null;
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
      .order("created_at", { ascending: true });
    if (error || !data) return [];
    return data as Submission[];
  }

  const db = await readLocalDb();
  return db.submissions.filter((s) => s.fund_id === fundId);
}

export async function getSubmissionById(
  fundId: string,
  submissionId: string
): Promise<Submission | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("submissions")
      .select("*")
      .eq("fund_id", fundId)
      .eq("id", submissionId)
      .maybeSingle();
    if (error || !data) return null;
    return data as Submission;
  }

  const db = await readLocalDb();
  return (
    db.submissions.find(
      (s) => s.fund_id === fundId && s.id === submissionId
    ) ?? null
  );
}

export interface CreateSubmissionInput {
  fund_id: string;
  fundSlug: string;
  payer_name: string;
  amount_paid: number;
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

    const record: Submission = {
      id,
      fund_id: input.fund_id,
      payer_name: input.payer_name,
      amount_paid: input.amount_paid,
      proof_image_path: proofPath,
      ai_status: input.ai_status,
      ai_note: input.ai_note,
      ai_extracted_amount: input.ai_extracted_amount,
      ai_extracted_recipient: input.ai_extracted_recipient,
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

    return data as Submission;
  }

  // Local fallback mode
  const localProofName = `${input.fundSlug}_${id}.${ext}`;
  await ensureLocalDirs();
  await fs.writeFile(
    path.join(LOCAL_PROOF_DIR, localProofName),
    input.proofBuffer
  );

  const record: Submission = {
    id,
    fund_id: input.fund_id,
    payer_name: input.payer_name,
    amount_paid: input.amount_paid,
    proof_image_path: localProofName,
    ai_status: input.ai_status,
    ai_note: input.ai_note,
    ai_extracted_amount: input.ai_extracted_amount,
    ai_extracted_recipient: input.ai_extracted_recipient,
    submitted_after_seconds: input.submitted_after_seconds,
    created_at,
  };

  return withLocalLock(async () => {
    const db = await readLocalDb();
    db.submissions.push(record);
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
): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const existing = await getSubmissionById(fundId, submissionId);
    if (!existing) return false;

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("submissions")
      .delete()
      .eq("fund_id", fundId)
      .eq("id", submissionId);

    if (error) return false;

    if (existing.proof_image_path) {
      await supabase.storage
        .from(PROOF_BUCKET)
        .remove([existing.proof_image_path])
        .catch(() => undefined);
    }

    return true;
  }

  return withLocalLock(async () => {
    const db = await readLocalDb();
    const idx = db.submissions.findIndex(
      (s) => s.fund_id === fundId && s.id === submissionId
    );
    if (idx === -1) return false;

    const [removed] = db.submissions.splice(idx, 1);
    await writeLocalDb(db);

    if (removed.proof_image_path) {
      const safeName = path.basename(removed.proof_image_path);
      await fs
        .unlink(path.join(LOCAL_PROOF_DIR, safeName))
        .catch(() => undefined);
    }

    return true;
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
