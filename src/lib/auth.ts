import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";

/**
 * Đăng nhập Google là TÙY CHỌN: mọi API vẫn chạy bằng link bí mật như cũ.
 * Khi người dùng đăng nhập, trình duyệt gửi thêm "Authorization: Bearer <JWT>"
 * để server biết email (ghi nhật ký, kiểm tra quyền đồng quản trị).
 */
function getAuthClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function extractBearer(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

/** Xác minh JWT với Supabase và trả về email (chữ thường) hoặc null. */
export async function getEmailFromAuthHeader(
  authHeader: string | null
): Promise<string | null> {
  const jwt = extractBearer(authHeader);
  if (!jwt) return null;
  const client = getAuthClient();
  if (!client) return null;
  try {
    const { data, error } = await client.auth.getUser(jwt);
    if (error || !data.user?.email) return null;
    return data.user.email.toLowerCase();
  } catch {
    return null;
  }
}

/** Dùng trong route handler: lấy email người đang thao tác (nếu có đăng nhập). */
export async function getActorEmailFromContext(): Promise<string | null> {
  try {
    const h = await headers();
    return await getEmailFromAuthHeader(h.get("authorization"));
  } catch {
    // Ngoài ngữ cảnh request (vd: after(), cron) -> không có người thao tác
    return null;
  }
}

export function isValidEmail(value: string): boolean {
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value.trim());
}
