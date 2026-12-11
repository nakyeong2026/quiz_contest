# 설계: 공정한 온라인 퀴즈 대회 웹 앱

- 작성: 2026-12-11(금) KST, 1단계(설계)
- 요구 사항: `docs/PRD.md`(F-xx, N-xx 번호). 기준 공고: `docs/기말 과제 공고 261204.pdf`

## 1. 설계의 중심 원칙

1. **브라우저는 믿지 않는다.** 브라우저 코드는 누구나 고칠 수 있다. 채점자는 제출한 Supabase 주소와 publishable 키로 DB REST API와 RPC를 직접 부를 수 있다.
2. **쓰기는 DB 함수만 한다.** `anon`·`authenticated` 역할에는 `qz_` 표에 대한 insert/update/delete 권한을 주지 않는다. 모든 쓰기는 규칙을 검사하는 DB 함수(`security definer`)를 거친다. 그래서 점수, 시각, 역할, 제출 여부를 브라우저가 바꿀 길이 없다.
3. **읽기는 RLS와 DB 함수로 좁힌다.** 정답, 근거 문장, 대회 자료처럼 응시자에게 답을 알려 줄 수 있는 값은 그 대회 출제자만 표에서 읽을 수 있다. 응시자에게는 DB 함수가 정답을 뺀 값만 돌려준다.
4. **시각은 DB의 `now()`로 판단한다.** 서버(Vercel)와 브라우저의 시계는 쓰지 않는다.
5. **두 겹으로 막는다.** Next.js 서버 코드는 로그인한 사용자의 토큰(publishable 키 + 사용자 로그인 정보)으로 DB를 부른다. 그래서 서버 코드가 검사를 빠뜨려도 RLS와 DB 함수가 막고, 반대로 DB 쪽 실수는 서버 코드의 검사가 막는다(강의 8.6.1항). 앱 실행에는 secret 키를 쓰지 않는다.

## 2. 접근 방식 비교(Approaches)

| 방식 | 내용 | 장점 | 단점 |
|---|---|---|---|
| A. 강의 7장만 | 서버가 secret 키(또는 DATABASE_URL)로 DB에 접속하고, 서버 코드가 사용자별로 골라 보냄 | 익숙한 구조 | 제출한 publishable 키로 DB에 직접 요청하면 서버 검사를 건너뜀. RLS가 없으면 표가 열려 있음 |
| B. 강의 8장만 | 브라우저가 publishable 키로 DB에 직접 접속, RLS 정책만으로 막음 | 서버 코드가 적음 | 「시작 뒤 수정 금지」, 「5분 제한」, 「정답 공개 시각」처럼 시각·상태가 얽힌 규칙을 RLS 정책만으로 쓰기 어렵고, AI 호출에는 어차피 서버가 필요함 |
| **C. 둘을 함께(선택)** | Next.js 서버가 사용자 토큰으로 DB를 부르고, DB는 RLS·표 권한·DB 함수로 다시 막음 | DB에 직접 요청해도 같은 규칙이 지켜짐. 서버 코드는 화면 안내와 입력 정리를 맡음 | 규칙이 두 곳에 있어 바꿀 때 함께 맞춰야 함 |

C를 고른 까닭: 채점에서 DB 직접 요청을 막는 것은 RLS·표 권한·DB 함수뿐이고, 시각이 얽힌 규칙과 AI 호출에는 서버가 필요하기 때문이다. README에는 「2가지 방식을 함께 씀」으로 적는다(공고 4.2절 2번).

## 3. 기술 선택

- Next.js(App Router, TypeScript), `@supabase/ssr`로 쿠키 기반 로그인 세션
- Supabase: Auth(깃허브 공급자 + 이메일·비밀번호), Postgres, RLS. 프로젝트 `bvtbhebnebruoqdqajlv`(서울)
- Vercel: `main`의 Production 배포, 서버 지역 `icn1`(서울, `vercel.json`)
- OpenRouter 무료 모델(서버에서만 호출)
- 시험: Vitest(순수 함수), DB 정책 시험 SQL(역할을 바꿔 실행), Playwright MCP(배포 앱), 사용자 브라우저 콘솔(거절 확인)

