import "server-only";
import { parseDrafts, type DraftQuestion } from "@/lib/ai-parse";

// 오픈라우터 무료 모델로 문항 초안 만들기(공고 2.5절, 설계 7장, 강의 6장의 실패 처리).
// - 키(OPENROUTER_API_KEY)는 서버 환경 변수에만 있다. 이 파일은 server-only라 브라우저 번들에 들어가지 않는다
// - 지금 무료인 모델 목록을 받아(5분 동안 기억) 후보 가운데 목록에 있는 것만 부른다
// - 한 번 누를 때 모델 3개까지: 429(너무 많은 요청)는 같은 모델로 1번 다시, 그 밖의 오류는 다음 모델로
// - 전체 50초 안에 끝낸다

const API = "https://openrouter.ai/api/v1";
const TOTAL_MS = 50_000;
const PER_CALL_MS = 25_000;
const MAX_MODELS = 3;

// 글을 잘 쓰는 무료 모델 순서(2026-12-12에 무료 목록에서 고름). 목록에 없으면 건너뛴다
const PREFERRED = [
  "google/gemma-4-31b-it:free",
  "meta/muse-ember-1.1:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "openrouter/free",
];

let modelCache: { at: number; ids: Set<string> } | null = null;

async function freeModelIds(signal: AbortSignal): Promise<Set<string> | null> {
  if (modelCache && Date.now() - modelCache.at < 5 * 60_000) return modelCache.ids;
  try {
    const res = await fetch(`${API}/models`, { signal, cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: { id: string; pricing?: { prompt?: string; completion?: string } }[] };
    const ids = new Set(
      (json.data ?? [])
        .filter((m) => m.id.endsWith(":free") || (m.pricing?.prompt === "0" && m.pricing?.completion === "0"))
        .map((m) => m.id),
    );
    modelCache = { at: Date.now(), ids };
    return ids;
  } catch {
    return null;
  }
}

function buildPrompt(source: string): { system: string; user: string } {
  const system =
    "너는 퀴즈 출제를 돕는 도우미다. 주어진 자료에 적힌 사실만으로 한국어 4지선다 문항을 만든다. " +
    "자료에 없는 지식을 쓰지 않는다. 답은 JSON 하나로만 한다.";
  const user = [
    "아래 [자료]만 근거로 4지선다 문항 3개를 만들어 줘.",
    "규칙:",
    "1. body: 문항 본문. choices: 서로 다른 선택지 4개. correct: 정답 선택지 번호(1~4).",
    "2. evidence: 정답의 근거가 되는 문장을 [자료]에서 한 글자도 바꾸지 말고 그대로 복사한다(한 문장).",
    "3. 본문이나 선택지에 「가장, 최초, 최고, 제일, 최대, 최소」 같은 최상급 표현을 쓰면 criterion에 무엇을 기준으로 판단하는지 적는다. 쓰지 않으면 빈 글로 둔다.",
    "4. evidence_source: 자료 안에 출처(책, 문서, 누리집)가 적혀 있으면 그것을, 없으면 \"대회 자료\"라고 쓴다.",
    "5. 답 형식(이 JSON만 출력):",
    '{"questions":[{"body":"...","choices":["...","...","...","..."],"correct":1,"criterion":"","evidence":"...","evidence_source":"..."}]}',
    "",
    "[자료]",
    source,
  ].join("\n");
  return { system, user };
}

type CallOutcome =
  | { ok: true; content: string }
  | { ok: false; status: number; reason: string };

async function callModel(model: string, source: string, key: string, timeoutMs: number): Promise<CallOutcome> {
  const { system, user } = buildPrompt(source);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "X-Title": "quiz-contest",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: 0.3,
        max_tokens: 3000,
      }),
    });
    if (!res.ok) return { ok: false, status: res.status, reason: `HTTP ${res.status}` };
    const json = (await res.json()) as { choices?: { message?: { content?: string | null } }[]; error?: { message?: string } };
    const content = json.choices?.[0]?.message?.content ?? "";
    if (!content) return { ok: false, status: 0, reason: json.error?.message ? "모델 오류" : "빈 응답" };
    return { ok: true, content };
  } catch (e) {
    const aborted = e instanceof Error && e.name === "AbortError";
    return { ok: false, status: 0, reason: aborted ? "시간 초과" : "연결 실패" };
  } finally {
    clearTimeout(timer);
  }
}

export type DraftOutcome =
  | { ok: true; model: string; drafts: DraftQuestion[]; tries: string[] }
  | { ok: false; reason: string; tries: string[] };

export async function generateDrafts(source: string): Promise<DraftOutcome> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return { ok: false, reason: "서버에 AI 키가 설정되어 있지 않습니다", tries: [] };

  const deadline = Date.now() + TOTAL_MS;
  const listController = new AbortController();
  const listTimer = setTimeout(() => listController.abort(), 5_000);
  const available = await freeModelIds(listController.signal);
  clearTimeout(listTimer);

  // 목록을 받았으면 목록에 있는 후보만, 못 받았으면 후보를 그대로 시도
  const candidates = (available ? PREFERRED.filter((m) => available.has(m)) : PREFERRED).slice(0, MAX_MODELS);
  if (candidates.length === 0) return { ok: false, reason: "지금 쓸 수 있는 무료 모델이 없습니다", tries: [] };

  const tries: string[] = [];
  const clipped = source.slice(0, 12_000);
  for (const model of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = deadline - Date.now();
      if (left < 3_000) return { ok: false, reason: "시간이 모자랐습니다", tries };
      const r = await callModel(model, clipped, key, Math.min(PER_CALL_MS, left));
      if (r.ok) {
        const drafts = parseDrafts(r.content);
        if (drafts.length > 0) return { ok: true, model, drafts, tries: [...tries, `${model}: 성공`] };
        tries.push(`${model}: 형식이 맞지 않는 응답`);
        break; // 다음 모델
      }
      tries.push(`${model}: ${r.reason}`);
      if (r.status === 429 && attempt === 0) {
        await new Promise((ok) => setTimeout(ok, 2_000)); // 잠깐 쉬고 같은 모델로 1번 다시
        continue;
      }
      break; // 404, 5xx, 시간 초과 등은 다음 모델
    }
  }
  return { ok: false, reason: "모든 모델이 실패했습니다", tries };
}
