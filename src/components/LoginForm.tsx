"use client";

import { useActionState, useState } from "react";
import { loginWithPassword, type FormState } from "@/app/actions/auth";
import { createClient } from "@/lib/supabase/client";

const initial: FormState = { message: "" };

// 로그인 양식: 채점용 이메일 로그인 + 깃허브 로그인(공고 2.6.2항)
export function LoginForm({ notice }: { notice?: string }) {
  const [state, formAction, pending] = useActionState(loginWithPassword, initial);
  const [githubMessage, setGithubMessage] = useState("");

  async function startGithub() {
    setGithubMessage("깃허브로 이동합니다…");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "github",
      // 인증 뒤 이 앱 주소로 돌아온다. 돌아올 곳은 /auth/callback으로 고정(설계 5장)
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setGithubMessage("깃허브 로그인을 시작하지 못했습니다. 잠시 뒤 다시 시도해 주세요");
  }

  const message = state.message || githubMessage || notice || "";

  return (
    <section className="card" aria-labelledby="login-heading">
      <h2 id="login-heading">로그인</h2>
      <button type="button" className="primary" data-testid="login-github" onClick={startGithub}>
        깃허브로 로그인
      </button>
      <p className="muted">채점용 계정은 아래 이메일과 비밀번호로 로그인합니다.</p>
      <form action={formAction} className="stack">
        <label>
          이메일
          <input data-testid="login-email" name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          비밀번호
          <input
            data-testid="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <button data-testid="login-submit" type="submit" disabled={pending}>
          {pending ? "로그인 중…" : "이메일로 로그인"}
        </button>
      </form>
      {/* 로그인 안내는 result 표지(제출·지각·막힘·실패 전용)를 쓰지 않는다 */}
      <p className="notice" role="status" aria-live="polite">
        {message}
      </p>
    </section>
  );
}
