import { normalizeName } from "@/lib/vietnamese";
import type { SheetColumnConfig, SheetDateFormat } from "@/types/fund";

export function getSpreadsheetColumnLabel(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let label = "";
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return `Cột ${label}`;
}

export interface ParsedSheetUrl {
  spreadsheetId: string;
  gid: string;
  csvUrl: string;
}

export interface SheetExtractedRow {
  rowIndex: number;
  name: string;
  email: string | null;
  amount: number;
  note: string | null;
  batchDate: string | null;
  sheetRowKey: string;
}

/**
 * Tách spreadsheetId và gid từ link Google Sheets bất kỳ.
 */
export function parseGoogleSheetUrl(rawUrl: string): ParsedSheetUrl | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (!url.hostname.includes("docs.google.com")) return null;
  const idMatch = url.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!idMatch?.[1]) return null;

  const spreadsheetId = idMatch[1];
  const gidFromQuery = url.searchParams.get("gid");
  const gidFromHash = url.hash.match(/gid=(\d+)/)?.[1] ?? null;
  const gid = gidFromQuery || gidFromHash || "0";

  return {
    spreadsheetId,
    gid,
    csvUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${encodeURIComponent(
      gid
    )}`,
  };
}

/**
 * Parser CSV chuẩn RFC-4180 xử lý đúng dấu ngoặc kép, dấu phẩy và xuống dòng trong ô.
 */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") i += 1;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

export async function fetchAndParseGoogleSheet(
  rawUrl: string
): Promise<{ rows: string[][]; csvUrl: string }> {
  const parsed = parseGoogleSheetUrl(rawUrl);
  if (!parsed) {
    throw new Error(
      "Link Google Sheet không hợp lệ. Vui lòng dán link dạng docs.google.com/spreadsheets/d/..."
    );
  }

  const res = await fetch(parsed.csvUrl, {
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(12000),
    headers: {
      Accept: "text/csv,text/plain;q=0.9,*/*;q=0.8",
    },
  });

  if (!res.ok) {
    throw new Error(
      "Không thể truy cập Google Sheet. Hãy bật Chia sẻ -> Ai có đường liên kết đều xem được."
    );
  }

  const text = await res.text();
  const head = text.trimStart().slice(0, 80).toLowerCase();
  if (head.startsWith("<!doctype") || head.startsWith("<html")) {
    throw new Error(
      "Google Sheet đang bị khóa riêng tư. Vui lòng bật quyền Ai có đường liên kết đều xem được."
    );
  }

  const rows = parseCsv(text);
  if (rows.length < 2) {
    throw new Error("Google Sheet chưa có dữ liệu hoặc thiếu dòng tiêu đề.");
  }

  return { rows, csvUrl: parsed.csvUrl };
}

/**
 * Chuyển chuỗi tiền tệ trong Sheet ("250.000đ", "250,000", "250k") thành số nguyên VND.
 */
export function parseSheetAmount(raw: string): number {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return 0;

  if (/^\d+([.,]\d+)?\s*k$/.test(cleaned)) {
    const num = Number(cleaned.replace(/k$/, "").replace(",", ".").trim());
    return Number.isFinite(num) && num > 0 ? Math.round(num * 1000) : 0;
  }

  // Bỏ phần thập phân .00 hoặc ,00 ở cuối nếu có
  const withoutTrailingCents = cleaned.replace(/([.,]00)\s*(đ|vnd|d)?$/i, "");
  const digits = withoutTrailingCents.replace(/[^\d]/g, "");
  if (!digits) return 0;
  const val = Number(digits);
  return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
}

function formatValidIsoDate(
  year: number,
  month: number,
  day: number
): string | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 2000 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(
    2,
    "0"
  )}`;
}

/**
 * Tự động nhận diện thứ tự ngày trong 1 cột của Google Sheet (DD/MM hay MM/DD).
 * Nếu thấy nhiều ô có số thứ 2 > 12 (vd 11/18/2026), chọn "mdy". Mặc định "dmy".
 */
export function detectColumnDateOrder(values: string[]): "dmy" | "mdy" {
  let dmyHits = 0;
  let mdyHits = 0;

  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const dateToken = trimmed.split(/[\sT]+/)[0] ?? "";
    if (!dateToken || /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(dateToken)) {
      continue;
    }
    const m = dateToken.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.]\d{2,4})?$/);
    if (!m) continue;
    const p1 = Number(m[1]);
    const p2 = Number(m[2]);
    if (p2 > 12 && p2 <= 31 && p1 >= 1 && p1 <= 12) {
      mdyHits += 1;
    } else if (p1 > 12 && p1 <= 31 && p2 >= 1 && p2 <= 12) {
      dmyHits += 1;
    }
  }

  return mdyHits > dmyHits ? "mdy" : "dmy";
}

/**
 * Chuẩn hóa ngày từ Google Sheet theo thứ tự chỉ định ("dmy" hoặc "mdy")
 * sang YYYY-MM-DD để lưu trữ và sắp xếp chính xác.
 */
