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
