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

## 8~9단계 응시자 화면 로컬 확인 (2026-12-12 토 01:30~01:42 KST, 시험 대회 A)
- 사용자가 앱 안 브라우저에서 응시자1, 응시자2로 차례로 로그인(쪽지 비밀번호로 로그인되는 것 확인. Claude는 비밀번호를 넣거나 보지 않음)
- 응시자1(커밋 `6dbc542`, dev 서버)
  - 대회 화면 `start-attempt` → 응시 화면. 승인 문항 6개가 한 화면, 문항마다 `attempt-question` 안에 `answer-choice` 4개, 「다음」 단추 없음, 화면에 정답 정보 없음, 선택지 순서 섞임(예: 「한강」 원래 1번 → 3번째)
  - 답 6개 고른 뒤 새로 고침 → 고른 답 6개와 문항 순서 그대로
  - `submit-answers` → 「제출: 답안을 냈습니다. 점수 5점, 풀이 시간 70초」(경복궁 1문항 일부러 틀림). 두 번째 제출 → 「막힘: 이미 제출했습니다. 제출한 답안은 고칠 수 없습니다」
  - 내 답안: `my-score` 5, `my-answer-row` 6개(모두 `my-choice` 있음), 공개 전이라 `correct-choice` 0개, 행 안에 정답·오답·맞음·틀림·✓ 글 없음
  - 순위표: `1 / 응시자1 / 5 / 70`(rank·score·elapsed 숫자만). 대회 화면: `start-attempt` 없음, `my-answers-link` 1개
  - 화면 이탈: 앱 안 브라우저는 탭을 옮겨도 blur·visibilitychange를 보내지 않아(확인함) 같은 신호를 직접 보내 시험. 나감 1번 → 1회, 돌아오지 않고 또 나감 → 그대로, 돌아왔다 나감 → +1
  - 찾은 문제 2개 → 증거 `report/evidence/20261212-0132-*.txt`(커밋 `4f883d0`), 고침 `226b363`
    1. `/login`에 `logout` 표지 2개 → 고친 뒤 `/login`, `/`, 대회 화면, 내 답안 모두 1개
    2. 새로 고침(페이지를 떠남)이 화면 이탈로 1회 셈 → 고침은 응시자2로 확인(아래)
- 응시자2(커밋 `226b363`, dev 서버)
  - 응시 시작 01:35:52, 답 2개 고른 뒤 새로 고침 2번 → DB `leave_count` 0(고친 것 확인), 답 2개 그대로. 나감 신호 1번 → 1회
  - 제한 시간(01:40:52) 뒤 01:41:18에 응시 화면에 다시 들어감 → 문항 6개, 선택지 24개, 제출 단추 그대로, 「제한 시간(5분)이 지났습니다…」 안내
  - 제출 → 「지각: 제한 시간(5분)이 지나 지각 제출로 접수했습니다. 지각 제출은 0점이고 순위표에 오르지 않습니다(풀이 시간 325초)」
  - 내 답안 `my-score` 0, 순위표에는 응시자1만. 응시자가 `/attempts`를 열면 「막힘: 자기가 만든 대회의 응시 목록만 볼 수 있습니다」, `leave-count` 0개
  - DB: 응시자1 score 5, elapsed 70, leave 3 / 응시자2 is_late true, score 0, elapsed 325, leave 1, 응답 2행
- 아직: 정답 공개(01:58) 뒤 `correct-choice`, 출제자 화면의 응시 목록(`leave-count`), 진짜 탭 이동(배포 뒤 사용자 크롬), 응시자3·출제자1·출제자2 비밀번호 로그인
- 정답 공개(종료 01:53 + 5분) 뒤 01:58:16 KST, 응시자2의 내 답안: 「정답 공개 시각이 지나 정답을 함께 보입니다.」, `my-answer-row` 6개 모두 안에 `correct-choice` 있음(예: 「2. 서울을 가로질러… 내가 고른 답: 한강 (선택지 1번) 정답: 한강 (선택지 1번) · 맞음」, 고르지 않은 문항은 「고르지 않음 … 틀림」). 지각 제출도 제출한 응시라 정답이 공개됨

