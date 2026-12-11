import { describe, expect, it } from "vitest";
import { contestStatus, formatKst, parseKstInput, revealAt, toKstInputValue } from "@/lib/time";

describe("parseKstInput: 시간대가 없으면 한국 시각(R-03)", () => {
  it("2026-12-15T09:00은 KST 09:00 = UTC 00:00", () => {
    expect(parseKstInput("2026-12-15T09:00")?.toISOString()).toBe("2026-12-15T00:00:00.000Z");
  });
  it("+09:00을 붙여도 같은 시각", () => {
    expect(parseKstInput("2026-12-15T09:00+09:00")?.toISOString()).toBe("2026-12-15T00:00:00.000Z");
  });
  it("Z(UTC)는 UTC로 읽음", () => {
    expect(parseKstInput("2026-12-15T00:00:00Z")?.toISOString()).toBe("2026-12-15T00:00:00.000Z");
  });
  it("공백 구분, 초, 소수 초", () => {
    expect(parseKstInput("2026-12-15 09:00:30.5")?.toISOString()).toBe("2026-12-15T00:00:30.500Z");
  });
  it("자정 넘김: KST 01:00은 전날 UTC 16:00", () => {
    expect(parseKstInput("2026-12-15T01:00")?.toISOString()).toBe("2026-12-14T16:00:00.000Z");
  });
  it("잘못된 값은 null", () => {
    for (const bad of ["", "내일", "2026-02-30T09:00", "2026-13-01T09:00", "2026-12-15T24:00", "2026-12-15"]) {
      expect(parseKstInput(bad)).toBeNull();
    }
  });
});

describe("formatKst: 화면에는 KST", () => {
  it("UTC 00:00은 09:00으로 보임", () => {
    expect(formatKst("2026-12-15T00:00:00Z")).toBe("2026-12-15 09:00");
  });
  it("datetime-local 기본값", () => {
    expect(toKstInputValue("2026-12-14T16:30:00Z")).toBe("2026-12-15T01:30");
  });
  it("읽고 다시 보이면 같은 값", () => {
    expect(formatKst(parseKstInput("2026-12-15T09:07")!)).toBe("2026-12-15 09:07");
  });
});

describe("contestStatus와 공개 시각", () => {
  const s = "2026-12-15T00:00:00Z";
  const e = "2026-12-15T01:00:00Z";
  it("시작 전·진행 중·끝남 경계", () => {
    expect(contestStatus(s, e, new Date("2026-12-14T23:59:59Z"))).toBe("before");
    expect(contestStatus(s, e, new Date(s))).toBe("running");
    expect(contestStatus(s, e, new Date(e))).toBe("ended");
  });
  it("정답 공개는 종료 + 5분", () => {
    expect(revealAt(e).toISOString()).toBe("2026-12-15T01:05:00.000Z");
  });
});
