"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { blockedMessage } from "@/lib/messages";

export type FormState = { message: string };

// 채점용 이메일·비밀번호 로그인(공고 2.6.2항 login-email, login-password, login-submit)
export async function loginWithPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { message: "이메일과 비밀번호를 넣어 주세요" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { message: "로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요" };
  }
  const { data: profile } = await supabase
    .from("qz_profiles")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();
  revalidatePath("/", "layout");
  redirect(profile ? "/" : "/onboarding");
}

// 로그아웃: form POST로만(GET 링크로 로그아웃되지 않게, 설계 5장)
export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

// 첫 로그인 뒤 역할 고르기(공고 2.1절). 한 번만 되는지는 DB 함수가 검사한다.
export async function chooseRole(_prev: FormState, formData: FormData): Promise<FormState> {
  const displayName = String(formData.get("display_name") ?? "").trim();
  const role = String(formData.get("role") ?? "");
  if (role !== "setter" && role !== "player") return { message: "막힘: 역할을 골라 주세요" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_choose_role", { p_display_name: displayName, p_role: role });
  if (error) return { message: blockedMessage(error) };
  revalidatePath("/", "layout");
  redirect("/");
}