## Vercel 배포 (2026-12-12 토 15:00~15:40 KST)
- 사용자가 직접: Vercel 가입(깃허브, Hobby, 팀 이름 별명), Vercel 깃허브 앱은 **quiz_contest 저장소 하나만** 허용(Only select repositories), 프로젝트 `quiz-contest`, 환경 변수 3개(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `OPENROUTER_API_KEY`, Sensitive, Production and Preview). 오픈라우터 키는 사용자가 `.env.local`에서 직접 복사(대화·캡처에 없음). Supabase 통합(Add)은 누르지 않음
- 배포 주소: https://quiz-contest-khaki.vercel.app (Production, 32초 빌드)
- curl 확인: 첫 화면 200, 응답 지역 `icn1`, `build-sha` = `4edf5ca`, `submitter` = `1952 안나경`, 첫 화면 표지 login-email·login-password·login-submit·login-github·contest-link·build-sha·submitter, 보안 헤더(X-Frame-Options DENY, CSP frame-ancestors 'none', nosniff, Referrer-Policy, HSTS), X-Powered-By 없음
- `/contests/new` 로그인 안 함 → 307 `/login`, `/auth/callback?code=bad&next=//example.com` → 307 `/login?error=github`(다른 주소로 보내지 않음)
- 배포된 JS 파일 전부에서 `sk-or-` 0건
- 깃허브 로그인 설정: Supabase Site URL을 배포 주소로, Redirect URLs에 `https://quiz-contest-khaki.vercel.app/**` 더함(`http://localhost:3000/**`는 남김). 깃허브 OAuth 앱 Homepage URL을 배포 주소로(사용자)
- 사용자 크롬에서 배포 주소의 `login-github` → 깃허브 → 배포 앱으로 돌아와 「퀴즈마스터 (출제자)」, 화면 아래 커밋 `4edf5ca`(공고 2.6.2항 「인증 뒤 이 앱의 배포 주소로 복귀」)

## 배포 앱 전체 흐름 (2026-12-12 토 16:30~16:42 KST, https://quiz-contest-khaki.vercel.app)
- 출제자1(이메일 로그인, 사용자가 비밀번호 직접 입력) 앱 안 브라우저: 첫 화면 `contest-new` → 대회 B 「시험 대회 B(배포 확인용)」(id `7d346c39-9e61-4ce0-a00a-30365e90669e`, 16:37~17:07 KST) 만듦, 화면 시각 한국 시각으로 표시
- 자료 저장, 문항 5개 저장 → 5개 모두 `question-approve`로 승인(「문항을 승인했습니다」)
- `ai-draft`: 28초 만에 「AI 초안 3개를 만들었습니다…」 — Vercel 환경 변수의 오픈라우터 키 동작 확인. 근거 문장이 자료 문장 그대로
- 표지: `result` 1개, 초안 카드 3개 각 `question-approve` 1개, 승인 카드 5개 `question-approve` 0개, `build-sha` = `2936453`(기록 커밋을 push하자 Vercel이 자동 배포)
- 응시자3(사용자 **크롬**, 이메일 로그인): 16:37 응시 시작 → 답 고름 → 응시 중 화면을 **2번** 벗어남(사용자 진술) → 제출. 응시 화면 「화면을 벗어난 횟수 2회」, 「답안을 냈습니다…」
- 출제자1 `/contests/<B>/attempts`: 응시자3 / 16:37 / 제출 / 점수 2 / 190초 / `leave-count` **2** — 실제 크롬의 탭·창 이동이 이탈로 세어지고, 출제자 화면 숫자가 응시 화면과 같음
- 로그인 확인된 채점 계정: 출제자1(크롬과 앱 안 브라우저), 응시자3(크롬). 응시자1·2는 앞서 로컬에서 확인

