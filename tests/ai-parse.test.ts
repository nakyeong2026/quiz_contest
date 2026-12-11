import { describe, expect, it } from "vitest";
import { evidenceInSource, extractJson, parseDrafts } from "@/lib/ai-parse";

// AI 응답 검사(설계 7장): 형식이 맞는 초안만 저장한다
describe("AI 응답 검사", () => {
  const good = {
    body: "한글을 만든 왕은?",
    choices: ["세종", "태조", "정조", "영조"],
    correct: 1,
    criterion: "",
    evidence: "세종이 훈민정음을 만들었다.",
    evidence_source: "대회 자료",
  };

  it("```json 울타리와 앞뒤 설명이 붙어도 JSON을 꺼낸다", () => {
    const content = "다음과 같습니다.\n```json\n" + JSON.stringify({ questions: [good] }) + "\n```\n끝";
    expect(extractJson(content)).toEqual({ questions: [good] });
  });

  it("형식이 맞는 문항만 남긴다(선택지 3개, 정답 5번, 빈 본문은 버림)", () => {
    const content = JSON.stringify({
      questions: [
        good,
        { ...good, choices: ["a", "b", "c"] },
        { ...good, correct: 5 },
        { ...good, body: "   " },
      ],
    });
    const drafts = parseDrafts(content);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ body: good.body, correct: 1, evidenceSource: "대회 자료" });
  });

  it("배열로 온 응답과 문자열 정답 번호도 받는다", () => {
    const drafts = parseDrafts(JSON.stringify([{ ...good, correct: "2" }]));
    expect(drafts[0].correct).toBe(2);
  });

  it("출처가 비어 있으면 대회 자료라고 채운다", () => {
    const drafts = parseDrafts(JSON.stringify([{ ...good, evidence_source: "" }]));
    expect(drafts[0].evidenceSource).toContain("대회 자료");
  });

  it("JSON이 아니면 빈 목록", () => {
    expect(parseDrafts("죄송합니다. 만들 수 없습니다.")).toEqual([]);
  });

  it("근거 확인은 줄바꿈과 여러 칸 공백을 하나로 맞춰 비교한다", () => {
    const source = "조선의 네 번째 임금\r\n세종이   훈민정음을\n만들었다. 그 뒤…";
    expect(evidenceInSource("세종이 훈민정음을 만들었다.", source)).toBe(true);
    expect(evidenceInSource("세종이 한글을 만들었다.", source)).toBe(false);
  });
});
