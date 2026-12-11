// AI 응답(JSON 글)을 문항 초안으로 바꾸고 모양을 검사한다(설계 7장).
// 브라우저나 키와 상관없는 순수 함수라 따로 두고 단위 시험(tests/ai-parse.test.ts)을 한다.

export type DraftQuestion = {
  body: string;
  choices: [string, string, string, string];
  correct: number;
  criterion: string;
  evidence: string;
  evidenceSource: string;
};

const DEFAULT_SOURCE = "대회 자료(출제자가 붙여 넣은 글)";

// 비교용 정규화: DB의 qz_private.norm과 같게(NFC, 공백 묶기, 앞뒤 공백 떼기)
export function norm(t: string): string {
  return t.normalize("NFC").replace(/\s+/g, " ").trim();
}

// 응답 글에서 JSON 부분만 꺼낸다(```json 울타리나 앞뒤 설명이 붙어 와도 됨)
export function extractJson(content: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(content);
  const raw = fenced ? fenced[1] : content;
  const starts = [raw.indexOf("{"), raw.indexOf("[")].filter((i) => i >= 0);
  if (starts.length === 0) return null;
  const start = Math.min(...starts);
  const end = Math.max(raw.lastIndexOf("}"), raw.lastIndexOf("]"));
  if (end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
}

// 형식이 맞는 초안만 돌려준다. 승인 규칙(근거가 자료에 있는지 등)은 사람이 승인할 때 DB가 다시 검사한다
export function parseDrafts(content: string, max = 5): DraftQuestion[] {
  const parsed = extractJson(content);
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { questions?: unknown }).questions)
      ? (parsed as { questions: unknown[] }).questions
      : [];
  const out: DraftQuestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const body = str(o.body ?? o.question);
    const choicesRaw = Array.isArray(o.choices) ? o.choices.map(str) : [];
    const correct = Number.parseInt(str(o.correct ?? o.answer), 10);
    if (body.length < 1 || body.length > 1000) continue;
    if (choicesRaw.length !== 4 || choicesRaw.some((c) => c.length < 1 || c.length > 200)) continue;
    if (!Number.isInteger(correct) || correct < 1 || correct > 4) continue;
    const criterion = str(o.criterion).slice(0, 500);
    const evidence = str(o.evidence).slice(0, 1000);
    const evidenceSource = (str(o.evidence_source ?? o.evidenceSource) || DEFAULT_SOURCE).slice(0, 300);
    out.push({
      body,
      choices: choicesRaw as [string, string, string, string],
      correct,
      criterion,
      evidence,
      evidenceSource,
    });
    if (out.length >= max) break;
  }
  return out;
}

// 근거 문장이 자료에 그대로 들어 있는지(안내용. 실제 판정은 승인할 때 DB가 함)
export function evidenceInSource(evidence: string, source: string): boolean {
  const e = norm(evidence);
  return e.length >= 5 && norm(source).includes(e);
}
