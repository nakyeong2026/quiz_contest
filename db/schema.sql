-- =====================================================================
-- 공정한 온라인 퀴즈 대회 웹 앱: 마감 판 DB 정의(공고 2.7.2항)
-- 만든 방법: Supabase MCP execute_sql로 지금 DB의 카탈로그(pg_class, pg_attribute,
--   pg_constraint, pg_indexes, pg_policies, role_table_grants, has_function_privilege)를
--   읽어 SQL로 내보냄(2026-12-12 17:0x KST, Supabase 프로젝트 bvtbhebnebruoqdqajlv)
-- 적용한 마이그레이션: supabase/migrations/20261211223000_qz_init.sql,
--   supabase/migrations/20261212170000_qz_harden_checks.sql
-- DB 함수(qz_* RPC, qz_private 도우미)의 본문은 위 마이그레이션 파일에 있음
-- 2.7.3항 목록에서 바꾼 구조는 README.md 「DB 구조」에 적음
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 테이블과 제약
-- ---------------------------------------------------------------------
create table public.qz_profiles (
  user_id uuid not null,
  display_name text not null,
  role text not null,
  created_at timestamp with time zone not null default now(),
  constraint qz_profiles_pkey PRIMARY KEY (user_id),
  constraint qz_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint qz_profiles_display_name_check CHECK (((char_length(btrim(display_name)) >= 1) AND (char_length(btrim(display_name)) <= 40))),
  constraint qz_profiles_role_check CHECK ((role = ANY (ARRAY['setter'::text, 'player'::text])))
);

create table public.qz_contests (
  id uuid not null default gen_random_uuid(),
  setter_id uuid not null,
  title text not null,
  starts_at timestamp with time zone not null,
  ends_at timestamp with time zone not null,
  created_at timestamp with time zone not null default now(),
  constraint qz_contests_pkey PRIMARY KEY (id),
  constraint qz_contests_setter_id_fkey FOREIGN KEY (setter_id) REFERENCES qz_profiles(user_id),
  constraint qz_contests_length_chk CHECK ((((ends_at - starts_at) >= '00:06:00'::interval) AND ((ends_at - starts_at) <= '24:00:00'::interval))),
  constraint qz_contests_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 100)))
);

create table public.qz_contest_sources (
  contest_id uuid not null,
  source_text text not null default ''::text,
  updated_at timestamp with time zone not null default now(),
  constraint qz_contest_sources_pkey PRIMARY KEY (contest_id),
  constraint qz_contest_sources_contest_id_fkey FOREIGN KEY (contest_id) REFERENCES qz_contests(id) ON DELETE CASCADE,
  constraint qz_contest_sources_source_text_check CHECK ((char_length(source_text) <= 20000))
);

create table public.qz_questions (
  id uuid not null default gen_random_uuid(),
  contest_id uuid not null,
  body text not null,
  choices text[] not null,
  correct_choice smallint not null,
  approved boolean not null default false,
  criterion text not null default ''::text,
  evidence text not null default ''::text,
  evidence_source text not null default ''::text,
  origin text not null default 'manual'::text,
  created_at timestamp with time zone not null default now(),
  constraint qz_questions_pkey PRIMARY KEY (id),
  constraint qz_questions_contest_id_fkey FOREIGN KEY (contest_id) REFERENCES qz_contests(id) ON DELETE CASCADE,
  constraint qz_questions_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 1000))),
  constraint qz_questions_choices_chk CHECK (((array_ndims(choices) = 1) AND (array_lower(choices, 1) = 1) AND (array_length(choices, 1) = 4) AND (array_position(choices, NULL::text) IS NULL) AND ((char_length(btrim(choices[1])) >= 1) AND (char_length(btrim(choices[1])) <= 200)) AND ((char_length(btrim(choices[2])) >= 1) AND (char_length(btrim(choices[2])) <= 200)) AND ((char_length(btrim(choices[3])) >= 1) AND (char_length(btrim(choices[3])) <= 200)) AND ((char_length(btrim(choices[4])) >= 1) AND (char_length(btrim(choices[4])) <= 200)))),
  constraint qz_questions_correct_choice_check CHECK (((correct_choice >= 1) AND (correct_choice <= 4))),
  constraint qz_questions_criterion_check CHECK ((char_length(criterion) <= 500)),
  constraint qz_questions_evidence_check CHECK ((char_length(evidence) <= 1000)),
  constraint qz_questions_evidence_source_check CHECK ((char_length(evidence_source) <= 300)),
  constraint qz_questions_origin_check CHECK ((origin = ANY (ARRAY['manual'::text, 'ai'::text])))
);

create table public.qz_attempts (
  id uuid not null default gen_random_uuid(),
  contest_id uuid not null,
  player_id uuid not null,
  started_at timestamp with time zone not null default now(),
  submitted_at timestamp with time zone,
  score integer,
  is_late boolean not null default false,
  leave_count integer not null default 0,
  question_order uuid[] not null,
  choice_orders jsonb not null,
  constraint qz_attempts_once UNIQUE (contest_id, player_id),
  constraint qz_attempts_pkey PRIMARY KEY (id),
  constraint qz_attempts_contest_id_fkey FOREIGN KEY (contest_id) REFERENCES qz_contests(id) ON DELETE CASCADE,
  constraint qz_attempts_player_id_fkey FOREIGN KEY (player_id) REFERENCES qz_profiles(user_id),
  constraint qz_attempts_leave_count_check CHECK ((leave_count >= 0)),
  constraint qz_attempts_score_check CHECK ((score >= 0))
);

