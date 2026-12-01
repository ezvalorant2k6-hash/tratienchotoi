"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getBrowserSupabase } from "@/lib/supabase-browser";

export interface AuthState {
  /** false nếu chưa cấu hình đăng nhập (web vẫn dùng bình thường) */
  enabled: boolean;
  loading: boolean;
  session: Session | null;
  email: string | null;
}

export function useAuthSession(): AuthState {
  const [state, setState] = useState<AuthState>({
    enabled: false,
    loading: true,
    session: null,
    email: null,
  });

  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setState({ enabled: false, loading: false, session: null, email: null });
      return;
    }

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setState({
        enabled: true,
        loading: false,
        session: data.session,
        email: data.session?.user.email?.toLowerCase() ?? null,
      });
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({
        enabled: true,
        loading: false,
        session,
        email: session?.user.email?.toLowerCase() ?? null,
      });
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return state;
}
