-- =====================================================================
-- 퀴즈 대회 앱 DB 첫 판(설계 docs/DESIGN.md 4장)
-- 원칙: 표에는 쓰기 권한을 주지 않고, 모든 쓰기는 규칙을 검사하는 DB 함수만 한다.
--       읽기는 RLS로 좁히고, 응시자에게는 정답을 뺀 값만 함수로 돌려준다.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. 보조 함수용 스키마(API에 노출되지 않음)
-- ---------------------------------------------------------------------
create schema if not exists qz_private;
revoke all on schema qz_private from public, anon, authenticated;

-- 새로 만드는 표·함수에 anon, authenticated 권한이 자동으로 붙지 않게 함(설계 4.2절)
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- ---------------------------------------------------------------------
-- 1. 표(공고 2.7.3항의 표·열 이름은 그대로, 더한 열은 설명에 표시)
-- ---------------------------------------------------------------------
create table public.qz_profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  role         text not null check (role in ('setter', 'player')),
  created_at   timestamptz not null default now()          -- 더한 열
);

create table public.qz_contests (
  id         uuid primary key default gen_random_uuid(),
  setter_id  uuid not null references public.qz_profiles(user_id),
  title      text not null check (char_length(btrim(title)) between 1 and 100),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),            -- 더한 열
  constraint qz_contests_length_chk
    check (ends_at - starts_at between interval '6 minutes' and interval '24 hours')
);
create index qz_contests_starts_idx on public.qz_contests (starts_at);
create index qz_contests_setter_idx on public.qz_contests (setter_id);

-- 더한 표: 대회의 자료. 응시자가 읽으면 답을 찾을 수 있어 대회 표와 나눔
create table public.qz_contest_sources (
  contest_id  uuid primary key references public.qz_contests(id) on delete cascade,
  source_text text not null default '' check (char_length(source_text) <= 20000),
  updated_at  timestamptz not null default now()
);

create table public.qz_questions (
  id              uuid primary key default gen_random_uuid(),
  contest_id      uuid not null references public.qz_contests(id) on delete cascade,
  body            text not null check (char_length(btrim(body)) between 1 and 1000),
  choices         text[] not null,
  correct_choice  smallint not null check (correct_choice between 1 and 4),
  approved        boolean not null default false,
  criterion       text not null default '' check (char_length(criterion) <= 500),        -- 더한 열
  evidence        text not null default '' check (char_length(evidence) <= 1000),        -- 더한 열
  evidence_source text not null default '' check (char_length(evidence_source) <= 300),  -- 더한 열
  origin          text not null default 'manual' check (origin in ('manual', 'ai')),      -- 더한 열
  created_at      timestamptz not null default now(),                                     -- 더한 열
  constraint qz_questions_choices_chk check (
    array_ndims(choices) = 1
    and array_lower(choices, 1) = 1
    and array_length(choices, 1) = 4
    and array_position(choices, null) is null
    and char_length(btrim(choices[1])) between 1 and 200
    and char_length(btrim(choices[2])) between 1 and 200
    and char_length(btrim(choices[3])) between 1 and 200
    and char_length(btrim(choices[4])) between 1 and 200
  )
);
create index qz_questions_contest_idx on public.qz_questions (contest_id);

create table public.qz_attempts (
  id             uuid primary key default gen_random_uuid(),
  contest_id     uuid not null references public.qz_contests(id) on delete cascade,
  player_id      uuid not null references public.qz_profiles(user_id),
  started_at     timestamptz not null default now(),
  submitted_at   timestamptz,
  score          int check (score >= 0),
  is_late        boolean not null default false,              -- 더한 열
  leave_count    int not null default 0 check (leave_count >= 0), -- 더한 열
  question_order uuid[] not null,                              -- 더한 열
  choice_orders  jsonb not null,                               -- 더한 열
  constraint qz_attempts_once unique (contest_id, player_id)
);
create index qz_attempts_player_idx on public.qz_attempts (player_id);

