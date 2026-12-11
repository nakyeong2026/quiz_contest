"use server";

import { createClient } from "@/lib/supabase/server";
import { blockedMessage } from "@/lib/messages";
import { isUuid } from "@/lib/ids";

// 답안 제출과 화면 이탈 기록. 점수, 지각 여부, 풀이 시간은 모두 DB가 서버 시각으로 정한다(공고 2.2절).
// 브라우저가 보낸 것은 「어느 문항에 몇 번을 골랐는지」뿐이다.

export type SubmitResult = { message: string; submitted: boolean };

export async function submitAnswers(attemptId: string, answers: Record<string, number>): Promise<SubmitResult> {
  if (!isUuid(attemptId)) return { message: "막힘: 응시 번호가 잘못되었습니다", submitted: false };
  // 모양만 거른다. 그 응시의 문항인지, 값이 1~4인지는 DB 함수가 다시 검사한다
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(answers ?? {})) {
    if (isUuid(k) && Number.isInteger(v) && v >= 1 && v <= 4) clean[k] = v;
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("qz_submit_attempt", { p_attempt_id: attemptId, p_answers: clean });
  if (error) return { message: blockedMessage(error), submitted: false };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { message: "막힘: 제출 결과를 받지 못했습니다", submitted: false };
  if (row.is_late) {
    return {
      message: `지각: 제한 시간(5분)이 지나 지각 제출로 접수했습니다. 지각 제출은 0점이고 순위표에 오르지 않습니다(풀이 시간 ${row.elapsed}초)`,
      submitted: true,
    };
  }
  return {
    message: `제출: 답안을 냈습니다. 점수 ${row.score}점, 풀이 시간 ${row.elapsed}초`,
    submitted: true,
  };
}

// 화면을 벗어날 때마다 1씩 올린다(공고 2.2절 8번). 자기 응시, 제출 전에만 DB가 받아 준다
export async function recordLeave(attemptId: string): Promise<number | null> {
  if (!isUuid(attemptId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("qz_record_leave", { p_attempt_id: attemptId });
  if (error) return null;
  return data ?? null;
}
