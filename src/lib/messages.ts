// DB가 돌려준 오류를 화면의 result 글로 바꾼다.
// DB 함수는 금지된 요청을 「막힘: 까닭」으로 거절한다(설계 4.3절). 권한 없음(42501)도 막힘으로 보인다.
export function blockedMessage(error: { message?: string; code?: string } | null | undefined): string {
  const message = error?.message ?? "";
  if (message.startsWith("막힘")) return message;
  if (error?.code === "42501") return "막힘: 권한이 없습니다";
  return "막힘: 요청을 처리하지 못했습니다" + (message ? ` (${message.slice(0, 120)})` : "");
}