환경 변수

| 이름 | 어디서 | 비밀 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 브라우저·서버 | 아님 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 브라우저·서버 | 아님(공개 키) |
| `OPENROUTER_API_KEY` | 서버만 | **비밀** |
| `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` | Vercel이 자동으로 넣음 | 아님 |

## 4. DB 구조

공고 2.7.3항의 표와 열 이름은 그대로 두고, 필요한 열과 표를 더한다. 더한 것은 README에 적는다(공고 4.2절 2번).

### 4.1 표

**qz_profiles**: 사용자마다 1행
| 열 | 형 | 설명 |
|---|---|---|
| `user_id` | uuid PK, `auth.users(id)` 참조 | 로그인한 사용자 |
| `display_name` | text, 1~40자 | 순위표에 보이는 이름 |
| `role` | text, `setter` 또는 `player` | 한 번 정하면 못 바꿈 |
| `created_at` | timestamptz | (더함) |

**qz_contests**: 대회
| 열 | 형 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `setter_id` | uuid, `qz_profiles(user_id)` 참조 | 개최한 출제자 |
| `title` | text, 1~100자 | |
| `starts_at`, `ends_at` | timestamptz | 검사: `ends_at - starts_at`가 6분 이상 24시간 이하 |
| `created_at` | timestamptz | (더함) |

**qz_contest_sources**(더한 표): 대회의 자료. 응시자가 자료를 읽으면 답을 찾을 수 있으므로 대회 표와 나눠 출제자만 읽게 함
| 열 | 형 | 설명 |
|---|---|---|
| `contest_id` | uuid PK, `qz_contests(id)` 참조 | |
| `source_text` | text, 최대 2만 자 | 붙여 넣은 자료 |
| `updated_at` | timestamptz | |

**qz_questions**: 문항(초안과 승인 문항)
| 열 | 형 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `contest_id` | uuid, `qz_contests(id)` 참조 | |
| `body` | text | 본문 |
| `choices` | text[], 길이 4 | 섞기 전 순서 |
| `correct_choice` | smallint 1~4 | 섞기 전 번호 |
| `approved` | boolean, 기본 false | |
| `criterion` | text | (더함) 판단 기준 |
| `evidence` | text | (더함) 근거 문장 |
| `evidence_source` | text | (더함) 근거의 출처 |
| `origin` | text, `manual` 또는 `ai` | (더함) 손으로 넣음 / AI 초안 |
| `created_at` | timestamptz | (더함) |

**qz_attempts**: 응시
| 열 | 형 | 설명 |
|---|---|---|
| `id` | uuid PK | |
| `contest_id`, `player_id` | uuid | 유일 제약 `(contest_id, player_id)`: 한 대회 한 번 |
| `started_at` | timestamptz | DB가 `now()`로 넣음 |
| `submitted_at` | timestamptz, null이면 미제출 | DB가 `now()`로 넣음 |
| `score` | int, null이면 미제출 | DB가 계산 |
| `is_late` | boolean | (더함) 제한 시간 뒤 제출 |
| `leave_count` | int, 기본 0 | (더함) 화면 이탈 횟수 |
| `question_order` | uuid[] | (더함) 이 응시에 보일 문항 순서 |
| `choice_orders` | jsonb | (더함) 문항별 선택지 순서, 예 `{"문항id": [3,1,4,2]}` |

**qz_responses**: 답
| 열 | 형 | 설명 |
|---|---|---|
| `attempt_id` | uuid, `qz_attempts(id)` 참조 | PK `(attempt_id, question_id)` |
| `question_id` | uuid, `qz_questions(id)` 참조 | |
| `choice` | smallint 1~4 | 섞기 전 번호 |

관계: 출제자(qz_profiles) 1 — N 대회 — 1 자료, 대회 1 — N 문항, 대회 1 — N 응시, 응시자(qz_profiles) 1 — N 응시, 응시 1 — N 답 — 1 문항. ER 다이어그램은 보고서에 그린다.

