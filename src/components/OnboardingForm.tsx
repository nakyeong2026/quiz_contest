"use client";

import { useActionState } from "react";
import { chooseRole, type FormState } from "@/app/actions/auth";

const initial: FormState = { message: "" };

// 첫 로그인 뒤 표시 이름과 역할을 한 번 고르는 양식(공고 2.1절)
export function OnboardingForm({ defaultName }: { defaultName: string }) {
  const [state, formAction, pending] = useActionState(chooseRole, initial);
  return (
    <form action={formAction} className="stack">
      <label>
        표시 이름(순위표에 공개됩니다. 본명 대신 별명을 쓰세요)
        <input name="display_name" defaultValue={defaultName} maxLength={40} required />
      </label>
      <fieldset>
        <legend>역할(한 번 고르면 바꿀 수 없습니다)</legend>
        <label className="row">
          <input type="radio" name="role" value="player" defaultChecked /> 응시자: 진행 중인 대회에 응시합니다
        </label>
        <label className="row">
          <input type="radio" name="role" value="setter" /> 출제자: 대회를 열고 문항을 냅니다
        </label>
      </fieldset>
      <button type="submit" className="primary" disabled={pending}>
        {pending ? "저장 중…" : "역할 정하기"}
      </button>
      <p className="result" data-testid="result" aria-live="polite">
        {state.message}
      </p>
    </form>
  );
}
