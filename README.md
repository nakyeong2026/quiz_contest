# 공정한 온라인 퀴즈 대회 웹 앱 (기말 과제)

- 제출자: 1952 안나경
- 앱 주소: https://quiz-contest-khaki.vercel.app
- 기준 공고: `docs/기말 과제 공고 261204.pdf`(12/04 보완판)
- 만든 것: Next.js(App Router, TypeScript) + Supabase(Auth, Postgres, RLS) + Vercel(서울 `icn1`) + OpenRouter 무료 모델(AI 문항 초안)

## 쓰는 법

처음 로그인하면 표시 이름과 역할(출제자 또는 응시자)을 한 번 고릅니다. 역할은 나중에 바꿀 수 없습니다. 로그인은 「깃허브로 로그인」이나 이메일·비밀번호(채점용 계정)로 합니다.

**출제자**
1. 첫 화면의 「대회 열기」에서 제목과 시작·종료 시각(한국 시각)을 넣어 대회를 엽니다. 대회 길이는 6분~24시간이며, 시작 시각은 지금보다 뒤여야 합니다.
2. 대회 화면에서 자료를 붙여 넣어 저장한 뒤, 문항을 직접 넣거나 「AI로 문항 초안 만들기」로 초안을 받습니다. 초안을 읽어 보고 「승인」합니다. 승인한 문항이 5~20개일 때만 응시할 수 있습니다.
3. 대회가 시작되면 문항, 정답, 시각을 바꿀 수 없습니다. 「응시 목록」에서 응시자별 점수, 풀이 시간, 화면을 벗어난 횟수를 봅니다.

**응시자**
1. 대회 목록에서 진행 중인 대회를 열어 「응시 시작」을 누릅니다. 한 대회에는 한 번만 응시합니다.
2. 한 화면에 나온 문항의 답을 모두 고르고 「답안 제출」을 누릅니다. 제한 시간은 시작부터 5분이며, 넘기면 지각 제출(0점, 순위표 제외)로 접수합니다. 응시 중 다른 탭·창으로 옮기면 화면 이탈 횟수가 출제자에게 보입니다.
3. 「내 답안」에서 고른 답과 점수를 봅니다. 정답은 종료 5분 뒤에 공개됩니다. 순위표는 점수가 높은 순, 같으면 풀이 시간이 짧은 순입니다.

## 접근 제한 방식: 2가지 방식을 함께 씀

- **강의 7장 방식**: Next.js 서버 코드(서버 화면과 서버 액션)가 로그인한 사용자의 토큰으로 DB를 부르고, 그 사용자에게 보여도 되는 값만 골라 화면에 보냅니다.
- **강의 8장 방식**: Supabase 로그인과 RLS로 막습니다.
  - `anon`·`authenticated`에는 `qz_` 표의 insert·update·delete 권한을 주지 않았습니다. 모든 쓰기는 규칙을 검사하는 DB 함수(`security definer`, `public.qz_*`)만 합니다.
  - 표 읽기는 RLS select 정책으로 좁혔습니다. 대회 목록은 공개, 문항·정답·자료는 그 대회 출제자만, 응시·답안은 본인(응시는 그 대회 출제자도)만 읽습니다.
  - 응시자에게는 DB 함수가 정답을 뺀 값만 돌려주고, 정답은 종료 5분 뒤에만 돌려줍니다.
  - 시각 판단은 DB의 `now()`로 합니다.
- 두 방식을 함께 쓴 까닭: 채점자가 공개 키로 DB에 직접 요청해도 같은 규칙이 지켜지게 하려면 DB 쪽 검사가 필요합니다. 또 시각이 얽힌 규칙과 AI 호출에는 서버 코드가 필요합니다(`docs/DESIGN.md` 2절).
- 비밀 값: 오픈라우터 키는 서버 쪽 환경 변수(`OPENROUTER_API_KEY`)에만 둡니다. 브라우저로 가는 값은 Supabase 주소와 publishable 키, 커밋 번호뿐입니다. 앱 실행에는 secret 키를 쓰지 않습니다.

## DB 구조 (공고 2.7.3항 목록에서 바꾼 것)

마감 판의 정의는 `db/schema.sql`, 바꾼 과정은 `supabase/migrations/`에 있습니다. 공고 목록의 표와 열은 이름을 그대로 두었고, 아래를 **더했습니다**. 옮기거나 지운 열은 없습니다.

| 표 | 더한 것 | 까닭 |
|---|---|---|
| `qz_profiles` | 열 `created_at` | 만든 때 기록 |
| `qz_contests` | 열 `created_at`, 제약(길이 6분~24시간) | 만든 때 기록, 대회 길이 규칙 |
| `qz_contest_sources` | **새 표**: `contest_id`, `source_text`, `updated_at` | 대회 자료. 응시자가 읽으면 근거 문장으로 답을 찾을 수 있어 대회 표와 나누고 출제자만 읽게 함 |
| `qz_questions` | 열 `criterion`(판단 기준), `evidence`(근거 문장), `evidence_source`(근거의 출처), `origin`(`manual`/`ai`), `created_at` | 문항 승인 조건(공고 2.5절)과 AI 초안 구분 |
| `qz_attempts` | 열 `is_late`(지각 제출), `leave_count`(화면 이탈 횟수), `question_order`(문항 순서), `choice_orders`(선택지 순서), 제약(대회당 한 번) | 지각 처리, 이탈 횟수, 응시자마다 섞은 순서를 다시 들어와도 같게 유지 |
| `qz_ai_calls` | **새 표**: `id`, `user_id`, `contest_id`, `called_at`, `ok` | AI 초안 호출 기록(무료 호출 남용 막기). 함수만 씀 |

- 스키마 `qz_private`: DB 함수가 쓰는 도우미 함수(공백 정리, 승인 조건 검사 등)를 둡니다. API로 드러나지 않습니다.
- `qz_responses.choice`와 `qz_questions.correct_choice`는 공고대로 섞기 전 번호(1~4)입니다.

## 단계별 문서와 기록

공고 3.3절 2번의 기본 경로를 그대로 씁니다.

- PRD `docs/PRD.md`, 설계 `docs/DESIGN.md`, 구현 계획 `docs/PLAN.md`, 시험 계획 `docs/TEST-PLAN.md`
- 서브에이전트 `.claude/agents/`, 스킬 `.claude/skills/testid-check/`, 커스텀 명령어 `.claude/commands/evidence.md`
- 시험 결과 `report/test-results.md`, 허점 점검 `report/security/`, 고치기 전 증거 `report/evidence/`, 리뷰 반영 기록 `report/review-log.md`

## 내 컴퓨터에서 실행

```powershell
copy .env.example .env.local   # 값은 직접 채움(키는 커밋하지 않음)
npm install
npm run dev                    # http://localhost:3000
npm test                       # Vitest
```
