import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Trình duyệt chỉ dùng khóa công khai (publishable). Nếu thiếu biến môi trường,
 * trả về null và toàn bộ web vẫn chạy bình thường (đăng nhập chỉ là tùy chọn).
 */
let cached: SupabaseClient | null | undefined;

export function getBrowserSupabase(): SupabaseClient | null {
  if (cached !== undefined) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (typeof window === "undefined" || !url || !key) {
    cached = typeof window === "undefined" ? undefined : null;
    return null;
  }
  cached = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cached;
}

export async function signInWithGoogle(): Promise<string | null> {
  const supabase = getBrowserSupabase();
  if (!supabase) return "Đăng nhập chưa được cấu hình.";
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.href },
  });
  return error ? error.message : null;
}

export async function signOut(): Promise<void> {
  const supabase = getBrowserSupabase();
  if (supabase) await supabase.auth.signOut();
}

/** fetch tự đính kèm "Authorization: Bearer" khi người dùng đã đăng nhập (tùy chọn). */
export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const supabase = getBrowserSupabase();
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const jwt = data.session?.access_token;
    if (jwt) {
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${jwt}`);
      return fetch(input, { ...init, headers });
    }
  }
  return fetch(input, init);
}