### 4.2 표 권한(1단계)과 RLS(2단계)

모든 `qz_` 표에 RLS를 켠다. 표 권한은 아래만 준다. 쓰기 권한은 **아무 표에도 주지 않는다.**

| 표 | `anon` | `authenticated` | RLS 정책(select) |
|---|---|---|---|
| qz_profiles | 없음 | select | 자기 행만(`user_id = auth.uid()`) |
| qz_contests | select | select | 모두(대회 목록은 공개, F-01) |
| qz_contest_sources | 없음 | select | 그 대회 출제자만 |
| qz_questions | 없음 | select | 그 대회 출제자만(정답·근거 포함) |
| qz_attempts | 없음 | select | 자기 응시, 또는 그 대회 출제자 |
| qz_responses | 없음 | select | 자기 응시의 답만 |

응시자가 문항을 보는 길, 순위표, 내 답안, 출제자의 응시 목록은 모두 아래 DB 함수로만 간다.

### 4.3 DB 함수(RPC)

모두 `security definer`, `set search_path = ''`, `auth.uid()`로 부른 사람을 확인한다. 규칙을 어기면 `막힘: 까닭` 메시지로 예외를 낸다. 함수 실행 권한은 `public`에서 거두고, 필요한 역할에만 준다.

| 함수 | 부를 수 있는 역할 | 하는 일과 검사 |
|---|---|---|
| `qz_choose_role(display_name, role)` | authenticated | 프로필이 없을 때만 1행을 만듦(F-80: 역할 변경 불가) |
| `qz_create_contest(title, starts_at, ends_at)` | authenticated | 출제자만. 시작이 `now()` 이후, 길이 6분~24시간(F-10~12) |
| `qz_update_contest(id, title, starts_at, ends_at)` | authenticated | 자기 대회, 시작 전만. 같은 시각 검사(F-26) |
| `qz_save_source(contest_id, text)` | authenticated | 자기 대회, 시작 전만(F-20, F-26) |
| `qz_save_question(contest_id, question_id, body, choices, correct, criterion, evidence, evidence_source, origin)` | authenticated | 자기 대회, 시작 전만. `question_id`가 null이면 새 초안, 아니면 그 초안을 고치고 승인을 풀어 다시 초안으로 둠. 본문과 선택지 4개, 정답 1~4는 있어야 저장(F-21, F-25) |
| `qz_delete_question(question_id)` | authenticated | 자기 대회, 시작 전만 |
| `qz_approve_question(question_id)` | authenticated | 자기 대회, 시작 전만. 승인 규칙 4가지를 DB에서 검사(F-24) |
| `qz_unapprove_question(question_id)` | authenticated | 자기 대회, 시작 전만 |
| `qz_start_attempt(contest_id)` | authenticated | 응시자만, 남의 대회만, `starts_at ≤ now() < ends_at`, 승인 문항 5~20개, 그 대회 첫 응시(F-30, F-31). 문항 순서와 선택지 순서를 섞어 저장(F-34) |
| `qz_attempt_view(attempt_id)` | authenticated | 자기 응시만. 섞인 순서의 본문·선택지(정답 없음), 각 선택지의 섞기 전 번호, 시작 시각, 서버 현재 시각, 제출 여부, 이탈 횟수(F-32, F-33, F-37) |
| `qz_submit_attempt(attempt_id, answers jsonb)` | authenticated | 자기 응시, 아직 미제출. `submitted_at = now()`, `now() > started_at + 300초`면 지각·0점, 아니면 맞힌 수. 답은 그 응시 문항의 1~4만 받음(F-36~39, F-50) |
| `qz_record_leave(attempt_id)` | authenticated | 자기 응시, 미제출일 때 1 늘림(F-40) |
| `qz_my_result(contest_id)` | authenticated | 자기 응시의 점수·지각 여부와 문항별 내 답. 정답은 `now() ≥ ends_at + 5분`일 때만 넣음(F-52~56) |
| `qz_leaderboard(contest_id)` | anon, authenticated | 지각 아님·제출함인 응시만. `rank() over (score desc, elapsed asc)`, 이름·점수·풀이 시간(초, 버림)(F-60~63) |
| `qz_contest_attempts(contest_id)` | authenticated | 그 대회 출제자만. 응시마다 이름, 시작·제출 시각, 지각, 점수, 이탈 횟수(F-41) |