export function parseSheetDate(
  raw: string,
  order: "dmy" | "mdy" = "dmy"
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Tách phần ngày nếu ô có kèm giờ (vd "11/18/2026 14:30" hoặc "2026-11-18T14:30:00Z")
  const dateToken = trimmed.split(/[\sT]+/)[0] ?? "";
  if (!dateToken) return null;

  const isoMatch = dateToken.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    return formatValidIsoDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3])
    );
  }

  const pairMatch = dateToken.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (pairMatch) {
    const p1 = Number(pairMatch[1]);
    const p2 = Number(pairMatch[2]);
    const rawYear = Number(pairMatch[3]);
    const year = pairMatch[3].length === 2 ? 2000 + rawYear : rawYear;

    if (order === "mdy") {
      return (
        formatValidIsoDate(year, p1, p2) ??
        formatValidIsoDate(year, p2, p1)
      );
    }
    return (
      formatValidIsoDate(year, p2, p1) ??
      formatValidIsoDate(year, p1, p2)
    );
  }

  const shortMatch = dateToken.match(/^(\d{1,2})[-/.](\d{1,2})$/);
  if (shortMatch) {
    const p1 = Number(shortMatch[1]);
    const p2 = Number(shortMatch[2]);
    const currentYear = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
      }).format(new Date())
    );
    if (order === "mdy") {
      return (
        formatValidIsoDate(currentYear, p1, p2) ??
        formatValidIsoDate(currentYear, p2, p1)
      );
    }
    return (
      formatValidIsoDate(currentYear, p2, p1) ??
      formatValidIsoDate(currentYear, p1, p2)
    );
  }

  return null;
}

export function parseVietnameseSheetDate(raw: string): string | null {
  return parseSheetDate(raw, "dmy");
}

function isValidEmailLike(value: string): string | null {
  const trimmed = value.trim();
  const match = trimmed.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].toLowerCase() : null;
}

export function resolveSheetDateOrder(
  rows: string[][],
  config: SheetColumnConfig
): "dmy" | "mdy" {
  const fmt: SheetDateFormat = config.dateFormat ?? "auto";
  if (fmt === "dmy" || fmt === "mdy") return fmt;
  if (config.dateCol === undefined || config.dateCol === null || config.dateCol < 0) {
    return "dmy";
  }
  const startRow = Math.max(0, config.headerRow + 1);
  const colValues = rows
    .slice(startRow)
    .map((r) => r?.[config.dateCol as number] ?? "");
  return detectColumnDateOrder(colValues);
}