## 보안 리뷰 반영 (2026-12-12 토 16:55~17:05 KST)
- security-reviewer 서브에이전트 리뷰(배포 `a3742f5` 기준): 큰 허점 없음, 고칠 만한 것 4가지 + 한계·참고 몇 가지. 모두 「추정」으로 보고됨
- 1번(승인 규칙 유니코드 우회)을 승인 검사 함수에 직접 넣어 확인 → **실제로 우회됨**. 고치기 전 증거 `report/evidence/20261212-1658-approval-unicode-bypass.txt`(커밋 `d28a0c1`)
- 고침: `supabase/migrations/20261212170000_qz_harden_checks.sql`을 Supabase MCP `apply_migration`으로 적용
  - `qz_private.norm`: NFKC + 폭 없는 글자(U+200B~U+200D, U+2060, U+FEFF, U+00AD) 지움 + 공백 정리
  - 최상급 표현을 정리한 글로 검사
  - `qz_ai_begin`: 세기 전에 `pg_advisory_xact_lock`(동시 요청이 한도를 넘는 것 막기. 동시 요청으로 넘는지는 실험하지 않았고 예방으로 넣음)
  - `qz_save_question`: 대회당 문항 50개까지. `qz_choose_role`: 표시 이름에 `@` 거절
- 고친 뒤 같은 SQL: A·B·C 「최상급 표현… 판단 기준이 필요합니다」, D·E 「선택지 4개가 서로 달라야 합니다」, 정상 문항 F 통과. 실행 권한: `qz_save_question`·`qz_choose_role`·`qz_ai_begin`은 `authenticated`만, `qz_private.norm`·`approval_problem`은 anon·authenticated·public 모두 없음
- 받아들이지 않은 것과 까닭
  - 4번(시작 뒤 자료 저장): 공고 2.2절이 시작 뒤 막으라는 것은 문항·정답·시각이고 자료는 아님. 시작 뒤 문항은 바뀌지 않으므로 그대로 둠
  - 2번(계정 여러 개로 공개 전 정오 알아내기): 공고 2.3절이 제출 즉시 점수를 보이라고 하므로 공고를 지키며 완전히 막을 수 없음. 이메일 확인을 켜 두어 계정 만들기를 어렵게 함. 보고서에 한계로 적음
  - 7번(로그인이 Vercel IP로 나감), 참고 항목(이탈 기록은 브라우저가 보고, setter_id 공개, DB 오류 원문 120자): 낮음. 보고서에 한계로 적음
  - 넓은 와일드카드 Redirect URL: 안내한 값은 `https://quiz-contest-khaki.vercel.app/**`와 `http://localhost:3000/**` 두 개이고 사용자가 「저장했다」고 알림. 대시보드 목록을 클로드가 직접 다시 보지는 않았음(아래 대시보드 확인에서 확인)
- 고친 뒤 앱 경로 확인(17:04 KST, 사용자 브라우저=앱 안 브라우저에 출제자2 로그인, 공개 키 + 로그인 토큰으로 RPC 직접 요청): 대회 C 「시험 대회 C(승인 검사 확인용)」(id `19e18d0f-ae37-4424-b2ea-43f8f1eed938`, 21:00~21:30 KST) 만들고 자료 저장 → 문항 저장 뒤 승인
  - B 분해형 「가장」·판단 기준 없음: 승인 400 「막힘: 최상급 표현(가장, 최초, 최고, 제일, 최대, 최소)이 있어 판단 기준이 필요합니다」
  - C 「가+U200B+장」·판단 기준 없음: 승인 400 같은 막힘
  - D 선택지 「서울」/「서울+U200B」: 승인 400 「막힘: 선택지 4개가 서로 달라야 합니다」
  - F 정상 문항: 승인 204(통과)
  - 출제자2 로그인도 이로써 앱 안 브라우저에서 확인(채점용 계정 5개 모두 로그인 확인 끝)

## 배포 앱 정답 공개 (대회 B, 종료 17:07 → 공개 17:12 KST, 응시자3, 앱 안 브라우저)
- 17:07:31(공개 전) `/contests/<B>/my`: `my-answers` 1, `my-score` 「2」, `my-answer-row` 5, `my-choice` 5, `correct-choice` **0**, 「맞음/틀림」 없음, 안내 「정답은 2026-12-12 17:12(한국 시각, 종료 5분 뒤)부터 보입니다」
- 17:12:12(공개 뒤, 새로 고침): `correct-choice` **5**, 다섯 줄 모두 `my-answer-row` 안에 `my-choice`와 `correct-choice`가 함께 있음. 표시: 화성/정답 목성 틀림, 1592년/1443년 틀림, 섭씨 100도/섭씨 100도 맞음, 네 번째/세 번째 틀림, 서울/서울 맞음 → 맞음 2개 = `my-score` 2