### 4.4 승인 규칙 검사(F-24)

`qz_approve_question`이 DB에서 검사하고, 서버 코드도 같은 규칙으로 먼저 안내한다(`src/lib/rules.ts`).
1. 본문이나 선택지에 「가장」, 「최초」, 「최고」, 「제일」, 「최대」, 「최소」 가운데 하나가 있으면 `criterion`이 비어 있지 않아야 함
2. `evidence`가 비어 있지 않고, 그 대회 자료에 그대로 들어 있어야 함. 붙여 넣으며 생긴 줄바꿈·여러 칸 공백 차이만 하나의 공백으로 맞춘 뒤 부분 문자열로 비교함
3. `evidence_source`가 비어 있지 않아야 함
4. 선택지 4개를 앞뒤 공백을 떼고 비교해 모두 달라야 함

### 4.5 시각

- 시각 칸 값에 시간대가 없으면(`2026-12-15T09:00`) 한국 시각으로 보고 `+09:00`을 붙인다. 시간대가 있으면 그대로 쓴다(F-11). 서버 코드 `src/lib/time.ts`
- 화면의 시각은 `Asia/Seoul`로 보인다
- 정답 공개 시각 = `ends_at + 5분`, 제한 시간 = `started_at + 300초`. 판단은 DB 함수의 `now()`로 한다

## 5. 화면과 경로

| 경로 | 누가 | 내용과 표지 |
|---|---|---|
| `/` | 모두 | 대회 목록 전부(`contest-link`), 로그인 안 했으면 로그인 양식(`login-email`, `login-password`, `login-submit`, `login-github`), 출제자에게 `contest-new`, 로그인했으면 `logout` |
| `/login` | 모두 | 첫 화면과 같은 로그인 양식 |
| `/auth/callback` | 깃허브 로그인 뒤 | 코드 교환 후 프로필이 없으면 `/onboarding`, 있으면 `/` |
| `/onboarding` | 프로필 없는 사용자 | 표시 이름, 역할(출제자/응시자) 한 번 고르기 |
| `/contests/new` | 출제자 | `contest-title`, `contest-starts`(datetime-local), `contest-ends`, `contest-save` |
| `/contests/[id]` | 모두 | 대회 이름, 시작·종료 시각(KST), 상태, `leaderboard-link`. 응시자: `start-attempt`(아직 응시 안 함) 또는 「이어 풀기」 링크(표지 없음), 제출했으면 `my-answers-link`. 출제자(자기 대회): `source-text`, `source-save`, `ai-draft`, 문항 양식(`question-*`), 초안 카드 목록, 승인 문항 목록, 「응시 목록」 링크. 페이지마다 `result` 1개 |
| `/contests/[id]/attempt` | 응시한 응시자 | 문항 전체(`attempt-question` 안에 `answer-choice` 4개), 남은 시간, 이탈 횟수 안내, `submit-answers`, `result` |
| `/contests/[id]/my` | 응시한 응시자 | `my-answers` 안에 `my-score`, `my-answer-row`(그 안에 `my-choice`, 공개 뒤 `correct-choice`) |
| `/contests/[id]/leaderboard` | 모두 | `leaderboard-row`(그 안에 `rank`, `name`, `score`, `elapsed`) |
| `/contests/[id]/attempts` | 그 대회 출제자 | 응시 목록, 행마다 `leave-count` |

모든 화면 아래쪽: `build-sha`(앞 7자리, 없으면 `local`), `submitter`(`1952 안나경`), 대회 목록으로 돌아가는 링크.