create table public.qz_responses (
  attempt_id  uuid not null references public.qz_attempts(id) on delete cascade,
  question_id uuid not null references public.qz_questions(id),
  choice      smallint not null check (choice between 1 and 4),
  primary key (attempt_id, question_id)
);

-- 더한 표: AI 초안 호출 기록(무료 호출 남용 막기)
create table public.qz_ai_calls (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  contest_id uuid not null,
  called_at  timestamptz not null default now(),
  ok         boolean
);
create index qz_ai_calls_called_idx on public.qz_ai_calls (called_at);

-- ---------------------------------------------------------------------
-- 2. 표 권한(1단계): 모두 거둔 뒤 select만 필요한 만큼 다시 줌
-- ---------------------------------------------------------------------
revoke all on table
  public.qz_profiles, public.qz_contests, public.qz_contest_sources, public.qz_questions,
  public.qz_attempts, public.qz_responses, public.qz_ai_calls
from public, anon, authenticated;

grant select on public.qz_contests to anon, authenticated;
grant select on public.qz_profiles, public.qz_contest_sources, public.qz_questions,
                public.qz_attempts, public.qz_responses
  to authenticated;
-- qz_ai_calls는 함수만 씀(권한 없음)

-- ---------------------------------------------------------------------
-- 3. RLS(2단계): 모든 표에 켜고 select 정책만 둠(쓰기 정책 없음)
-- ---------------------------------------------------------------------
alter table public.qz_profiles        enable row level security;
alter table public.qz_contests        enable row level security;
alter table public.qz_contest_sources enable row level security;
alter table public.qz_questions       enable row level security;
alter table public.qz_attempts        enable row level security;
alter table public.qz_responses       enable row level security;
alter table public.qz_ai_calls        enable row level security;

create policy qz_profiles_select_own on public.qz_profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

-- 대회 목록은 공개(PRD F-01). 대회 표에는 정답·자료가 없음
create policy qz_contests_select_all on public.qz_contests
  for select to anon, authenticated
  using (true);

create policy qz_sources_select_setter on public.qz_contest_sources
  for select to authenticated
  using (exists (select 1 from public.qz_contests c
                 where c.id = contest_id and c.setter_id = (select auth.uid())));

create policy qz_questions_select_setter on public.qz_questions
  for select to authenticated
  using (exists (select 1 from public.qz_contests c
                 where c.id = contest_id and c.setter_id = (select auth.uid())));

create policy qz_attempts_select_own_or_setter on public.qz_attempts
  for select to authenticated
  using (player_id = (select auth.uid())
         or exists (select 1 from public.qz_contests c
                    where c.id = contest_id and c.setter_id = (select auth.uid())));

create policy qz_responses_select_own on public.qz_responses
  for select to authenticated
  using (exists (select 1 from public.qz_attempts a
                 where a.id = attempt_id and a.player_id = (select auth.uid())));

-- ---------------------------------------------------------------------
-- 4. 보조 함수(qz_private, API에 노출 안 됨)
-- ---------------------------------------------------------------------

-- 비교용 정규화: NFC, 줄바꿈·여러 칸 공백을 공백 하나로, 앞뒤 공백 제거(설계 4.4절)
create or replace function qz_private.norm(t text)
returns text
language sql immutable
set search_path = ''
as $$
  select btrim(regexp_replace(normalize(coalesce(t, ''), NFC), '\s+', ' ', 'g'));
$$;