create table public.qz_responses (
  attempt_id uuid not null,
  question_id uuid not null,
  choice smallint not null,
  constraint qz_responses_pkey PRIMARY KEY (attempt_id, question_id),
  constraint qz_responses_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES qz_attempts(id) ON DELETE CASCADE,
  constraint qz_responses_question_id_fkey FOREIGN KEY (question_id) REFERENCES qz_questions(id),
  constraint qz_responses_choice_check CHECK (((choice >= 1) AND (choice <= 4)))
);

create table public.qz_ai_calls (
  id bigint not null generated always as identity,
  user_id uuid not null,
  contest_id uuid not null,
  called_at timestamp with time zone not null default now(),
  ok boolean,
  constraint qz_ai_calls_pkey PRIMARY KEY (id)
);

-- ---------------------------------------------------------------------
-- 2. 인덱스
-- ---------------------------------------------------------------------
CREATE INDEX qz_ai_calls_called_idx ON public.qz_ai_calls USING btree (called_at);
CREATE INDEX qz_attempts_player_idx ON public.qz_attempts USING btree (player_id);
CREATE INDEX qz_contests_setter_idx ON public.qz_contests USING btree (setter_id);
CREATE INDEX qz_contests_starts_idx ON public.qz_contests USING btree (starts_at);
CREATE INDEX qz_questions_contest_idx ON public.qz_questions USING btree (contest_id);

-- ---------------------------------------------------------------------
-- 3. 표 권한: anon·authenticated에는 select만(insert·update·delete 없음).
--    아래에 없는 권한은 모두 거둠. qz_ai_calls는 권한 없음(함수만 씀)
-- ---------------------------------------------------------------------
grant select on public.qz_contests to anon;
grant select on public.qz_contests to authenticated;
grant select on public.qz_profiles to authenticated;
grant select on public.qz_contest_sources to authenticated;
grant select on public.qz_questions to authenticated;
grant select on public.qz_attempts to authenticated;
grant select on public.qz_responses to authenticated;

-- ---------------------------------------------------------------------
-- 4. RLS: 모든 qz_ 표에 켬. select 정책만 있음(쓰기 정책 없음)
-- ---------------------------------------------------------------------
alter table public.qz_ai_calls enable row level security;
alter table public.qz_attempts enable row level security;
alter table public.qz_contest_sources enable row level security;
alter table public.qz_contests enable row level security;
alter table public.qz_profiles enable row level security;
alter table public.qz_questions enable row level security;
alter table public.qz_responses enable row level security;

create policy qz_profiles_select_own on public.qz_profiles
  as permissive for select to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)));

create policy qz_contests_select_all on public.qz_contests
  as permissive for select to anon, authenticated
  using (true);

create policy qz_sources_select_setter on public.qz_contest_sources
  as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM qz_contests c
  WHERE ((c.id = qz_contest_sources.contest_id) AND (c.setter_id = ( SELECT auth.uid() AS uid))))));

create policy qz_questions_select_setter on public.qz_questions
  as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM qz_contests c
  WHERE ((c.id = qz_questions.contest_id) AND (c.setter_id = ( SELECT auth.uid() AS uid))))));

create policy qz_attempts_select_own_or_setter on public.qz_attempts
  as permissive for select to authenticated
  using (((player_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM qz_contests c
  WHERE ((c.id = qz_attempts.contest_id) AND (c.setter_id = ( SELECT auth.uid() AS uid)))))));

create policy qz_responses_select_own on public.qz_responses
  as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM qz_attempts a
  WHERE ((a.id = qz_responses.attempt_id) AND (a.player_id = ( SELECT auth.uid() AS uid))))));

-- ---------------------------------------------------------------------
-- 5. DB 함수 실행 권한(모든 쓰기는 이 함수들만 함. 본문은 마이그레이션 파일)
--    qz_private 스키마의 도우미 함수는 anon·authenticated·public 모두 권한 없음
-- ---------------------------------------------------------------------
grant execute on function qz_leaderboard(uuid) to anon, authenticated;
grant execute on function qz_ai_begin(uuid) to authenticated;
grant execute on function qz_ai_finish(bigint,boolean) to authenticated;
grant execute on function qz_approve_question(uuid) to authenticated;
grant execute on function qz_attempt_view(uuid) to authenticated;
grant execute on function qz_choose_role(text,text) to authenticated;
grant execute on function qz_contest_attempts(uuid) to authenticated;
grant execute on function qz_create_contest(text,timestamp with time zone,timestamp with time zone) to authenticated;
grant execute on function qz_delete_question(uuid) to authenticated;
grant execute on function qz_my_result(uuid) to authenticated;
grant execute on function qz_record_leave(uuid) to authenticated;
grant execute on function qz_save_question(uuid,uuid,text,text[],integer,text,text,text,text) to authenticated;
grant execute on function qz_save_source(uuid,text) to authenticated;
grant execute on function qz_start_attempt(uuid) to authenticated;
grant execute on function qz_submit_attempt(uuid,jsonb) to authenticated;
grant execute on function qz_unapprove_question(uuid) to authenticated;
grant execute on function qz_update_contest(uuid,text,timestamp with time zone,timestamp with time zone) to authenticated;