export function detectSheetConfig(rows: string[][]): {
  config: SheetColumnConfig;
  headers: string[];
  columnCount: number;
  sampleRows: string[][];
} {
  // Tìm dòng dữ liệu đầu tiên: ưu tiên dòng có email hoặc có cả ngày + số tiền >= 1000
  let firstDataRow = -1;
  for (let i = 0; i < Math.min(18, rows.length); i++) {
    const row = rows[i] ?? [];
    const hasEmail = row.some((c) => Boolean(isValidEmailLike(c ?? "")));
    if (hasEmail) {
      firstDataRow = i;
      break;
    }
    const hasDate = row.some((c) => Boolean(parseSheetDate(c ?? "", "dmy")));
    const hasBigAmount = row.some((c) => parseSheetAmount(c ?? "") >= 1000);
    if (hasDate && hasBigAmount) {
      firstDataRow = i;
      break;
    }
  }

  let headerRow = 0;
  let headerScanStart = 0;
  if (firstDataRow > 0) {
    headerRow = firstDataRow - 1;
    headerScanStart = Math.max(0, firstDataRow - 3);
  } else {
    for (let i = 0; i < Math.min(6, rows.length); i++) {
      const nonEmpty = (rows[i] ?? []).filter((c) => c.trim() !== "");
      if (nonEmpty.length >= 2) {
        headerRow = i;
        headerScanStart = i;
        break;
      }
    }
  }

  const columnCount = Math.max(
    1,
    ...rows.slice(0, Math.min(25, rows.length)).map((r) => r.length)
  );
  const headers = Array.from({ length: columnCount }, (_, colIdx) => {
    const parts: string[] = [];
    for (let r = headerScanStart; r <= headerRow; r++) {
      const cell = (rows[r]?.[colIdx] ?? "").trim();
      if (cell && !parts.includes(cell)) parts.push(cell);
    }
    return parts.join(" · ");
  });
  const sampleRows = rows.slice(headerRow + 1, headerRow + 8);

  let nameCol: number | null = null;
  let amountCol: number | null = null;
  let primaryAmountScore = -1;
  let noteCol: number | null = null;
  let emailCol: number | null = null;
  let dateCol: number | null = null;

  headers.forEach((rawHeader, idx) => {
    const h = normalizeName(rawHeader);
    if (!h) return;

    if (
      emailCol === null &&
      (h.includes("email") || h.includes("gmail") || h === "mail")
    ) {
      emailCol = idx;
      return;
    }
    if (
      dateCol === null &&
      (h.includes("ngay") ||
        h.includes("thoi gian") ||
        h === "date" ||
        h.includes("created"))
    ) {
      dateCol = idx;
      return;
    }
    if (
      nameCol === null &&
      (h.includes("ho ten") ||
        h.includes("ho va ten") ||
        h.includes("ten") ||
        h.includes("ctv") ||
        h.includes("nguoi") ||
        h.includes("khach") ||
        h === "name")
    ) {
      nameCol = idx;
      return;
    }
    if (
      noteCol === null &&
      (h.includes("van don") ||
        h.includes("ma don") ||
        h.includes("don hang") ||
        h.includes("ghi chu") ||
        h.includes("san pham") ||
        h.includes("lo hang") ||
        h.includes("note") ||
        h.includes("code") ||
        h.includes("order"))
    ) {
      noteCol = idx;
      return;
    }

    // Ưu tiên Thành tiền / Tổng vốn / Số tiền hơn cột Giá vốn từng món
    let score = -1;
    if (h.includes("thanh tien") || h.includes("so tien") || h.includes("tong von")) {
      score = 3;
    } else if (
      h.includes("tien von") ||
      h.includes("tong") ||
      h.includes("con no") ||
      h.includes("amount") ||
      h === "tien"
    ) {
      score = 2;
    } else if (h.includes("von") || h.includes("gia") || h.includes("no")) {
      score = 1;
    }
    if (score > primaryAmountScore) {
      primaryAmountScore = score;
      amountCol = idx;
    }
  });

  // Fallback dựa theo dữ liệu mẫu nếu thiếu cột
  if (emailCol === null) {
    for (let c = 0; c < columnCount; c++) {
      if (sampleRows.some((r) => isValidEmailLike(r[c] ?? ""))) {
        emailCol = c;
        break;
      }
    }
  }
  if (dateCol === null) {
    for (let c = 0; c < columnCount; c++) {
      if (c === emailCol || c === nameCol || c === noteCol || c === amountCol) {
        continue;
      }
      if (sampleRows.some((r) => Boolean(parseSheetDate(r[c] ?? "", "dmy")))) {
        dateCol = c;
        break;
      }
    }
  }
  if (amountCol === null) {
    for (let c = 0; c < columnCount; c++) {
      if (c === emailCol || c === nameCol || c === dateCol) continue;
      const numericHits = sampleRows.filter(
        (r) => parseSheetAmount(r[c] ?? "") >= 1000
      ).length;
      if (numericHits > 0) {
        amountCol = c;
        break;
      }
    }
  }
  if (nameCol === null) {
    for (let c = 0; c < columnCount; c++) {
      if (c === emailCol || c === amountCol || c === noteCol || c === dateCol) {
        continue;
      }
      const h = normalizeName(headers[c] ?? "");
      if (h === "stt" || h === "#") continue;
      if (sampleRows.some((r) => (r[c] ?? "").trim().length >= 2)) {
        nameCol = c;
        break;
      }
    }
  }

  return {
    config: {
      headerRow,
      nameCol: nameCol ?? 0,
      amountCol: amountCol ?? Math.min(1, Math.max(0, columnCount - 1)),
      noteCol,
      emailCol,
      dateCol,
      dateFormat: "auto",
    },
    headers,
    columnCount,
    sampleRows: sampleRows.slice(0, 3),
  };
}

export function extractRowsWithConfig(
  rows: string[][],
  config: SheetColumnConfig
): SheetExtractedRow[] {
  const result: SheetExtractedRow[] = [];
  const startRow = Math.max(0, config.headerRow + 1);
  const dateOrder = resolveSheetDateOrder(rows, config);

  for (let i = startRow; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;

    const rawName = (row[config.nameCol] ?? "").trim().replace(/\s+/g, " ");
    const normName = normalizeName(rawName);
    if (
      !rawName ||
      !normName ||
      normName === "tong" ||
      normName === "tong cong" ||
      normName === "total"
    ) {
      continue;
    }

    const amount = parseSheetAmount(row[config.amountCol] ?? "");
    if (amount <= 0) continue;

    const noteRaw =
      config.noteCol !== null && config.noteCol >= 0
        ? (row[config.noteCol] ?? "").trim().replace(/\s+/g, " ")
        : "";
    const note = noteRaw ? noteRaw.slice(0, 120) : null;

    const emailRaw =
      config.emailCol !== null && config.emailCol >= 0
        ? isValidEmailLike(row[config.emailCol] ?? "")
        : null;

    const batchDate =
      config.dateCol !== undefined &&
      config.dateCol !== null &&
      config.dateCol >= 0
        ? parseSheetDate(row[config.dateCol] ?? "", dateOrder)
        : null;

    const sheetRowKey = note
      ? `wb:${normName}:${normalizeName(note)}:${amount}`
      : `row:${i}:${normName}:${amount}`;

    result.push({
      rowIndex: i,
      name: rawName,
      email: emailRaw,
      amount,
      note,
      batchDate,
      sheetRowKey,
    });
  }

  return result;
}
