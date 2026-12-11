import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";

// 브라우저에서 쓰는 Supabase 연결(깃허브 로그인 시작에만 씀).
// 브라우저로 가는 값은 Supabase 주소와 publishable 키뿐이다.
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
