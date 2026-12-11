"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { generateDrafts } from "@/lib/ai";
import { evidenceInSource } from "@/lib/ai-parse";
import type { ActionResult } from "@/app/actions/contest";

// AI 문항 초안(ai-draft, 공고 2.5절, 2.6.4항, 설계 7장).
// 1. source-text 칸에 지금 들어 있는 글을 대회 자료로 저장한다
// 2. qz_ai_begin: 자기 대회인지, 시작 전인지, 하루 횟수가 남았는지 DB가 확인하고 호출을 기록한다
//    (대회가 시작했으면 모델을 부르지 않고 「실패」 안내)
// 3. 무료 모델을 차례로 부르고, 형식이 맞는 초안만 qz_save_question(origin='ai')으로 저장한다
// 실패하면 result에 「실패」로 시작하는 안내와 함께 손으로 넣는 칸을 쓰라고 알린다.

const MANUAL = "아래 「문항 넣기」 칸에 문항을 직접 넣어 주세요.";

function reasonOf(message: string | undefined): string {
  return (message ?? "").replace(/^막힘:\s*/, "") || "요청을 처리하지 못했습니다";
}

export async function generateAiDraft(contestId: string, formData: FormData): Promise<ActionResult> {
  const source = String(formData.get("source_text") ?? "");
  if (!source.trim()) {
    return { message: `실패: 자료 칸이 비어 있어 AI 초안을 만들 수 없습니다. 자료를 붙여 넣거나 ${MANUAL}` };
  }
  const supabase = await createClient();

  const saved = await supabase.rpc("qz_save_source", { p_contest_id: contestId, p_text: source });
  if (saved.error) return { message: `실패: ${reasonOf(saved.error.message)}. ${MANUAL}` };

  const begin = await supabase.rpc("qz_ai_begin", { p_contest_id: contestId });
  if (begin.error || begin.data === null) {
    const reason = reasonOf(begin.error?.message);
    if (reason.includes("시작")) {
      refresh();
      return { message: "실패: 대회가 시작되어 문항을 추가할 수 없습니다. AI 초안을 만들지 않았습니다." };
    }
    refresh();
    return { message: `실패: ${reason}. ${MANUAL}` };
  }
  const callId = begin.data;

  const outcome = await generateDrafts(source);
  if (!outcome.ok) {
    await supabase.rpc("qz_ai_finish", { p_call_id: callId, p_ok: false });
    refresh();
    return { message: `실패: AI 초안을 만들지 못했습니다(${outcome.reason}). ${MANUAL}` };
  }

  let savedCount = 0;
  let evidenceOk = 0;
  let saveError = "";
  for (const d of outcome.drafts) {
    const { error } = await supabase.rpc("qz_save_question", {
      p_contest_id: contestId,
      p_question_id: null,
      p_body: d.body,
      p_choices: d.choices,
      p_correct: d.correct,
      p_criterion: d.criterion,
      p_evidence: d.evidence,
      p_evidence_source: d.evidenceSource,
      p_origin: "ai",
    });
    if (error) {
      saveError = reasonOf(error.message);
      continue;
    }
    savedCount++;
    if (evidenceInSource(d.evidence, source)) evidenceOk++;
  }
  await supabase.rpc("qz_ai_finish", { p_call_id: callId, p_ok: savedCount > 0 });
  refresh();

  if (savedCount === 0) {
    return { message: `실패: AI 초안을 저장하지 못했습니다(${saveError || "형식 오류"}). ${MANUAL}` };
  }
  const warn =
    evidenceOk < savedCount
      ? ` 그 가운데 ${savedCount - evidenceOk}개는 근거 문장이 자료와 글자가 달라 그대로는 승인되지 않으니 고쳐 주세요.`
      : "";
  return {
    message: `AI 초안 ${savedCount}개를 만들었습니다. 아래 초안 목록에서 내용을 확인하고 승인해 주세요.${warn}`,
  };
}