create or replace function qz_private.has_superlative(t text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(t, '') ~ '(가장|최초|최고|제일|최대|최소)';
$$;

-- 부른 사람 확인: 로그인 안 함, 익명 로그인, 프로필 없음을 막음(설계 1장 원칙 5)
create or replace function qz_private.current_profile(out uid uuid, out role text)
language plpgsql stable
security definer
set search_path = ''
as $$
begin
  uid := auth.uid();
  if uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인은 쓸 수 없습니다';
  end if;
  select p.role into role from public.qz_profiles p where p.user_id = uid;
  if role is null then
    raise exception '막힘: 먼저 역할을 골라 주세요';
  end if;
end;
$$;

-- 자기 대회인지 확인하고 대회 행을 잠금. p_before_start면 시작 전인지도 확인(공고 2.2절 3번)
create or replace function qz_private.lock_owned_contest(p_contest_id uuid, p_uid uuid, p_before_start boolean)
returns public.qz_contests
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.qz_contests;
begin
  select * into c from public.qz_contests where id = p_contest_id for update;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if c.setter_id is distinct from p_uid then
    raise exception '막힘: 자기가 만든 대회만 바꿀 수 있습니다';
  end if;
  if p_before_start and now() >= c.starts_at then
    raise exception '막힘: 대회가 시작되어 문항, 정답, 시각을 바꿀 수 없습니다';
  end if;
  return c;
end;
$$;

-- 승인 규칙 검사(공고 2.5절 3번). 문제가 없으면 null
create or replace function qz_private.approval_problem(q public.qz_questions, src text)
returns text
language plpgsql stable
set search_path = ''
as $$
declare
  n_distinct int;
begin
  if qz_private.has_superlative(q.body || ' ' || array_to_string(q.choices, ' '))
     and qz_private.norm(q.criterion) = '' then
    return '최상급 표현(가장, 최초, 최고, 제일, 최대, 최소)이 있어 판단 기준이 필요합니다';
  end if;
  if char_length(qz_private.norm(q.evidence)) < 5 then
    return '근거 문장을 5자 이상 넣어 주세요';
  end if;
  if qz_private.norm(src) = '' then
    return '대회 자료가 저장되어 있지 않아 근거를 확인할 수 없습니다';
  end if;
  if position(qz_private.norm(q.evidence) in qz_private.norm(src)) = 0 then
    return '근거 문장이 대회 자료에 그대로 들어 있지 않습니다';
  end if;
  if qz_private.norm(q.evidence_source) = '' then
    return '근거의 출처를 넣어 주세요';
  end if;
  select count(distinct qz_private.norm(x)) into n_distinct from unnest(q.choices) as x;
  if n_distinct < 4 then
    return '선택지 4개가 서로 달라야 합니다';
  end if;
  return null;
end;
$$;

revoke all on all functions in schema qz_private from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. API 함수(public, /rest/v1/rpc 로 부름)
-- ---------------------------------------------------------------------

-- 역할 고르기: 프로필이 없을 때 한 번만(공고 2.1절, 2.3절 5번)
create or replace function public.qz_choose_role(p_display_name text, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_display_name, ''));
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인은 쓸 수 없습니다';
  end if;
  if p_role is null or p_role not in ('setter', 'player') then
    raise exception '막힘: 역할은 출제자(setter) 또는 응시자(player)여야 합니다';
  end if;
  if char_length(v_name) not between 1 and 40 then
    raise exception '막힘: 표시 이름은 1~40자여야 합니다';
  end if;
  insert into public.qz_profiles (user_id, display_name, role)
  values (v_uid, v_name, p_role)
  on conflict (user_id) do nothing;
  if not found then
    raise exception '막힘: 역할은 이미 정했으며 바꿀 수 없습니다';
  end if;
end;
$$;

