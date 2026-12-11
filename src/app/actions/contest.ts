"use server";

import { refresh, revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { blockedMessage } from "@/lib/messages";
import { parseKstInput } from "@/lib/time";

// 대회와 문항을 바꾸는 서버 액션.
// 화면의 검사는 안내용일 뿐이고, 실제로 막는 것은 DB 함수다(설계 1장). 그래서 여기서는
// 값을 모양만 맞춰 DB 함수에 넘기고, DB가 돌려준 「막힘: 까닭」을 그대로 result에 보인다.

// go가 있으면 브라우저가 그 주소로 이동한다(이벤트 처리기에서 redirect 대신 씀)
export type ActionResult = { message: string; go?: string };

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "");
}

// 대회 열기(공고 2.6.3항). 시각 칸은 한국 시각으로 읽는다(공고 2.6.10항, lib/time.ts)
export async function createContest(formData: FormData): Promise<ActionResult> {
  const title = text(formData, "title").trim();
  const startsRaw = text(formData, "starts_at");
  const endsRaw = text(formData, "ends_at");
  const starts = parseKstInput(startsRaw);
  const ends = parseKstInput(endsRaw);
  if (!starts || !ends) {
    return { message: "막힘: 시작 시각과 종료 시각을 2026-12-15T09:00 꼴로 넣어 주세요" };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("qz_create_contest", {
    p_title: title,
    p_starts_at: starts.toISOString(),
    p_ends_at: ends.toISOString(),
  });
  if (error || !data) return { message: blockedMessage(error) };
  revalidatePath("/");
  return { message: "대회를 열었습니다. 대회 화면으로 갑니다", go: `/contests/${data}` };
}

// 대회 이름·시각 고치기(시작 전, 자기 대회만. DB가 검사)
export async function updateContest(contestId: string, formData: FormData): Promise<ActionResult> {
  const starts = parseKstInput(text(formData, "starts_at"));
  const ends = parseKstInput(text(formData, "ends_at"));
  if (!starts || !ends) {
    return { message: "막힘: 시작 시각과 종료 시각을 2026-12-15T09:00 꼴로 넣어 주세요" };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_update_contest", {
    p_contest_id: contestId,
    p_title: text(formData, "title"),
    p_starts_at: starts.toISOString(),
    p_ends_at: ends.toISOString(),
  });
  if (error) return { message: blockedMessage(error) };
  revalidatePath("/");
  refresh();
  return { message: "대회 이름과 시각을 고쳤습니다" };
}

// 자료 저장(공고 2.6.4항 source-save). 자료가 바뀌어 근거가 사라진 승인 문항은 DB가 승인을 푼다
export async function saveSource(contestId: string, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("qz_save_source", {
    p_contest_id: contestId,
    p_text: text(formData, "source_text"),
  });
  if (error) return { message: blockedMessage(error) };
  refresh();
  const unapproved = data ?? 0;
  return {
    message:
      unapproved > 0
        ? `자료를 저장했습니다. 근거 문장이 새 자료에 없는 승인 문항 ${unapproved}개는 다시 초안이 되었습니다`
        : "자료를 저장했습니다",
  };
}

// 문항 저장(공고 2.6.4항 question-save). 새 문항이면 초안, 고치면 승인이 풀려 다시 초안
export async function saveQuestion(contestId: string, formData: FormData): Promise<ActionResult> {
  const questionId = text(formData, "question_id") || null;
  const correct = Number.parseInt(text(formData, "correct").trim(), 10);
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_save_question", {
    p_contest_id: contestId,
    p_question_id: questionId,
    p_body: text(formData, "body"),
    p_choices: [1, 2, 3, 4].map((n) => text(formData, `choice_${n}`)),
    p_correct: Number.isInteger(correct) ? correct : 0,
    p_criterion: text(formData, "criterion"),
    p_evidence: text(formData, "evidence"),
    p_evidence_source: text(formData, "evidence_source"),
    p_origin: "manual",
  });
  if (error) return { message: blockedMessage(error) };
  refresh();
  return {
    message: questionId
      ? "문항을 고쳤습니다. 고친 문항은 다시 초안이 되었으니 승인해 주세요"
      : "문항을 초안으로 저장했습니다. 아래 초안 목록에서 승인해 주세요",
  };
}

export async function deleteQuestion(questionId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_delete_question", { p_question_id: questionId });
  if (error) return { message: blockedMessage(error) };
  refresh();
  return { message: "문항을 지웠습니다" };
}

// 승인(공고 2.6.5항 question-approve). 승인 규칙 4가지는 DB 함수가 검사한다(공고 2.5절 3번)
export async function approveQuestion(questionId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_approve_question", { p_question_id: questionId });
  if (error) return { message: blockedMessage(error) };
  refresh();
  return { message: "문항을 승인했습니다" };
}

export async function unapproveQuestion(questionId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_unapprove_question", { p_question_id: questionId });
  if (error) return { message: blockedMessage(error) };
  refresh();
  return { message: "승인을 취소했습니다. 문항이 다시 초안이 되었습니다" };
}

// 응시 시작(공고 2.6.6항 start-attempt). 시간·횟수·문항 수는 DB 함수가 검사한다
export async function startAttempt(contestId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_start_attempt", { p_contest_id: contestId });
  if (error) return { message: blockedMessage(error) };
  return { message: "응시를 시작했습니다. 응시 화면으로 갑니다", go: `/contests/${contestId}/attempt` };
}
