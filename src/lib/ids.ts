// 주소에 들어온 대회·문항 번호가 uuid 꼴인지 확인한다(잘못된 값이면 DB에 묻지 않고 404)
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return !!value && UUID_RE.test(value);
}
