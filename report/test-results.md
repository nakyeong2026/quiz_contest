# 시험 결과

시험 계획은 `docs/TEST-PLAN.md`. 시각은 모두 한국 시각(KST).

## D. DB 정책 시험 1회차 (2026-12-11 금 22:43 KST)

- 시험한 DB: 마이그레이션 `supabase/migrations/20261211223000_qz_init.sql`(커밋 `d91824a`)을 Supabase MCP `apply_migration`으로 적용한 판
- 시험 파일: `tests/db/policy_tests.sql`(커밋 `6c5c9b4`)을 MCP `execute_sql`로 실행
- 방법: 한 트랜잭션 안에서 가짜 사용자 6명(이메일 `*@test.invalid`, 채점용 계정 아님)과 대회 6개를 만들고, `set local role anon/authenticated`와 `request.jwt.claims`로 로그인 안 함·응시자·출제자를 흉내 내어 요청을 보냄. 끝에 결과를 오류로 내보내 전체를 되돌림
- 결과: **PASS 93, FAIL 0**. 출력 원문은 `report/db-checks/20261211-2243-db-policy-tests.txt`
- 되돌림 확인(22:44): `auth.users`, `qz_profiles`, `qz_contests`, `qz_questions`, `qz_attempts`, `qz_ai_calls` 모두 0행

### 이 시험이 보여 주는 것과 못 보여 주는 것
- 보여 주는 것: DB 권한(grant), RLS, DB 함수의 검사가 역할별로 요청을 막거나 허락한다.
- 못 보여 주는 것: 이 시험은 MCP(postgres 권한)에서 역할을 바꿔 흉내 낸 것이다. 실제 브라우저에서 공개 키와 로그인 토큰으로 보낸 요청(B 유형)은 배포 뒤 따로 확인한다(`CLAUDE.md` DB 규칙).
- R-14a(응시자마다 순서가 다름)는 무작위라 우연히 같을 수 있다. 이번에는 4명 모두 서로 다른 순서였다.

### 권한 확인 (2026-12-11 22:40 KST, `report/db-checks/20261211-2240-grants.txt`)
- 표 7개 모두 RLS 켜짐
- 표 권한: anon은 `qz_contests` SELECT만, authenticated는 `qz_ai_calls`를 뺀 6개 표 SELECT만. INSERT·UPDATE·DELETE 권한은 없음
- 함수 실행 권한: anon은 `qz_leaderboard`만, authenticated는 `qz_` 함수 17개. `qz_private` 보조 함수는 둘 다 실행 못 함

### Supabase 보안 경고(advisor) 확인 (2026-12-11 22:45 KST, MCP `get_advisors security`)
| 경고 | 대상 | 판단 |
|---|---|---|
| RLS Enabled No Policy(INFO) | `qz_ai_calls` | 의도함. 이 표는 누구도 직접 읽거나 쓰지 않고 DB 함수(`qz_ai_begin`, `qz_ai_finish`)만 쓴다. 표 권한도 없음(위 H-14c 시험에서 42501) |
| anon이 SECURITY DEFINER 함수 실행(WARN) | `qz_leaderboard` 1개 | 의도함. 순위표는 로그인 없이도 보여야 하고(공고 2.3절 4번), 반환 열은 순위·표시 이름·점수·풀이 시간뿐이다(이메일·정답 없음) |
| authenticated가 SECURITY DEFINER 함수 실행(WARN) | `qz_` 함수 17개 | 의도함. 표에 쓰기 권한을 주지 않고 쓰기를 규칙 검사 함수로만 하는 설계(설계 1장 원칙 1). 각 함수는 첫 줄에서 로그인·주인·시각을 검사하고, 위 D 시험 93개로 막히는 것을 확인했다 |

## 깃허브 로그인 로컬 확인 (2026-12-11 금 23:51 KST, 커밋 `afe806d`, http://localhost:3000)
- 설정(사용자가 브라우저에서 직접): 깃허브 OAuth 앱 `quiz-contest`(Redirect URI = Supabase `/auth/v1/callback`), Supabase GitHub 공급자 켬(Client ID·secret은 사용자가 직접 입력, 대화·캡처에 없음), URL Configuration의 Site URL `http://localhost:3000`, Redirect URLs `http://localhost:3000/**`
- 앱 안 브라우저에서 `login-github`를 누르니 깃허브 「Sign in to GitHub to continue to quiz-contest」로 이동함(Claude 확인)
- 사용자 크롬에서 깃허브 로그인 → Authorize quiz-contest → `/onboarding` 도착 → 표시 이름 「퀴즈마스터」, 역할 출제자 저장
- DB 확인(MCP, 이메일은 출력 안 함): `qz_profiles` 1행 「퀴즈마스터 / setter / github」, 23:51:29 KST
- 아직: 배포 주소(Vercel)에서 같은 확인. 배포 뒤 Site URL과 Redirect URLs, 깃허브 Homepage URL에 배포 주소를 더해야 함
- 참고: Supabase 대시보드에 「12월 15일 23:15 ~ 16일 00:15 점검 예정」 띠가 보임(마감 뒤, 채점 기간과 겹칠 수 있음)
- Supabase Auth 가입 설정(사용자 캡처로 확인, 2026-12-11 23:58 KST 무렵): Allow new users to sign up 켜짐, Allow manual linking 꺼짐, Allow anonymous sign-ins 꺼짐, Confirm email 켜짐. 설계 6장과 같음