## Playwright MCP 배포 앱 시험 (2026-12-12 토 17:18~17:47 KST)
- 도구: 이 프로젝트 `.mcp.json`의 `playwright` 서버(`@playwright/mcp@0.0.87`, 창이 보이는 크롬). 쓴 도구는 `browser_navigate`, `browser_snapshot`, `browser_evaluate`, `browser_click`, `browser_run_code_unsafe`(로그인 안 한 화면 7곳을 차례로 열어 표지 세기), `browser_take_screenshot`. 앱 안 브라우저와 curl은 쓰지 않음
- 배포 `build-sha` = `5b01d7c`(시험 시작 때 `main`의 마지막 커밋과 같음). 모든 화면에서 같은 값
- 표지 점검 기준: `.claude/skills/testid-check/SKILL.md`의 공고 목록 45개 + 공고가 허용한 `question-unapprove`. 아래 모든 화면에서 「목록에 없는 이름」 0개
- 로그인: 채점용 계정 비밀번호는 클로드가 보거나 넣지 않음. Playwright 창에서 사용자가 직접 로그인했고, 클로드는 머리글 글자(「응시자1 (응시자)」, 「출제자1 (출제자)」)와 `logout` 1개로 로그인 상태를 확인함

### 로그인 안 함
- 첫 화면 `/`: `build-sha` 「5b01d7c」, `submitter` 「1952 안나경」(각 1개, 화면 맨 아래), `login-email`·`login-password`·`login-submit`·`login-github` 각 1개, `contest-link` 3개(대회 C·B·A, 시작 전 1·끝남 2 모두 보임), `logout`·`contest-new` 0개
- `/login`: 로그인 칸 4종 각 1개 + `build-sha`·`submitter`
- 대회 A·B·C 화면: `leaderboard-link`·`result`·`build-sha`·`submitter`, 「응시하려면 로그인하세요. 순위표는 로그인하지 않아도 볼 수 있습니다」
- 대회 B 화면에서 `leaderboard-link`를 눌러 순위표로 이동: `leaderboard-row` 1줄, 그 안에 `rank` 1 / `name` 응시자3 / `score` 2 / `elapsed` 190. 네 표지가 줄 안에 1개씩, 줄 밖에는 0개, `rank`·`score`·`elapsed`는 숫자만(정규식 `^\d+$`). 대회 A 순위표도 `leaderboard-row` 1줄
- 로그인이 필요한 주소 `/contests/<B>/attempts`, `/contests/<B>/my`, `/contests/new` → 모두 `/login`으로 보냄

### 응시자1 (사용자가 Playwright 창에서 로그인)
- 대회 B(끝남) 화면: `logout`·`leaderboard-link`·`start-attempt`·`result`·`build-sha`·`submitter`. 끝난 대회에도 「응시 시작」 단추가 보이지만, 눌러 보니 `result` 「막힘: 끝난 대회입니다」, `attempt-question` 0개(응시가 시작되지 않음) → 종료 뒤 응시 시작을 서버(DB 함수 `qz_start_attempt`)가 막음(시험 계획 R-11). 공고는 단추를 대회 화면에 두라고만 정하므로 단추가 보이는 것은 공고와 다르지 않다고 판단
- 순위표: 로그인 안 했을 때와 같음(1 / 응시자3 / 2 / 190)
- `/contests/<B>/attempts`(출제자만 보는 응시 목록): 「막힘: 자기가 만든 대회의 응시 목록만 볼 수 있습니다」, `leave-count` 0개
- `logout` 누름 → 첫 화면, 머리글 「로그인」, `login-email` 1개

