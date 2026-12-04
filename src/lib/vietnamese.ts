/**
 * Extracts the last space-separated token from a Vietnamese full name.
 * Example: "Nguyễn Văn An" -> "An"
 */
export function getVietnameseLastName(fullName: string): string {
  const cleaned = fullName.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  const parts = cleaned.split(" ");
  return parts[parts.length - 1] ?? "";
}

/**
 * Sorts items alphabetically (A-Z) by Vietnamese last name,
 * falling back to the full name as a tie-breaker.
 */
export function sortByVietnameseLastName<T>(
  items: T[],
  getName: (item: T) => string
): T[] {
  return [...items].sort((a, b) => {
    const fullA = getName(a).trim();
    const fullB = getName(b).trim();
    const lastA = getVietnameseLastName(fullA);
    const lastB = getVietnameseLastName(fullB);

    const lastCmp = lastA.localeCompare(lastB, "vi", { sensitivity: "base" });
    if (lastCmp !== 0) return lastCmp;

    return fullA.localeCompare(fullB, "vi", { sensitivity: "base" });
  });
}

/**
 * Formats an integer amount into Vietnamese Dong, e.g. 50000 -> "50.000đ".
 */
export function formatVND(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${new Intl.NumberFormat("vi-VN").format(safe)}đ`;
}

/**
 * Formats an ISO timestamp into Vietnamese time + date (Asia/Ho_Chi_Minh),
 * e.g. "20:45 · 28/11/2026".
 */
export function formatDateTimeVN(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const timePart = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  const datePart = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
  return `${timePart} · ${datePart}`;
}

/**
 * Đổi ngày chuẩn ISO (YYYY-MM-DD) sang định dạng Việt Nam DD/MM/YYYY.
 */
export function formatBatchDateVN(batchDate: string): string {
  const m = batchDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return batchDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Lấy ngày hiện tại dạng YYYY-MM-DD theo múi giờ Việt Nam (Asia/Ho_Chi_Minh).
 */
export function getTodayDateKeyVN(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Trừ số ngày từ 1 date key YYYY-MM-DD, trả về YYYY-MM-DD.
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  const utcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays);
  const d = new Date(utcMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Lấy ngày chuẩn YYYY-MM-DD của 1 đợt nợ (ưu tiên batch_date, fallback sang created_at theo giờ VN).
 */
export function getBatchDateKey(item: {
  batch_date?: string | null;
  created_at: string;
}): string | null {
  if (item.batch_date && /^\d{4}-\d{2}-\d{2}$/.test(item.batch_date.trim())) {
    return item.batch_date.trim();
  }
  const created = new Date(item.created_at);
  if (Number.isNaN(created.getTime())) return null;
  return getTodayDateKeyVN(created);
}

/**
 * Tính số ngày đã trôi qua kể từ ngày vận đơn (chỉ tính cho đơn nợ dương chưa trả đủ).
 */
export function getBatchOverdueDays(
  item: {
    batch_date?: string | null;
    created_at: string;
    delta_amount: number;
    paid_submission_id: string | null;
  },
  todayKey: string = getTodayDateKeyVN()
): number {
  if (item.delta_amount <= 0 || item.paid_submission_id) return 0;
  const batchKey = getBatchDateKey(item);
  if (!batchKey) return 0;

  const parseUtcDay = (key: string) => {
    const m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };

  const batchMs = parseUtcDay(batchKey);
  const todayMs = parseUtcDay(todayKey);
  if (Number.isNaN(batchMs) || Number.isNaN(todayMs)) return 0;

  const diffDays = Math.floor((todayMs - batchMs) / (24 * 60 * 60 * 1000));
  return Math.max(0, diffDays);
}

/**
 * Lấy mốc timestamp (ms) phục vụ sắp xếp đợt thu từ ngày xa nhất tới gần nhất.
 * Ưu tiên batch_date (múi giờ +07:00), fallback sang created_at.
 */
export function compareDebtBatchesAsc(
  a: { batch_date?: string | null; created_at: string },
  b: { batch_date?: string | null; created_at: string }
): number {
  const getPrimaryMs = (item: { batch_date?: string | null; created_at: string }) => {
    if (item.batch_date && /^\d{4}-\d{2}-\d{2}$/.test(item.batch_date)) {
      const parsed = Date.parse(`${item.batch_date}T00:00:00+07:00`);
      if (!Number.isNaN(parsed)) return parsed;
    }
    const createdMs = Date.parse(item.created_at);
    return Number.isNaN(createdMs) ? 0 : createdMs;
  };

  const diff = getPrimaryMs(a) - getPrimaryMs(b);
  if (diff !== 0) return diff;

  const createdDiff = Date.parse(a.created_at) - Date.parse(b.created_at);
  return Number.isNaN(createdDiff) ? 0 : createdDiff;
}

/**
 * Formats elapsed seconds since fund creation into concise Vietnamese copy.
 */
export function formatElapsedSinceCreation(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) return "vừa xong";

  const totalMinutes = Math.floor(safe / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} phút sau`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0
      ? `${totalHours} giờ ${remMinutes} phút sau`
      : `${totalHours} giờ sau`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0
    ? `${days} ngày ${remHours} giờ sau`
    : `${days} ngày sau`;
}

