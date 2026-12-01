import { normalizeName } from "@/lib/vietnamese";
import type { SheetColumnConfig } from "@/types/fund";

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
 * Chuẩn hóa ngày từ Google Sheet theo ưu tiên định dạng Việt Nam (DD/MM/YYYY)
 * sang YYYY-MM-DD để lưu trữ và sắp xếp chính xác.
 */
export function parseVietnameseSheetDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Tách phần ngày nếu ô có kèm giờ (vd "25/11/2026 14:30" hoặc "2026-11-25T14:30:00Z")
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

  const vnMatch = dateToken.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (vnMatch) {
    const rawYear = Number(vnMatch[3]);
    const year = vnMatch[3].length === 2 ? 2000 + rawYear : rawYear;
    return formatValidIsoDate(year, Number(vnMatch[2]), Number(vnMatch[1]));
  }

  const shortVnMatch = dateToken.match(/^(\d{1,2})[-/.](\d{1,2})$/);
  if (shortVnMatch) {
    const currentYear = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
      }).format(new Date())
    );
    return formatValidIsoDate(
      currentYear,
      Number(shortVnMatch[2]),
      Number(shortVnMatch[1])
    );
  }

  return null;
}

function isValidEmailLike(value: string): string | null {
  const trimmed = value.trim();
  const match = trimmed.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].toLowerCase() : null;
}

export function detectSheetConfig(rows: string[][]): {
  config: SheetColumnConfig;
  headers: string[];
  sampleRows: string[][];
} {
  let headerRow = 0;
  for (let i = 0; i < Math.min(6, rows.length); i++) {
    const nonEmpty = rows[i].filter((c) => c.trim() !== "");
    const hasEmail = nonEmpty.some((c) => Boolean(isValidEmailLike(c)));
    if (nonEmpty.length >= 2 && !hasEmail) {
      headerRow = i;
      break;
    }
  }

  const headers = rows[headerRow] ?? [];
  const sampleRows = rows.slice(headerRow + 1, headerRow + 6);

  let nameCol: number | null = null;
  let amountCol: number | null = null;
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
      amountCol === null &&
      (h.includes("so tien") ||
        h.includes("tien von") ||
        h.includes("von") ||
        h.includes("thanh tien") ||
        h.includes("tong") ||
        h.includes("gia") ||
        h.includes("no") ||
        h.includes("amount") ||
        h === "tien")
    ) {
      amountCol = idx;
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
    }
  });

  // Fallback dựa theo dữ liệu mẫu nếu thiếu cột
  if (emailCol === null) {
    for (let c = 0; c < headers.length; c++) {
      if (sampleRows.some((r) => isValidEmailLike(r[c] ?? ""))) {
        emailCol = c;
        break;
      }
    }
  }
  if (dateCol === null) {
    for (let c = 0; c < headers.length; c++) {
      if (c === emailCol || c === nameCol || c === noteCol || c === amountCol) {
        continue;
      }
      if (sampleRows.some((r) => Boolean(parseVietnameseSheetDate(r[c] ?? "")))) {
        dateCol = c;
        break;
      }
    }
  }
  if (amountCol === null) {
    for (let c = 0; c < headers.length; c++) {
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
    for (let c = 0; c < headers.length; c++) {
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
      amountCol: amountCol ?? Math.min(1, Math.max(0, headers.length - 1)),
      noteCol,
      emailCol,
      dateCol,
    },
    headers,
    sampleRows: sampleRows.slice(0, 3),
  };
}

export function extractRowsWithConfig(
  rows: string[][],
  config: SheetColumnConfig
): SheetExtractedRow[] {
  const result: SheetExtractedRow[] = [];
  const startRow = Math.max(0, config.headerRow + 1);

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
        ? parseVietnameseSheetDate(row[config.dateCol] ?? "")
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
