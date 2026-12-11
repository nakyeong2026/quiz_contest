# 구현 계획: 공정한 온라인 퀴즈 대회 웹 앱

- 작성: 2026-12-11(금) KST, 2단계(구현 계획)
- 근거: `docs/PRD.md`, `docs/DESIGN.md`. 시험 항목은 `docs/TEST-PLAN.md`
- 마감: 2026-12-14(월) 23:59 KST. 목표는 12/14 21:00까지 제출을 마치는 것

## 진행 원칙

- 단계마다 커밋하고 푸시한다. 커밋을 합치거나 이력을 덮어쓰지 않는다.
- 클로드의 결과에서 틀린 곳을 찾으면 고치기 전에 커밋하고 `/evidence`로 증거를 남긴 뒤 고친 커밋을 따로 만든다(`CLAUDE.md`).
- 화면을 고친 뒤에는 `/testid-check`(스킬)로 표지를 점검한다.
- 큰 단계가 끝날 때마다 `security-reviewer` 에이전트로 허점을 검토하고, 지적마다 받아들였는지와 근거를 `report/review-log.md`에 적는다.
- 에이전트 파일(`.claude/agents/`)은 이 세션 도중에 만들어 이 세션에서는 에이전트 이름으로 바로 부를 수 없었다. 그래서 범용 에이전트에게 그 파일의 지침을 읽고 따르게 해서 맡긴다.

## 단계와 할 일

| 단계 | 할 일 | 맡는 곳 | 끝의 모습 | 예정 |
|---|---|---|---|---|
| 3 뼈대 | Next.js(TypeScript) 프로젝트 만들기, Supabase 연결 코드, 바닥글(`build-sha`, `submitter`), `vercel.json`(icn1), `.env.example` | backend-developer, frontend-developer | `npm run build` 통과, 첫 화면에 바닥글 | 12/12 오전 |
| 4 DB | 표 6개, 제약, 표 권한, RLS, DB 함수 15개를 마이그레이션 SQL로 만들고 Supabase MCP로 적용 | backend-developer | `supabase/migrations/*.sql`, MCP로 표·정책 목록 확인 | 12/12 오전 |
| 5 DB 정책 시험 | 역할을 바꿔 가며 금지 요청이 막히는지 SQL로 시험(`tests/db/*.sql`) | qa-engineer, security-reviewer | 시험 결과 원문 저장 | 12/12 낮 |
| 6 로그인 | 이메일·비밀번호 로그인, 깃허브 로그인 단추, `/auth/callback`, `/onboarding`(역할 고르기), 로그아웃, 미들웨어 | backend-developer, frontend-developer | 로컬에서 로그인·역할 고르기 | 12/12 낮 |
| 7 대회와 문항 | 대회 개최, 자료 저장, 문항 양식, 초안 카드와 승인·승인 취소, 시작 뒤 막힘 | frontend-developer, backend-developer | 로컬에서 대회 만들고 문항 5개 승인 | 12/12 오후 |
| 8 응시 | 응시 시작·이어 풀기, 문항 전체 한 화면, 섞기, 남은 시간, 화면 이탈 기록, 제출·지각 | frontend-developer, backend-developer | 로컬에서 응시·제출, 지각 제출 | 12/12 저녁 |
| 9 결과 | 내 답안(공개 전후), 순위표(동점 1,1,3), 출제자 응시 목록(`leave-count`) | frontend-developer | 로컬에서 세 화면 확인 | 12/12 저녁 |
| 10 AI 초안 | OpenRouter 호출, 실패 처리(다시 시도, 다른 모델), 초안 저장, 「실패」 안내 | ai-integration-specialist | 성공 1회와 실패 안내 확인 | 12/13 오전 |
| 11 배포 | 깃허브 OAuth App·Supabase GitHub 공급자 설정(사용자), Vercel 가져오기·환경 변수(사용자), URL Configuration | 사용자(안내: 클로드) | 배포 주소에서 깃허브 로그인 | 12/13 오전 |
| 12 채점용 계정 | 사용자가 대시보드에서 5개 만들기(비밀번호는 쪽지 값), 클로드가 MCP로 `qz_profiles` 행 넣기 | 사용자, 클로드 | 5개 계정으로 로그인 확인 | 12/13 오전 |
| 13 시험과 고침 | `docs/TEST-PLAN.md` 실행: Vitest, DB 정책 시험, Playwright MCP로 배포 앱, 사용자 브라우저 콘솔 거절 확인. 실패는 증거를 남기고 고침 | qa-engineer, security-reviewer, 사용자 | 시험 결과표, 증거 파일 | 12/13 낮~저녁 |
| 14 문서 | `README.md`(주소, 쓰는 법, 접근 제한 방식, 바꾼 DB 구조), `db/schema.sql`(MCP로 내보냄), `CLAUDE.md` 보강 | product-manager | 문서 커밋 | 12/13 저녁 |
| 15 보고서 | `report/` 보고서(서론·본문·결론, 사례, ER 다이어그램, MCP 화면, 깃허브 로그인 과정) → PDF | 사용자, 클로드 | `report/*.pdf` | 12/14 |
| 16 제출 | `git tag final`, `git push origin main --tags`, `git clone . ../제출용`, `tar`로 zip, `.git/HEAD` 확인, 대화 기록 내보내기 | 사용자, 클로드 | e-class 제출 | 12/14 21:00 전 |

## 위험과 대비

| 위험 | 대비 |
|---|---|
| 무료 AI 모델이 막힘(하루 50회, 다른 앱과 함께 씀) | 실패 처리와 「실패」 안내가 기본 기능이므로, 실패해도 점수 항목은 지켜짐. 시험 호출은 아낌 |
| 깃허브 로그인 주소 설정 실수 | 강의 8.5.2.1목 순서대로, 화면을 보며 한 칸씩 확인 |
| 시각(KST) 해석 실수 | `src/lib/time.ts` Vitest 시험, 배포 앱에서 대회를 만들어 화면 시각 확인 |
| Supabase 무료 프로젝트 일시정지 | 마감 전후와 채점 기간(12/15~16) 아침에 대시보드 상태 확인 |
| 마감 뒤 수정 감점 | 12/14 23:59 뒤로는 `main`, Vercel, Supabase를 건드리지 않음 |
