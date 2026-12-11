// 시각 다루기(설계 4.5절). 화면에 보이는 시각은 언제나 한국 시각(KST, UTC+9)이다.
// 서버가 어느 시간대에서 돌든 같은 결과가 나오도록 Date의 UTC 값만 써서 계산한다.

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

// 화면 표시용: 「2026-12-15 09:00」(KST)
export function formatKst(value: string | Date): string {
  const d = new Date(new Date(value).getTime() + KST_OFFSET_MS);
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
  );
}

// datetime-local 칸의 기본값용: 「2026-12-15T09:00」(KST)
export function toKstInputValue(value: string | Date): string {
  return formatKst(value).replace(" ", "T");
}

// 시각 칸 읽기(공고 2.6.10항): 시간대 표시가 없으면 한국 시각으로 읽는다.
// 허용: 2026-12-15T09:00, 2026-12-15 09:00, 초·소수 초, 끝에 Z 또는 +09:00 같은 시간대
// 잘못된 값이면 null
const INPUT_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

export function parseKstInput(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const m = INPUT_RE.exec(raw.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s = "00", frac = "0", tz] = m;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(s);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  let offsetMinutes = 9 * 60; // 시간대가 없으면 KST
  if (tz) {
    if (tz.toUpperCase() === "Z") {
      offsetMinutes = 0;
    } else {
      const sign = tz.startsWith("-") ? -1 : 1;
      const digits = tz.slice(1).replace(":", "");
      const oh = Number(digits.slice(0, 2));
      const om = Number(digits.slice(2, 4));
      if (oh > 14 || om > 59) return null;
      offsetMinutes = sign * (oh * 60 + om);
    }
  }
  const ms = Math.round(Number(`0.${frac}`) * 1000);
  const utc = Date.UTC(year, month - 1, day, hour, minute, second, ms) - offsetMinutes * 60 * 1000;
  const check = new Date(utc + offsetMinutes * 60 * 1000);
  // 2월 30일처럼 없는 날짜를 막는다
  if (check.getUTCDate() !== day || check.getUTCMonth() !== month - 1) return null;
  return new Date(utc);
}

export type ContestStatus = "before" | "running" | "ended";

export function contestStatus(startsAt: string | Date, endsAt: string | Date, now: Date = new Date()): ContestStatus {
  const t = now.getTime();
  if (t < new Date(startsAt).getTime()) return "before";
  if (t < new Date(endsAt).getTime()) return "running";
  return "ended";
}

export const STATUS_LABEL: Record<ContestStatus, string> = {
  before: "시작 전",
  running: "진행 중",
  ended: "끝남",
};

// 정답 공개 시각 = 종료 시각 + 5분(공고 2.3절)
export function revealAt(endsAt: string | Date): Date {
  return new Date(new Date(endsAt).getTime() + 5 * 60 * 1000);
}