### 출제자1 (사용자가 Playwright 창에서 로그인)
- 대회 B 화면(자기 대회): 문항 넣기 칸(`source-text`, `source-save`, `ai-draft`, `question-body`, `question-choice-1~4`, `question-correct`, `question-criterion`, `question-evidence`, `question-evidence-source`, `question-save`) 각 1개, 안내 「대회가 시작되어 문항, 정답, 시작·종료 시각을 바꿀 수 없습니다…」. `ai-draft`는 누르지 않음(무료 호출 한도)
- 카드 단위(`article`): AI 초안 카드 3장은 각각 `question-approve` 1개, 승인된 카드 5장은 `question-approve` 0개·`question-unapprove` 1개
- 「응시 목록」 링크 → `/contests/<B>/attempts`: 표 한 줄 「응시자3 | 2026-12-12 16:37 | 제출 | 2 | 190 | 2」, `leave-count` 1개 글 「2」(16:30 기록의 응시 화면 「화면을 벗어난 횟수 2회」와 같음). 캡처 `report/screens/playwright-mcp-attempts-B.png`(머리글 「출제자1 (출제자)」, 아래 「커밋 5b01d7c」)
- 남의 대회(출제자2의 대회 C) `/contests/<C>/attempts`: 「막힘: 자기가 만든 대회의 응시 목록만 볼 수 있습니다」, `leave-count` 0개

### 하지 않은 것
- 새 대회를 열어 문항 5개 승인 → 응시 → 제출하는 흐름은 Playwright MCP로 하지 않음(앞의 「배포 앱 전체 흐름」에서 앱 안 브라우저와 크롬으로 한 기록이 있음)
- `ai-draft`는 누르지 않음. 출제자2·응시자2·응시자3 계정은 이번 시험에서 쓰지 않음
- 시작한 대회의 문항·시각 바꾸기 거절은 Playwright MCP로 눌러 보지 않음(화면 안내 글만 확인)
- 공고와 다르게 동작하는 곳은 찾지 못함

## 보완 공지 6가지 마지막 대조 (2026-12-12 토 22:00~22:08 KST, 배포 `bc75abf`)
- 공고 파일: `docs/기말 과제 공고 261204.pdf`(커밋 `5d1b9f9`)에 보완 6가지 문장(「15초」, 「50개」, 「다음」 단추, 「자료가 비는」, 「다른 초안의 본문」, `app/docs/page.tsx`)이 모두 들어 있음(PyMuPDF로 글을 뽑아 찾음). `docs/`에는 261204.pdf와 261126.md가 있고 261126.pdf는 없음(공고는 PDF나 MD 하나를 넣으라고 함)
1. 제한 시간 뒤 다시 들어오기: 코드 확인. `qz_attempt_view`와 `qz_submit_attempt`(qz_init 마이그레이션)에 시각으로 막는 검사가 없고, 제출은 `is_late = now() > started_at + 300초`로 지각 기록. `AttemptForm`의 제출 단추는 `pending`일 때만 잠김. 앞서 실행한 시험(이 파일 「8~9단계」, 응시자2): 제한 시간 26초 뒤 다시 들어가 문항 6개·선택지 24개·제출 단추가 그대로였고 제출하면 「지각: …」
2. 대회 목록: 코드 확인. `src/app/page.tsx`의 조회에 `limit`·`range`·상태 거르기가 없음. 배포 첫 화면(curl, 로그인 안 함) `contest-link` 3개 = DB `qz_contests` 3행(MCP, 지금은 셋 다 끝남). 「더 보기」·쪽 나누기 없음. 대회 50개로는 시험하지 않음
3. 응시 화면: 코드(`AttemptForm.tsx` 169·173행)와 앞선 시험에서 문항 전체가 한 화면, `answer-choice`가 `attempt-question` 안, 「다음」 단추 없음
4. 자료 칸: 승인 규칙은 공고 2.5절 3번 그대로(고칠 것 없음)
5. 승인 단추: 코드(`src/app/contests/[id]/page.tsx` 209~212행, 322행)에서 초안 카드(`article`) 하나에 본문 글자(`<p>`)와 `question-approve` 1개. 승인한 카드에는 `question-approve` 없음. 배포 화면 캡처 `report/screens/app-03b-setter-drafts.png`에서도 같음
6. 앱 코드의 뜻: 마감 뒤에는 `*.md`, `docs/`, `report/`, `.claude/`, `tests/`, `*.test.*` 밖을 고치지 않음. `db/schema.sql`, `package.json`, `.mcp.json` 같은 설정 파일도 앱 코드이므로 마감 뒤 고치지 않음
- 결론: 6가지 모두 어긋나는 곳을 찾지 못함
