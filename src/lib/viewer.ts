import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Role = "setter" | "player";
export type Profile = { user_id: string; display_name: string; role: Role };

// 지금 화면을 보는 사람: 로그인 사용자(토큰을 검증하는 getUser)와 DB의 프로필.
// 역할은 언제나 qz_profiles.role로만 판단한다(user_metadata는 쓰지 않음, 설계 6장).
export async function getViewer() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, profile: null };
  const { data } = await supabase
    .from("qz_profiles")
    .select("user_id, display_name, role")
    .eq("user_id", user.id)
    .maybeSingle();
  const profile = data ? ({ ...data, role: data.role as Role } satisfies Profile) : null;
  return { supabase, user, profile };
}