/**
 * Normalizes a Vietnamese name for loose comparison (lowercase, stripped accents).
 */
export function normalizeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ");
}

/**
 * Parses a raw member list (newline or comma separated), removing bullets/numbering.
 */
export function parseMemberList(raw: string): string[] {
  if (!raw.trim()) return [];
  const tokens = raw
    .split(/[\n,;]+/)
    .map((line) =>
      line
        .replace(/^\s*(\d+[.)\-\s]+|[-*•]\s+)/, "")
        .trim()
        .replace(/\s+/g, " ")
    )
    .filter(Boolean);

  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of tokens) {
    const key = normalizeName(name);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(name);
    }
  }
  return result;
}

/**
 * Tách danh sách tên người nộp từ trường payer_name của 1 lượt nộp
 * (hỗ trợ 1 người hoặc nhiều người nộp gộp cách nhau bằng dấu phẩy / chấm phẩy),
 * tự loại bỏ trùng lặp theo tên chuẩn hóa.
 */
export function splitSubmissionPayers(payerName: string): string[] {
  const cleaned = payerName.trim();
  if (!cleaned) return [];

  const parts = cleaned
    .split(/[,;]+/)
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter(Boolean);

  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of parts) {
    const key = normalizeName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

/**
 * Đếm tổng số người đã nộp từ danh sách các lượt nộp (lượt nộp gộp nhiều người được tính đủ theo số người).
 */
export function countPaidPeople(
  submissions: Array<{ payer_name: string }>
): number {
  let total = 0;
  for (const sub of submissions) {
    const names = splitSubmissionPayers(sub.payer_name);
    if (names.length > 0) {
      total += names.length;
    } else if (sub.payer_name.trim()) {
      total += 1;
    }
  }
  return total;
}

/**
 * Computes members from expectedMembers who have not yet submitted,
 * sorted A-Z by Vietnamese last name.
 */
export function computeUnpaidMembers(
  expectedMembers: string[],
  submissions: Array<{ payer_name: string }>
): string[] {
  if (!expectedMembers.length) return [];

  const paidNormalized = new Set(
    submissions.flatMap((s) =>
      splitSubmissionPayers(s.payer_name).map((n) => normalizeName(n))
    )
  );

  const unpaid = expectedMembers.filter((member) => {
    const normMember = normalizeName(member);
    if (!normMember) return false;
    return !paidNormalized.has(normMember);
  });

  return sortByVietnameseLastName(unpaid, (name) => name);
}

/**
 * Tách danh sách tên kèm email tùy chọn từ text nhập tay,
 * hỗ trợ dạng "Nguyễn Văn An - an@gmail.com" hoặc "Nguyễn Văn An <an@gmail.com>".
 */
export function parseMemberContactsList(
  raw: string
): Array<{ name: string; email: string | null }> {
  if (!raw.trim()) return [];
  const lines = raw
    .split(/[\n;]+/)
    .map((line) =>
      line
        .replace(/^\s*(\d+[.)\-\s]+|[-*•]\s+)/, "")
        .trim()
        .replace(/\s+/g, " ")
    )
    .filter(Boolean);

  const seen = new Set<string>();
  const result: Array<{ name: string; email: string | null }> = [];

  for (const line of lines) {
    const emailMatch = line.match(
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
    );
    const email = emailMatch ? emailMatch[0].toLowerCase() : null;
    const namePart = (emailMatch ? line.replace(emailMatch[0], " ") : line)
      .replace(/[<>()\[\]|,\-:]+$/g, "")
      .replace(/^[-–—|,\s]+|[-–—|,\s]+$/g, "")
      .replace(/\s+[-–—|]\s*$/, "")
      .trim()
      .replace(/\s+/g, " ");

    const key = normalizeName(namePart);
    if (!namePart || !key) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ name: namePart, email });
  }

  return result;
}