-- 대회 개최(공고 2.2절 1·3번)
create or replace function public.qz_create_contest(p_title text, p_starts_at timestamptz, p_ends_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  v_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
begin
  select * into me from qz_private.current_profile();
  if me.role is distinct from 'setter' then
    raise exception '막힘: 출제자만 대회를 열 수 있습니다';
  end if;
  if char_length(v_title) not between 1 and 100 then
    raise exception '막힘: 대회 이름은 1~100자여야 합니다';
  end if;
  if p_starts_at is null or p_ends_at is null then
    raise exception '막힘: 시작 시각과 종료 시각을 넣어 주세요';
  end if;
  if p_starts_at <= now() then
    raise exception '막힘: 시작 시각은 지금 이후여야 합니다';
  end if;
  if p_ends_at - p_starts_at not between interval '6 minutes' and interval '24 hours' then
    raise exception '막힘: 대회 길이는 6분 이상 24시간 이하여야 합니다';
  end if;
  if (select count(*) from public.qz_contests
      where setter_id = me.uid and created_at > now() - interval '24 hours') >= 30 then
    raise exception '막힘: 24시간 안에 만들 수 있는 대회(30개)를 다 만들었습니다';
  end if;
  insert into public.qz_contests (setter_id, title, starts_at, ends_at)
  values (me.uid, v_title, p_starts_at, p_ends_at)
  returning id into v_id;
  insert into public.qz_contest_sources (contest_id) values (v_id);
  return v_id;
end;
$$;

-- 대회 고치기: 자기 대회, 시작 전만
create or replace function public.qz_update_contest(p_contest_id uuid, p_title text, p_starts_at timestamptz, p_ends_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  v_title text := btrim(coalesce(p_title, ''));
begin
  select * into me from qz_private.current_profile();
  perform qz_private.lock_owned_contest(p_contest_id, me.uid, true);
  if char_length(v_title) not between 1 and 100 then
    raise exception '막힘: 대회 이름은 1~100자여야 합니다';
  end if;
  if p_starts_at is null or p_ends_at is null or p_starts_at <= now() then
    raise exception '막힘: 시작 시각은 지금 이후여야 합니다';
  end if;
  if p_ends_at - p_starts_at not between interval '6 minutes' and interval '24 hours' then
    raise exception '막힘: 대회 길이는 6분 이상 24시간 이하여야 합니다';
  end if;
  update public.qz_contests
     set title = v_title, starts_at = p_starts_at, ends_at = p_ends_at
   where id = p_contest_id;
end;
$$;

-- 자료 저장: 자기 대회. 시작 전이면 근거가 사라진 승인 문항의 승인을 풂(PRD F-25)
create or replace function public.qz_save_source(p_contest_id uuid, p_text text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  c public.qz_contests;
  v_text text := coalesce(p_text, '');
  v_unapproved int := 0;
begin
  select * into me from qz_private.current_profile();
  c := qz_private.lock_owned_contest(p_contest_id, me.uid, false);
  if char_length(v_text) > 20000 then
    raise exception '막힘: 자료는 2만 자까지 넣을 수 있습니다';
  end if;
  insert into public.qz_contest_sources (contest_id, source_text, updated_at)
  values (p_contest_id, v_text, now())
  on conflict (contest_id) do update set source_text = excluded.source_text, updated_at = now();
  if now() < c.starts_at then
    update public.qz_questions q
       set approved = false
     where q.contest_id = p_contest_id
       and q.approved
       and position(qz_private.norm(q.evidence) in qz_private.norm(v_text)) = 0;
    get diagnostics v_unapproved = row_count;
  end if;
  return v_unapproved;
end;
$$;

-- 문항 저장(새 초안 또는 고치기): 자기 대회, 시작 전만. 고치면 다시 초안(PRD F-21, F-25)
create or replace function public.qz_save_question(
  p_contest_id uuid,
  p_question_id uuid,
  p_body text,
  p_choices text[],
  p_correct int,
  p_criterion text,
  p_evidence text,
  p_evidence_source text,
  p_origin text default 'manual'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  v_qcontest uuid;
  v_id uuid;
  v_body text := btrim(coalesce(p_body, ''));
  v_choices text[];
  i int;
begin
  select * into me from qz_private.current_profile();
  if p_question_id is not null then
    -- 문항 행에서 대회를 읽어 검사(남의 대회 문항 고치기 막기)
    select contest_id into v_qcontest from public.qz_questions where id = p_question_id;
    if not found then
      raise exception '막힘: 문항이 없습니다';
    end if;
    if v_qcontest is distinct from p_contest_id then
      raise exception '막힘: 이 대회의 문항이 아닙니다';
    end if;
  end if;
  perform qz_private.lock_owned_contest(p_contest_id, me.uid, true);

  if char_length(v_body) not between 1 and 1000 then
    raise exception '막힘: 본문은 1~1000자여야 합니다';
  end if;
  if p_choices is null or array_ndims(p_choices) is distinct from 1 or array_length(p_choices, 1) is distinct from 4 then
    raise exception '막힘: 선택지는 4개여야 합니다';
  end if;
  v_choices := array[]::text[];
  for i in array_lower(p_choices, 1) .. array_upper(p_choices, 1) loop
    if p_choices[i] is null or char_length(btrim(p_choices[i])) not between 1 and 200 then
      raise exception '막힘: 선택지는 각각 1~200자여야 합니다';
    end if;
    v_choices := v_choices || btrim(p_choices[i]);
  end loop;
  if p_correct is null or p_correct not between 1 and 4 then
    raise exception '막힘: 정답은 1~4 가운데 하나여야 합니다';
  end if;
  if char_length(coalesce(p_criterion, '')) > 500
     or char_length(coalesce(p_evidence, '')) > 1000
     or char_length(coalesce(p_evidence_source, '')) > 300 then
    raise exception '막힘: 판단 기준은 500자, 근거 문장은 1000자, 출처는 300자까지입니다';
  end if;
  if coalesce(p_origin, 'manual') not in ('manual', 'ai') then
    raise exception '막힘: 문항 출처 구분이 잘못되었습니다';
  end if;

  if p_question_id is null then
    insert into public.qz_questions
      (contest_id, body, choices, correct_choice, approved, criterion, evidence, evidence_source, origin)
    values
      (p_contest_id, v_body, v_choices, p_correct, false,
       btrim(coalesce(p_criterion, '')), btrim(coalesce(p_evidence, '')),
       btrim(coalesce(p_evidence_source, '')), coalesce(p_origin, 'manual'))
    returning id into v_id;
  else
    update public.qz_questions
       set body = v_body, choices = v_choices, correct_choice = p_correct, approved = false,
           criterion = btrim(coalesce(p_criterion, '')), evidence = btrim(coalesce(p_evidence, '')),
           evidence_source = btrim(coalesce(p_evidence_source, ''))
     where id = p_question_id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- 문항 지우기: 자기 대회, 시작 전만
create or replace function public.qz_delete_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  v_contest uuid;
begin
  select * into me from qz_private.current_profile();
  select contest_id into v_contest from public.qz_questions where id = p_question_id;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  perform qz_private.lock_owned_contest(v_contest, me.uid, true);
  delete from public.qz_questions where id = p_question_id;
end;
$$;

-- 승인: 자기 대회, 시작 전만, 승인 규칙 4가지 검사(공고 2.5절 3번)
create or replace function public.qz_approve_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  q public.qz_questions;
  v_src text;
  v_problem text;
begin
  select * into me from qz_private.current_profile();
  select * into q from public.qz_questions where id = p_question_id;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  perform qz_private.lock_owned_contest(q.contest_id, me.uid, true);
  select * into q from public.qz_questions where id = p_question_id for update;
  if q.approved then
    raise exception '막힘: 이미 승인한 문항입니다';
  end if;
  select source_text into v_src from public.qz_contest_sources where contest_id = q.contest_id;
  v_problem := qz_private.approval_problem(q, coalesce(v_src, ''));
  if v_problem is not null then
    raise exception '막힘: %', v_problem;
  end if;
  update public.qz_questions set approved = true where id = p_question_id;
end;
$$;

-- 승인 취소: 자기 대회, 시작 전만
create or replace function public.qz_unapprove_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  v_contest uuid;
begin
  select * into me from qz_private.current_profile();
  select contest_id into v_contest from public.qz_questions where id = p_question_id;
  if not found then
    raise exception '막힘: 문항이 없습니다';
  end if;
  perform qz_private.lock_owned_contest(v_contest, me.uid, true);
  update public.qz_questions set approved = false where id = p_question_id;
end;
$$;

-- 응시 시작(공고 2.2절 3·4·7번, 2.1절 마지막 문장)
create or replace function public.qz_start_attempt(p_contest_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  c public.qz_contests;
  n int;
  v_order uuid[];
  v_choice_orders jsonb;
  v_id uuid;
begin
  select * into me from qz_private.current_profile();
  select * into c from public.qz_contests where id = p_contest_id for share;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if c.setter_id = me.uid then
    raise exception '막힘: 자기가 만든 대회에는 응시할 수 없습니다';
  end if;
  if now() < c.starts_at then
    raise exception '막힘: 아직 시작하지 않은 대회입니다';
  end if;
  if now() >= c.ends_at then
    raise exception '막힘: 끝난 대회입니다';
  end if;
  if exists (select 1 from public.qz_attempts where contest_id = p_contest_id and player_id = me.uid) then
    raise exception '막힘: 이미 응시한 대회입니다. 한 대회에는 한 번만 응시할 수 있습니다';
  end if;
  select count(*) into n from public.qz_questions where contest_id = p_contest_id and approved;
  if n < 5 or n > 20 then
    raise exception '막힘: 승인한 문항이 5~20개일 때만 응시할 수 있습니다(지금 %개)', n;
  end if;

  -- 승인한 문항만, 응시자마다 순서를 섞음(공고 2.2절 2·7번)
  select array_agg(id order by random()) into v_order
    from public.qz_questions where contest_id = p_contest_id and approved;
  select jsonb_object_agg(q.id::text,
           (select jsonb_agg(x order by random()) from generate_series(1, 4) as x))
    into v_choice_orders
    from public.qz_questions q
   where q.contest_id = p_contest_id and q.approved;

  insert into public.qz_attempts (contest_id, player_id, question_order, choice_orders)
  values (p_contest_id, me.uid, v_order, v_choice_orders)
  on conflict (contest_id, player_id) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception '막힘: 이미 응시한 대회입니다. 한 대회에는 한 번만 응시할 수 있습니다';
  end if;
  return v_id;
end;
$$;

-- 응시 화면: 자기 응시만, 정답·근거 없이 섞인 순서로(공고 2.2절 4·5·7번, 2.3절 1번)
create or replace function public.qz_attempt_view(p_attempt_id uuid)
returns table (
  q_position     int,
  question_id    uuid,
  body           text,
  choice_numbers int[],
  choice_texts   text[],
  contest_id     uuid,
  started_at     timestamptz,
  server_now     timestamptz,
  submitted_at   timestamptz,
  is_late        boolean,
  leave_count    int
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  a public.qz_attempts;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into a from public.qz_attempts t where t.id = p_attempt_id and t.player_id = v_uid;
  if not found then
    raise exception '막힘: 자기 응시만 볼 수 있습니다';
  end if;
  return query
    select o.pos::int,
           q.id,
           q.body,
           array(select (e.v)::int from jsonb_array_elements_text(a.choice_orders -> q.id::text)
                   with ordinality as e(v, k) order by e.k),
           array(select q.choices[(e.v)::int] from jsonb_array_elements_text(a.choice_orders -> q.id::text)
                   with ordinality as e(v, k) order by e.k),
           a.contest_id, a.started_at, now(), a.submitted_at, a.is_late, a.leave_count
      from unnest(a.question_order) with ordinality as o(qid, pos)
      join public.qz_questions q on q.id = o.qid
     order by o.pos;
end;
$$;

-- 제출: 한 번만 성공, 지각이면 0점, 점수는 DB가 계산(공고 2.2절 4·5·6번)
create or replace function public.qz_submit_attempt(p_attempt_id uuid, p_answers jsonb)
returns table (score int, is_late boolean, elapsed int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  a public.qz_attempts;
  k text;
  v text;
  v_score int := 0;
  v_late boolean;
  v_submitted timestamptz;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into a from public.qz_attempts t where t.id = p_attempt_id and t.player_id = v_uid;
  if not found then
    raise exception '막힘: 자기 응시만 제출할 수 있습니다';
  end if;
  if a.submitted_at is not null then
    raise exception '막힘: 이미 제출했습니다. 제출한 답안은 고칠 수 없습니다';
  end if;

  -- 답 검사: 객체, 크기, 그 응시의 문항만, 값 1~4만
  if p_answers is null then
    p_answers := '{}'::jsonb;
  end if;
  if jsonb_typeof(p_answers) is distinct from 'object' or pg_column_size(p_answers) > 20000 then
    raise exception '막힘: 답안 형식이 잘못되었습니다';
  end if;
  if (select count(*) from jsonb_object_keys(p_answers)) > 20 then
    raise exception '막힘: 답안 형식이 잘못되었습니다';
  end if;
  for k, v in select key, value #>> '{}' from jsonb_each(p_answers) loop
    if k !~ '^[0-9a-fA-F-]{36}$' or not (k::uuid = any (a.question_order)) then
      raise exception '막힘: 이 응시의 문항이 아닌 답이 있습니다';
    end if;
    if v is null or v !~ '^[1-4]$' then
      raise exception '막힘: 답은 1~4 가운데 하나여야 합니다';
    end if;
  end loop;

  -- 한 번만 성공하는 제출(동시에 두 번 보내도 하나만 됨)
  update public.qz_attempts t
     set submitted_at = now(),
         is_late = now() > t.started_at + interval '300 seconds',
         score = 0
   where t.id = p_attempt_id and t.player_id = v_uid and t.submitted_at is null
  returning t.submitted_at, t.is_late into v_submitted, v_late;
  if not found then
    raise exception '막힘: 이미 제출했습니다. 제출한 답안은 고칠 수 없습니다';
  end if;

  insert into public.qz_responses (attempt_id, question_id, choice)
  select p_attempt_id, (e.key)::uuid, (e.value #>> '{}')::smallint
    from jsonb_each(p_answers) as e;

  if not v_late then
    select count(*) into v_score
      from public.qz_responses r
      join public.qz_questions q on q.id = r.question_id
     where r.attempt_id = p_attempt_id and r.choice = q.correct_choice;
    update public.qz_attempts set score = v_score where id = p_attempt_id;
  end if;

  return query select v_score, v_late, floor(extract(epoch from v_submitted - a.started_at))::int;
end;
$$;

-- 화면 이탈 기록: 자기 응시, 제출 전, 1씩 올리기만(공고 2.2절 8번)
create or replace function public.qz_record_leave(p_attempt_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  update public.qz_attempts
     set leave_count = leave_count + 1
   where id = p_attempt_id and player_id = v_uid and submitted_at is null
  returning leave_count into v_count;
  if not found then
    raise exception '막힘: 진행 중인 자기 응시에만 기록할 수 있습니다';
  end if;
  return v_count;
end;
$$;

-- 내 답안: 정답은 제출했고 정답 공개 시각(종료 + 5분)이 지났을 때만(공고 2.3절 1~3번)
create or replace function public.qz_my_result(p_contest_id uuid)
returns table (
  attempt_id     uuid,
  submitted      boolean,
  is_late        boolean,
  score          int,
  elapsed        int,
  revealed       boolean,
  reveal_at      timestamptz,
  q_position     int,
  question_id    uuid,
  body           text,
  choices        text[],
  my_choice      int,
  correct_choice int
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  a public.qz_attempts;
  c public.qz_contests;
  v_revealed boolean;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into c from public.qz_contests where id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  select * into a from public.qz_attempts t where t.contest_id = p_contest_id and t.player_id = v_uid;
  if not found then
    raise exception '막힘: 이 대회에 응시한 기록이 없습니다';
  end if;
  v_revealed := a.submitted_at is not null and now() >= c.ends_at + interval '5 minutes';
  return query
    select a.id,
           a.submitted_at is not null,
           a.is_late,
           a.score,
           case when a.submitted_at is null then null
                else floor(extract(epoch from a.submitted_at - a.started_at))::int end,
           v_revealed,
           c.ends_at + interval '5 minutes',
           o.pos::int,
           q.id,
           q.body,
           q.choices,
           r.choice::int,
           case when v_revealed then q.correct_choice::int else null end
      from unnest(a.question_order) with ordinality as o(qid, pos)
      join public.qz_questions q on q.id = o.qid
      left join public.qz_responses r on r.attempt_id = a.id and r.question_id = q.id
     order by o.pos;
end;
$$;

-- 순위표: 제한 시간 안에 제출한 응시만, 정수 초로 동점 처리(공고 2.3절 4번)
create or replace function public.qz_leaderboard(p_contest_id uuid)
returns table (rank int, display_name text, score int, elapsed int)
language sql stable
security definer
set search_path = ''
as $$
  with done as (
    select p.display_name,
           a.score,
           floor(extract(epoch from a.submitted_at - a.started_at))::int as elapsed
      from public.qz_attempts a
      join public.qz_profiles p on p.user_id = a.player_id
     where a.contest_id = p_contest_id
       and a.submitted_at is not null
       and not a.is_late
  )
  select (rank() over (order by d.score desc, d.elapsed asc))::int, d.display_name, d.score, d.elapsed
    from done d
   order by 1, 2;
$$;

-- 출제자의 응시 목록(화면 이탈 횟수 포함, 공고 2.2절 8번)
create or replace function public.qz_contest_attempts(p_contest_id uuid)
returns table (
  attempt_id   uuid,
  display_name text,
  started_at   timestamptz,
  submitted_at timestamptz,
  is_late      boolean,
  score        int,
  elapsed      int,
  leave_count  int
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  if not exists (select 1 from public.qz_contests c where c.id = p_contest_id and c.setter_id = v_uid) then
    raise exception '막힘: 자기가 만든 대회의 응시 목록만 볼 수 있습니다';
  end if;
  return query
    select a.id, p.display_name, a.started_at, a.submitted_at, a.is_late, a.score,
           case when a.submitted_at is null then null
                else floor(extract(epoch from a.submitted_at - a.started_at))::int end,
           a.leave_count
      from public.qz_attempts a
      join public.qz_profiles p on p.user_id = a.player_id
     where a.contest_id = p_contest_id
     order by a.started_at;
end;
$$;

-- AI 초안 호출 허락과 기록(설계 7장). 시작 뒤면 막힘(서버가 「실패」 안내로 바꿔 보임)
create or replace function public.qz_ai_begin(p_contest_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  v_id bigint;
begin
  select * into me from qz_private.current_profile();
  perform qz_private.lock_owned_contest(p_contest_id, me.uid, true);
  if (select count(*) from public.qz_ai_calls
      where user_id = me.uid and called_at > now() - interval '24 hours') >= 10 then
    raise exception '막힘: 오늘 AI 초안 횟수(10회)를 다 썼습니다';
  end if;
  if (select count(*) from public.qz_ai_calls where called_at > now() - interval '24 hours') >= 30 then
    raise exception '막힘: 오늘 앱 전체의 AI 초안 횟수를 다 썼습니다';
  end if;
  insert into public.qz_ai_calls (user_id, contest_id) values (me.uid, p_contest_id)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.qz_ai_finish(p_call_id bigint, p_ok boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  update public.qz_ai_calls set ok = p_ok where id = p_call_id and user_id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------
-- 6. 함수 실행 권한: public의 qz_ 함수에서 모두 거둔 뒤 필요한 역할에만
-- ---------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'qz\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end;
$$;

grant execute on function public.qz_leaderboard(uuid) to anon, authenticated;
grant execute on function
  public.qz_choose_role(text, text),
  public.qz_create_contest(text, timestamptz, timestamptz),
  public.qz_update_contest(uuid, text, timestamptz, timestamptz),
  public.qz_save_source(uuid, text),
  public.qz_save_question(uuid, uuid, text, text[], int, text, text, text, text),
  public.qz_delete_question(uuid),
  public.qz_approve_question(uuid),
  public.qz_unapprove_question(uuid),
  public.qz_start_attempt(uuid),
  public.qz_attempt_view(uuid),
  public.qz_submit_attempt(uuid, jsonb),
  public.qz_record_leave(uuid),
  public.qz_my_result(uuid),
  public.qz_contest_attempts(uuid),
  public.qz_ai_begin(uuid),
  public.qz_ai_finish(bigint, boolean)
to authenticated;