- 금지 동작 표시(F-70): 승인한 문항에는 `question-approve`를 두지 않는다. 그 밖의 금지 동작(시작 뒤 문항 저장, 응시 시간 밖의 응시 시작, 두 번째 제출 등)은 단추를 남겨 두고, 누르면 서버·DB가 거절해 `result`에 「막힘: 까닭」을 보인다. 그래야 화면 밖에서 보낸 요청과 같은 길로 막히는지 확인할 수 있다
- 초안 카드(F-23): `<article>` 1개 = 초안 1개. 그 안에 본문 글자(`<p>`), 선택지, 정답 번호, 기준·근거·출처, `question-approve`. 승인 문항은 따로 「승인한 문항」 목록에 두고 「승인 취소」 단추(표지 `question-unapprove`)를 둔다
- 응시 화면의 답 고르기(F-33, F-37): 라디오 단추 4개(`answer-choice`, value는 섞기 전 번호). 고른 값은 브라우저 `sessionStorage`에 두어 새로 고침해도 남게 하고, 제출할 때 한꺼번에 보낸다. 시간이 지나도 화면과 제출 단추를 그대로 둔다
- 화면 이탈(F-40): `visibilitychange`(hidden)와 `blur`가 일어나면 「화면 안 → 밖」으로 바뀔 때 한 번만 서버에 기록한다. 응시 화면에 횟수를 보인다

## 6. 로그인과 계정

- Supabase Auth: GitHub 공급자 켬(Client ID·secret은 사용자가 대시보드에 직접 입력). Site URL과 Redirect URLs에 배포 주소와 `http://localhost:3000`을 등록
- 이메일 가입(sign up)은 끔. 이메일 계정은 채점용 5개만 사용자가 대시보드의 Add user(Auto confirm)로 만들고, 비밀번호는 쪽지의 값을 사용자가 직접 입력한다
- 채점용 계정의 `qz_profiles` 행(표시 이름, 역할)은 Supabase MCP의 SQL로 넣는다. 비밀번호는 다루지 않는다
- 미들웨어: 로그인했는데 프로필이 없으면 `/onboarding`으로 보낸다

## 7. AI 문항 초안(F-22)

- 서버 액션이 부른 사람이 그 대회 출제자인지, 시작 전인지, 자료가 있는지 먼저 DB로 확인한다
- OpenRouter 무료 모델을 차례로 부른다(강의 6장): 지금 무료 목록을 받아(5분 캐시) 목록에 있는 후보만 시도. 429는 1번 다시 시도, 404·오류는 다음 모델. 한 번 누를 때 전체 50초 안에서 끝낸다
- 프롬프트: 자료만 근거로 4지선다 3개, JSON으로. 근거 문장은 자료에서 그대로 복사, 최상급 표현이 있으면 판단 기준
- 응답 JSON을 검사해 형식이 맞는 것만 `qz_save_question(origin='ai')`으로 초안 저장. 승인은 사람이 같은 규칙으로 한다
- 모두 실패하면 `result`에 「실패: AI 초안을 만들지 못했습니다. 아래 칸에 문항을 직접 넣어 주세요.」

## 8. 폴더 구조(예정)

```
src/app/            화면(경로별 page.tsx), 서버 액션(actions.ts)
src/components/     공통 화면 조각(바닥글, 로그인 양식, result 상자)
src/lib/supabase/   서버·브라우저용 Supabase 연결
src/lib/time.ts     KST 시각 처리
src/lib/rules.ts    승인 규칙(서버 안내용, DB와 같은 규칙)
src/lib/ai.ts       OpenRouter 호출과 실패 처리
supabase/migrations/ DB 구조·정책 SQL(바꿀 때마다 파일)
db/schema.sql       마감 판의 DB 정의(표, 제약, 정책, 함수)
tests/              Vitest 시험, DB 정책 시험 SQL
```

## 9. 남은 결정(구현하며 정함)

- 화면 꾸밈(색, 글꼴)은 단순하게: 읽기 쉬움과 표지 위치를 우선
- AI 초안 개수(3개)와 모델 후보 순서는 무료 목록 상황에 따라 바꿀 수 있음
