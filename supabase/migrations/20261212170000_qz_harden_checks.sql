-- 보안 리뷰(2026-12-12) 반영: 승인 검사 유니코드 우회 막기, AI 횟수 동시 요청 막기,
-- 대회당 문항 수 상한, 표시 이름에 이메일 꼴 막기.
-- 고치기 전 증거: report/evidence/20261212-1658-approval-unicode-bypass.txt (커밋 d28a0c1)

-- 1. 비교용 정리: 호환 글자를 하나로(NFKC: 분해형·전각 → 보통 글자),
--    폭 없는 글자(U+200B~U+200D, U+2060, U+FEFF)와 줄 바꿈 가능 하이픈(U+00AD) 지움, 공백 하나로
create or replace function qz_private.norm(t text)
returns text
language sql immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
           regexp_replace(normalize(coalesce(t, ''), NFKC), '[​-‍⁠﻿­]', '', 'g'),
           '\s+', ' ', 'g'));
$$;

-- 2. 승인 검사: 최상급 표현을 정리한 글로 검사(전에는 원문을 검사해 분해형·폭 없는 글자로 우회됨)
create or replace function qz_private.approval_problem(q public.qz_questions, src text)
returns text
language plpgsql stable
set search_path = ''
as $$
declare
  n_distinct int;
begin
  if qz_private.has_superlative(qz_private.norm(q.body) || ' ' || qz_private.norm(array_to_string(q.choices, ' ')))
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

-- 3. AI 호출 시작: 세기 전에 잠금(동시 요청이 함께 세어 한도를 넘는 것 막기)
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
  perform pg_advisory_xact_lock(hashtext('qz_ai_calls'));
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

-- 4. 역할 고르기: 표시 이름에 이메일 꼴(@)을 받지 않음(순위표에 이메일이 보이지 않게, 공고 2.3절)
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
  if position('@' in v_name) > 0 then
    raise exception '막힘: 표시 이름에는 @를 쓸 수 없습니다(이메일이 순위표에 보이지 않게)';
  end if;
  insert into public.qz_profiles (user_id, display_name, role)
  values (v_uid, v_name, p_role)
  on conflict (user_id) do nothing;
  if not found then
    raise exception '막힘: 역할은 이미 정했으며 바꿀 수 없습니다';
  end if;
end;
$$;

-- 5. 문항 저장: 대회당 문항(초안 포함) 50개까지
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

  if p_question_id is null
     and (select count(*) from public.qz_questions where contest_id = p_contest_id) >= 50 then
    raise exception '막힘: 한 대회에 문항(초안 포함)은 50개까지 넣을 수 있습니다';
  end if;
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

-- create or replace는 기존 실행 권한을 그대로 둠. qz_private 함수는 여전히 public·anon·authenticated에 권한 없음
revoke all on function qz_private.norm(text), qz_private.approval_problem(public.qz_questions, text)
  from public, anon, authenticated;