## 7~10단계 출제자 화면 로컬 확인 (2026-12-12 토 00:41~00:53 KST, 커밋 `a68adbe`, http://localhost:3000)
- 방법: 사용자가 앱 안 브라우저에서 깃허브로 로그인(퀴즈마스터, 출제자) → Claude가 그 창에서 단추를 누르고 `data-testid`로 결과 글을 읽음. DB 확인은 MCP(조회만)
- 대회 열기(`contest-new` → `/contests/new`)
  - 시작 00:36(지난 시각) → `result` 「막힘: 시작 시각은 지금 이후여야 합니다」
  - 00:53~00:58(5분) → 「막힘: 대회 길이는 6분 이상 24시간 이하여야 합니다」
  - 00:53~01:53 → 저장되어 대회 화면으로 이동. 화면 「2026-12-12 00:53 (한국 시각)」, DB `starts_at` = `2026-12-11 15:53:00+00`(= 00:53 KST)
- 자료 저장(`source-text`, `source-save`) → 「자료를 저장했습니다」
- 승인 규칙(공고 2.5절 3번), 규칙마다 하나씩 어긋난 초안의 `question-approve`를 누름
  - 최상급 + 판단 기준 없음 → 「막힘: 최상급 표현(…)이 있어 판단 기준이 필요합니다」
  - 근거가 자료와 다름(1444년) → 「막힘: 근거 문장이 대회 자료에 그대로 들어 있지 않습니다」
  - 출처 없음 → 「막힘: 근거의 출처를 넣어 주세요」
  - 선택지 「네 번째」와 「네 번째 」 → 「막힘: 선택지 4개가 서로 달라야 합니다」
- 규칙을 지킨 문항 5개 저장 → 본문이 보이는 카드의 `question-approve`로 승인 5개 성공. 자료의 여러 칸 공백(「가로질러   흐르는」)과 한 칸짜리 근거 문장이 같다고 판정됨
- 승인한 카드: `question-approve` 0개, `question-unapprove` 5개. 화면의 `result` 1개
- 승인한 문항 고치기(`?edit=`) → 「문항을 고쳤습니다. 고친 문항은 다시 초안이…」, 승인 5 → 4
- 자료에서 경복궁 줄을 빼고 저장 → 「근거 문장이 새 자료에 없는 승인 문항 1개는 다시 초안이 되었습니다」
- AI 초안(`ai-draft`) 1회: 35초, 「AI 초안 3개를 만들었습니다…」. 근거 문장은 자료에서 그대로 복사, 출처는 자료 안의 「시험용 자료(직접 씀)」. DB `qz_ai_calls` 1행 ok=true, `origin='ai'` 3개. AI 초안 1개를 승인해 승인 6개
- 표지 점검(공고 2.6.11항 코드, 대회 화면): ① logout, question-body, question-choice-1~4, question-correct, question-save, source-text, source-save, ai-draft, question-criterion, question-evidence, question-evidence-source, question-approve, result, leaderboard-link, build-sha, submitter ② question-unapprove(공고 2.6.5항 「승인 취소 단추를 두면 다른 표지를 붙임」에 따른 이름)
- 첫 화면: contest-new, contest-link, 상태 「시작 전」. 순위표·응시 목록 화면 열림(아직 응시 없음)
- 시험 방식에서 생긴 일(앱 결함 아님): 첫 스크립트가 저장 직후 아직 잠긴(`disabled`) 저장 단추를 눌러 문항 1개가 저장되지 않음. 스크립트가 단추가 풀릴 때까지 기다리게 고쳐 다시 넣음
- 대회 시작 뒤(00:53:31 KST, 상태 「진행 중」, 안내 띠 보임) 같은 화면에서 누름
  - 문항 저장, 승인, 승인 취소, 지우기, 대회 시각 고치기 → 모두 「막힘: 대회가 시작되어 문항, 정답, 시각을 바꿀 수 없습니다」
  - AI 초안 → 「실패: 대회가 시작되어 문항을 추가할 수 없습니다. AI 초안을 만들지 않았습니다.」, DB `qz_ai_calls`는 1행 그대로(모델을 부르지 않음)
  - 자료 저장 → 「자료를 저장했습니다」(공고 금지 목록에 없어 허용, PRD F-26)
  - DB: 문항 12개, 승인 6개, 시작 시각 00:53 그대로
- 아직: 응시자 화면(응시 시작, 응시, 제출, 지각, 내 답안, 순위표, 이탈 횟수)은 응시자 계정이 생긴 뒤 확인

## 채점용 계정 5개 (2026-12-12 토 01:25~01:28 KST)
- 사용자가 대시보드에서 5개를 만듦(Create new user, Auto Confirm User 켬, 비밀번호는 쪽지 값을 사용자가 직접 입력. Claude는 비밀번호를 보거나 다루지 않음)
- MCP 확인: 이메일 5개가 공고 4.2절 표와 같음, 5개 모두 `email_confirmed_at` 있음, 공급자 email
- 프로필은 `db/grading-profiles.sql`로 넣음: 출제자1·출제자2 setter, 응시자1~3 player (5행 반환)
- 아직: 각 계정이 쪽지의 비밀번호로 실제 로그인되는지는 사용자가 로그인해 봐야 확인됨
