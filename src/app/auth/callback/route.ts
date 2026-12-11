import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// 깃허브 인증 뒤 돌아오는 곳. 받은 코드를 로그인 세션으로 바꾼다.
// 돌아갈 곳은 /onboarding 또는 /로 고정한다. next 같은 매개변수를 쓰지 않는다(오픈 리다이렉트 막기, H-12).
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const home = (path: string) => NextResponse.redirect(new URL(path, url.origin));

  if (!code) return home("/login?error=github");

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return home("/login?error=github");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return home("/login?error=github");

  const { data: profile } = await supabase
    .from("qz_profiles")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  return home(profile ? "/" : "/onboarding");
}
