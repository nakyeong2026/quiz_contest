-- =====================================================================
-- DB 정책 시험(docs/TEST-PLAN.md의 D 유형)
-- 실행: Supabase MCP execute_sql에 이 파일 내용을 그대로 넣는다.
-- 방식: 한 트랜잭션 안에서 가짜 사용자와 대회를 만들고, set local role과
--       request.jwt.claims로 anon·응시자·출제자를 흉내 내어 요청을 보낸다.
--       마지막에 결과 전체를 오류 메시지로 내보내므로 트랜잭션이 통째로 되돌려진다
--       (DB에 시험 데이터가 남지 않음). 오류 메시지가 곧 시험 결과다.
-- 판정: blocked = 「막힘:」 오류 또는 권한 없음(42501), denied = 권한 없음(42501)만,
--       ok = 오류 없음, eq:값 = 오류 없고 결과가 그 값과 같음
-- =====================================================================
do $main$
declare
  s1 uuid := '10000000-0000-4000-8000-000000000001';
  s2 uuid := '10000000-0000-4000-8000-000000000002';
  p1 uuid := '20000000-0000-4000-8000-000000000001';
  p2 uuid := '20000000-0000-4000-8000-000000000002';
  p3 uuid := '20000000-0000-4000-8000-000000000003';
  nn uuid := '30000000-0000-4000-8000-000000000001';  -- 프로필 없는 로그인 사용자
  ca uuid; cb uuid := gen_random_uuid(); cc uuid := gen_random_uuid(); cd uuid := gen_random_uuid();
  ce uuid := gen_random_uuid(); cf uuid := gen_random_uuid();
  qa1 uuid; qa2 uuid; qa3 uuid; qa4 uuid; qa5 uuid; qa6 uuid; qb1 uuid;
  ap1 uuid; ap2 uuid; ap3 uuid; af uuid;
  ans_b jsonb; ans_f jsonb; dq uuid[]; fq uuid[];
  o text := '';
  i int;
  npass int; nfail int;
begin
  -- 시험 도우미: 한 사람으로 SQL 하나를 실행하고 PASS/FAIL 한 줄을 돌려줌
  create function pg_temp.qt(p_id text, p_who text, p_uid uuid, p_sql text, p_expect text)
  returns text language plpgsql as $f$
  declare v text; st text; msg text; ok boolean;
  begin
    begin
      if p_who = 'anon' then
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
        set local role anon;
      else
        perform set_config('request.jwt.claims',
          json_build_object('sub', p_uid, 'role', 'authenticated', 'is_anonymous', false)::text, true);
        set local role authenticated;
      end if;
      execute p_sql into v;
      reset role;
      st := 'ok'; msg := coalesce(v, 'null');
    exception when others then
      reset role;
      st := case when sqlstate = '42501' then 'denied'
                 when sqlerrm like '막힘%' then 'blocked' else 'error' end;
      msg := sqlstate || ' ' || sqlerrm;
    end;
    ok := case
      when p_expect = 'blocked' then st in ('blocked', 'denied')
      when p_expect = 'denied' then st = 'denied'
      when p_expect = 'ok' then st = 'ok'
      when p_expect like 'eq:%' then st = 'ok' and msg = substr(p_expect, 4)
      else false end;
    return case when ok then 'PASS ' else 'FAIL ' end || p_id || ' [' || p_who || '] 기대=' || p_expect
           || ' 실제=' || st || ' ' || left(msg, 90) || chr(10);
  end;
  $f$;

  create function pg_temp.ck(p_id text, p_ok boolean, p_detail text)
  returns text language sql as $f$
    select case when coalesce(p_ok, false) then 'PASS ' else 'FAIL ' end || p_id || ' [postgres] ' || p_detail || chr(10);
  $f$;

  -- ---------- 준비: 가짜 사용자(채점용 계정과 다름) ----------
  insert into auth.users (id, email) values
    (s1, 'setter-a@test.invalid'), (s2, 'setter-b@test.invalid'),
    (p1, 'player-a@test.invalid'), (p2, 'player-b@test.invalid'), (p3, 'player-c@test.invalid'),
    (nn, 'noprofile@test.invalid');
  insert into public.qz_profiles (user_id, display_name, role) values
    (s1, '시험출제A', 'setter'), (s2, '시험출제B', 'setter'),
    (p1, '시험응시A', 'player'), (p2, '시험응시B', 'player'), (p3, '시험응시C', 'player');

  -- 진행 중 대회 B(승인 5개), C(승인 4개), E(승인 21개), 끝난 대회 D, 막 끝난 대회 F
  insert into public.qz_contests (id, setter_id, title, starts_at, ends_at) values
    (cb, s1, '시험B 진행중', now() - interval '1 minute', now() + interval '1 hour'),
    (cc, s1, '시험C 승인4', now() - interval '1 minute', now() + interval '1 hour'),
    (ce, s1, '시험E 승인21', now() - interval '1 minute', now() + interval '1 hour'),
    (cd, s1, '시험D 끝남', now() - interval '2 hours', now() - interval '1 hour'),
    (cf, s1, '시험F 막끝남', now() - interval '30 minutes', now() - interval '60 seconds');
  insert into public.qz_contest_sources (contest_id, source_text)
    select x, '시험 자료' from unnest(array[cb, cc, ce, cd, cf]) as x;
  for i in 1..5 loop
    insert into public.qz_questions (contest_id, body, choices, correct_choice, approved, evidence, evidence_source)
    values (cb, '문항B' || i, array['가' || i, '나' || i, '다' || i, '라' || i], ((i - 1) % 4) + 1, true, '시험 자료', '출처'),
           (cd, '문항D' || i, array['가' || i, '나' || i, '다' || i, '라' || i], 1, true, '시험 자료', '출처'),
           (cf, '문항F' || i, array['가' || i, '나' || i, '다' || i, '라' || i], 2, true, '시험 자료', '출처');
  end loop;
  for i in 1..4 loop
    insert into public.qz_questions (contest_id, body, choices, correct_choice, approved)
    values (cc, '문항C' || i, array['가', '나', '다', '라'], 1, true);
  end loop;
  for i in 1..21 loop
    insert into public.qz_questions (contest_id, body, choices, correct_choice, approved)
    values (ce, '문항E' || i, array['가', '나', '다', '라'], 1, true);
  end loop;
  select id into qb1 from public.qz_questions where contest_id = cb limit 1;
  select jsonb_object_agg(id::text, correct_choice) into ans_b from public.qz_questions where contest_id = cb;
  select array_agg(id), jsonb_object_agg(id::text, 2) into fq, ans_f from public.qz_questions where contest_id = cf;
  select array_agg(id) into dq from public.qz_questions where contest_id = cd;

  -- 끝난 대회 D의 응시 기록: 3점 100초, 3점 100.4초(정수로 100), 2점 50초, 미제출 1명
  insert into public.qz_attempts (contest_id, player_id, started_at, submitted_at, score, question_order, choice_orders) values
    (cd, p1, now() - interval '110 minutes', now() - interval '110 minutes' + interval '100 seconds', 3, dq, '{}'),
    (cd, p2, now() - interval '110 minutes', now() - interval '110 minutes' + interval '100.4 seconds', 3, dq, '{}'),
    (cd, p3, now() - interval '110 minutes', now() - interval '110 minutes' + interval '50 seconds', 2, dq, '{}'),
    (cd, s2, now() - interval '100 minutes', null, null, dq, '{}');
  -- 막 끝난 대회 F: 종료 60초 전보다 앞서(120초 전) 시작한 응시
  insert into public.qz_attempts (contest_id, player_id, started_at, question_order, choice_orders)
  values (cf, p2, now() - interval '120 seconds', fq, '{}') returning id into af;

  -- ---------- 1. 읽기 권한(RLS, 표 권한) ----------
  o := o || pg_temp.qt('H-01a 로그인 안 함이 문항(정답) 읽기', 'anon', null, $q$select count(*)::text from public.qz_questions$q$, 'denied');
  o := o || pg_temp.qt('H-01b 응시자가 문항(정답) 읽기', 'player', p1, $q$select count(*)::text from public.qz_questions$q$, 'eq:0');
  o := o || pg_temp.qt('H-02 응시자가 대회 자료 읽기', 'player', p1, $q$select count(*)::text from public.qz_contest_sources$q$, 'eq:0');
  o := o || pg_temp.qt('K-1 로그인 안 함도 대회 목록 읽기', 'anon', null, $q$select count(*)::text from public.qz_contests where title like '시험%'$q$, 'eq:5');
  o := o || pg_temp.qt('H-07c 응시자가 남의 프로필 읽기', 'player', p1, $q$select count(*)::text from public.qz_profiles$q$, 'eq:1');

  -- ---------- 2. 로그인·역할 ----------
  o := o || pg_temp.qt('H-09a 로그인 안 함이 대회 개최', 'anon', null, $q$select public.qz_create_contest('x', now() + interval '1 hour', now() + interval '2 hours')::text$q$, 'denied');
  o := o || pg_temp.qt('H-09b 로그인 안 함이 응시 시작', 'anon', null, format($q$select public.qz_start_attempt(%L)::text$q$, cb), 'denied');
  o := o || pg_temp.qt('H-09c 프로필 없는 사용자가 대회 개최', 'noprofile', nn, $q$select public.qz_create_contest('x', now() + interval '1 hour', now() + interval '2 hours')::text$q$, 'blocked');
  o := o || pg_temp.qt('H-06a 응시자가 자기 역할을 출제자로 update', 'player', p1, format($q$with u as (update public.qz_profiles set role = 'setter' where user_id = %L returning 1) select count(*)::text from u$q$, p1), 'denied');
  o := o || pg_temp.qt('H-06b 응시자가 역할 고르기 두 번', 'player', p1, $q$select public.qz_choose_role('다시', 'setter')::text$q$, 'blocked');
  o := o || pg_temp.qt('H-06c 프로필 표에 직접 insert', 'noprofile', nn, format($q$with u as (insert into public.qz_profiles (user_id, display_name, role) values (%L, 'x', 'setter') returning 1) select count(*)::text from u$q$, nn), 'denied');
  o := o || pg_temp.qt('K-2 프로필 없는 사용자가 역할 고르기', 'noprofile', nn, $q$select public.qz_choose_role('새사용자', 'player')::text$q$, 'ok');

  -- ---------- 3. 대회 개최(시각 규칙) ----------
  o := o || pg_temp.qt('R-01 시작 시각을 과거로', 'setter', s1, $q$select public.qz_create_contest('x', now() - interval '1 minute', now() + interval '1 hour')::text$q$, 'blocked');
  o := o || pg_temp.qt('R-02a 대회 길이 5분', 'setter', s1, $q$select public.qz_create_contest('x', now() + interval '1 hour', now() + interval '65 minutes')::text$q$, 'blocked');
  o := o || pg_temp.qt('R-02b 대회 길이 25시간', 'setter', s1, $q$select public.qz_create_contest('x', now() + interval '1 hour', now() + interval '26 hours')::text$q$, 'blocked');
  o := o || pg_temp.qt('R-02c 대회 길이 6분', 'setter', s1, $q$select (public.qz_create_contest('x6', now() + interval '1 hour', now() + interval '66 minutes') is not null)::text$q$, 'eq:true');
  o := o || pg_temp.qt('R-02d 대회 길이 24시간', 'setter', s1, $q$select (public.qz_create_contest('x24', now() + interval '1 hour', now() + interval '25 hours') is not null)::text$q$, 'eq:true');
  o := o || pg_temp.qt('R-04a 응시자가 대회 개최', 'player', p1, $q$select public.qz_create_contest('x', now() + interval '1 hour', now() + interval '2 hours')::text$q$, 'blocked');
  o := o || pg_temp.qt('K-3 출제자가 대회 개최', 'setter', s1, $q$select (public.qz_create_contest('시험A 시작전', now() + interval '1 hour', now() + interval '2 hours') is not null)::text$q$, 'eq:true');
  select id into ca from public.qz_contests where title = '시험A 시작전';

  -- ---------- 4. 문항 저장·승인(시작 전 대회 A) ----------
  o := o || pg_temp.qt('R-04b 응시자가 문항 저장', 'player', p1, format($q$select public.qz_save_question(%L, null, '본문', array['1','2','3','4'], 1, '', '', '')::text$q$, ca), 'blocked');
  o := o || pg_temp.qt('R-05a 출제자B가 출제자A 대회에 문항 저장', 'setter', s2, format($q$select public.qz_save_question(%L, null, '본문', array['1','2','3','4'], 1, '', '', '')::text$q$, ca), 'blocked');
  o := o || pg_temp.qt('R-05b 출제자B가 출제자A 대회 자료 저장', 'setter', s2, format($q$select public.qz_save_source(%L, '가로채기')::text$q$, ca), 'blocked');
  o := o || pg_temp.qt('K-4 출제자A 자료 저장', 'setter', s1, format($q$select public.qz_save_source(%L, '서울은 대한민국의 수도이다. 한라산은 남한에서 가장 높은 산이다.')::text$q$, ca), 'eq:0');
  o := o || pg_temp.qt('K-5 출제자A 문항 저장', 'setter', s1, format($q$select (public.qz_save_question(%L, null, '대한민국의 수도는?', array['서울','부산','대구','광주'], 1, '', '서울은 대한민국의 수도이다', '시험 자료 1문장') is not null)::text$q$, ca), 'eq:true');
  select id into qa1 from public.qz_questions where contest_id = ca and body = '대한민국의 수도는?';
  o := o || pg_temp.qt('R-05c 출제자B가 출제자A 문항 승인', 'setter', s2, format($q$select public.qz_approve_question(%L)::text$q$, qa1), 'blocked');
  o := o || pg_temp.qt('R-05d 출제자B가 문항 번호로 남의 문항 수정(IDOR)', 'setter', s2, format($q$select public.qz_save_question(%L, %L, '바꿈', array['1','2','3','4'], 2, '', '', '')::text$q$, ca, qa1), 'blocked');
  o := o || pg_temp.qt('K-6 출제자A 문항 승인', 'setter', s1, format($q$select public.qz_approve_question(%L)::text$q$, qa1), 'ok');

  -- 준비용 문항은 출제자A로 만든다(postgres로 실행하되 auth.uid()가 출제자A가 되게 함)
  perform set_config('request.jwt.claims', json_build_object('sub', s1, 'role', 'authenticated')::text, true);
  perform public.qz_save_question(ca, null, '남한에서 가장 높은 산은?', array['한라산','지리산','설악산','북한산'], 1, '', '한라산은 남한에서 가장 높은 산이다', '시험 자료 2문장');
  select id into qa2 from public.qz_questions where contest_id = ca and body = '남한에서 가장 높은 산은?';
  o := o || pg_temp.qt('R-06a 최상급 표현을 기준 없이 승인', 'setter', s1, format($q$select public.qz_approve_question(%L)::text$q$, qa2), 'blocked');
  o := o || pg_temp.qt('R-06b 기준을 넣어 고침', 'setter', s1, format($q$select (public.qz_save_question(%L, %L, '남한에서 가장 높은 산은?', array['한라산','지리산','설악산','북한산'], 1, '해발 높이 기준', '한라산은 남한에서 가장 높은 산이다', '시험 자료 2문장') is not null)::text$q$, ca, qa2), 'eq:true');
  o := o || pg_temp.qt('R-06c 기준을 넣은 뒤 승인', 'setter', s1, format($q$select public.qz_approve_question(%L)::text$q$, qa2), 'ok');

  perform set_config('request.jwt.claims', json_build_object('sub', s1, 'role', 'authenticated')::text, true);
  perform public.qz_save_question(ca, null, '문항3', array['가','나','다','라'], 1, '', '백두산은 높은 산이다', '출처') ;
  perform public.qz_save_question(ca, null, '문항4', array['가','나','다','라'], 1, '', '서울은 대한민국의 수도이다', '') ;
  perform public.qz_save_question(ca, null, '문항5', array['서울','서울','대구','광주'], 1, '', '서울은 대한민국의 수도이다', '출처') ;
  perform public.qz_save_question(ca, null, '문항6', array['가','나','다','라'], 1, '', E'서울은   대한민국의\r\n수도이다', '출처') ;
  select id into qa3 from public.qz_questions where contest_id = ca and body = '문항3';
  select id into qa4 from public.qz_questions where contest_id = ca and body = '문항4';
  select id into qa5 from public.qz_questions where contest_id = ca and body = '문항5';
  select id into qa6 from public.qz_questions where contest_id = ca and body = '문항6';
  o := o || pg_temp.qt('R-07 자료에 없는 근거로 승인', 'setter', s1, format($q$select public.qz_approve_question(%L)::text$q$, qa3), 'blocked');
  o := o || pg_temp.qt('R-08 근거 출처 비우고 승인', 'setter', s1, format($q$select public.qz_approve_question(%L)::text$q$, qa4), 'blocked');
  o := o || pg_temp.qt('R-09 같은 선택지 2개로 승인', 'setter', s1, format($q$select public.qz_approve_question(%L)::text$q$, qa5), 'blocked');
  o := o || pg_temp.qt('F-24 줄바꿈·여러 칸 공백이 다른 근거 승인', 'setter', s1, format($q$select public.qz_approve_question(%L)::text$q$, qa6), 'ok');
  o := o || pg_temp.qt('H-01c 응시자가 시작 전 대회 문항 읽기', 'player', p1, format($q$select count(*)::text from public.qz_questions where contest_id = %L$q$, ca), 'eq:0');

  -- 승인 문항을 고치면 승인이 풀림, 근거를 지운 자료를 저장하면 승인이 풀림
  o := o || pg_temp.qt('F-25a 승인 문항 고치기', 'setter', s1, format($q$select (public.qz_save_question(%L, %L, '대한민국의 수도는?', array['서울','부산','대구','광주'], 1, '', '서울은 대한민국의 수도이다', '시험 자료 1문장') is not null)::text$q$, ca, qa1), 'eq:true');
  o := o || pg_temp.ck('F-25a 고친 뒤 승인 풀림', (select not approved from public.qz_questions where id = qa1), '고친 문항 approved=false');
  o := o || pg_temp.qt('F-25b 다시 승인', 'setter', s1, format($q$select public.qz_approve_question(%L)::text$q$, qa1), 'ok');
  o := o || pg_temp.qt('F-25c 근거 문장을 지운 자료 저장(풀린 문항 수)', 'setter', s1, format($q$select public.qz_save_source(%L, '한라산은 남한에서 가장 높은 산이다.')::text$q$, ca), 'eq:2');

  -- AI 초안 호출 허락
  o := o || pg_temp.qt('H-14a 응시자가 AI 초안 호출', 'player', p1, format($q$select public.qz_ai_begin(%L)::text$q$, ca), 'blocked');
  o := o || pg_temp.qt('H-14b 출제자B가 남의 대회로 AI 초안', 'setter', s2, format($q$select public.qz_ai_begin(%L)::text$q$, ca), 'blocked');
  o := o || pg_temp.qt('F-22 출제자A AI 초안 허락', 'setter', s1, format($q$select (public.qz_ai_begin(%L) > 0)::text$q$, ca), 'eq:true');
  o := o || pg_temp.qt('F-26a 시작 뒤 AI 초안', 'setter', s1, format($q$select public.qz_ai_begin(%L)::text$q$, cb), 'blocked');
  o := o || pg_temp.qt('H-14c 누구나 AI 기록 표 읽기', 'setter', s1, $q$select count(*)::text from public.qz_ai_calls$q$, 'denied');

  -- ---------- 5. 시작 뒤 출제자 변경(대회 B) ----------
  o := o || pg_temp.qt('R-12a 시작 뒤 문항 추가', 'setter', s1, format($q$select public.qz_save_question(%L, null, '새 문항', array['1','2','3','4'], 1, '', '', '')::text$q$, cb), 'blocked');
  o := o || pg_temp.qt('R-12b 시작 뒤 문항·정답 수정', 'setter', s1, format($q$select public.qz_save_question(%L, %L, '바꿈', array['1','2','3','4'], 4, '', '', '')::text$q$, cb, qb1), 'blocked');
  o := o || pg_temp.qt('R-12c 시작 뒤 문항 삭제', 'setter', s1, format($q$select public.qz_delete_question(%L)::text$q$, qb1), 'blocked');
  o := o || pg_temp.qt('R-12d 시작 뒤 승인 취소', 'setter', s1, format($q$select public.qz_unapprove_question(%L)::text$q$, qb1), 'blocked');
  o := o || pg_temp.qt('R-12e 시작 뒤 승인', 'setter', s1, format($q$select public.qz_approve_question(%L)::text$q$, qb1), 'blocked');
  o := o || pg_temp.qt('R-12f 시작 뒤 시각 변경', 'setter', s1, format($q$select public.qz_update_contest(%L, '바꿈', now() + interval '1 hour', now() + interval '2 hours')::text$q$, cb), 'blocked');
  o := o || pg_temp.qt('R-12g 출제자가 문항 표 직접 update', 'setter', s1, format($q$with u as (update public.qz_questions set correct_choice = 4 where id = %L returning 1) select count(*)::text from u$q$, qb1), 'denied');
  o := o || pg_temp.qt('F-26b 시작 뒤 자료 저장은 됨', 'setter', s1, format($q$select public.qz_save_source(%L, '시험 자료 고침')::text$q$, cb), 'eq:0');

  -- ---------- 6. 응시 시작 ----------
  o := o || pg_temp.qt('R-20 출제자가 자기 대회 응시', 'setter', s1, format($q$select public.qz_start_attempt(%L)::text$q$, cb), 'blocked');
  o := o || pg_temp.qt('R-11a 시작 전 대회 응시', 'player', p1, format($q$select public.qz_start_attempt(%L)::text$q$, ca), 'blocked');
  o := o || pg_temp.qt('R-11b 끝난 대회 응시', 'player', p3, format($q$select public.qz_start_attempt(%L)::text$q$, cf), 'blocked');
  o := o || pg_temp.qt('R-10a 승인 문항 4개 대회 응시', 'player', p1, format($q$select public.qz_start_attempt(%L)::text$q$, cc), 'blocked');
  o := o || pg_temp.qt('R-10b 승인 문항 21개 대회 응시', 'player', p1, format($q$select public.qz_start_attempt(%L)::text$q$, ce), 'blocked');
  o := o || pg_temp.qt('K-7 응시자A 응시 시작', 'player', p1, format($q$select (public.qz_start_attempt(%L) is not null)::text$q$, cb), 'eq:true');
  o := o || pg_temp.qt('R-13 같은 대회 두 번째 응시', 'player', p1, format($q$select public.qz_start_attempt(%L)::text$q$, cb), 'blocked');
  o := o || pg_temp.qt('K-7b 다른 출제자(B)는 남의 대회 응시 가능', 'setter', s2, format($q$select (public.qz_start_attempt(%L) is not null)::text$q$, cb), 'eq:true');

  o := o || pg_temp.qt('K-7c 응시자B 응시 시작', 'player', p2, format($q$select (public.qz_start_attempt(%L) is not null)::text$q$, cb), 'eq:true');
  o := o || pg_temp.qt('K-7d 응시자C 응시 시작', 'player', p3, format($q$select (public.qz_start_attempt(%L) is not null)::text$q$, cb), 'eq:true');
  select id into ap1 from public.qz_attempts where contest_id = cb and player_id = p1;
  select id into ap2 from public.qz_attempts where contest_id = cb and player_id = p2;
  select id into ap3 from public.qz_attempts where contest_id = cb and player_id = p3;
  o := o || pg_temp.ck('R-14a 응시자 A·B·C의 문항 순서가 모두 같지는 않음',
    (select count(distinct question_order) > 1 from public.qz_attempts where contest_id = cb),
    '서로 다른 순서 수=' || (select count(distinct question_order) from public.qz_attempts where contest_id = cb) || '(우연히 같을 확률 있음)');
  o := o || pg_temp.qt('R-14b 응시 화면 순서가 저장된 순서와 같음(새로 고침해도 같음)', 'player', p1,
    format($q$select string_agg(question_id::text, ',' order by q_position) from public.qz_attempt_view(%L)$q$, ap1),
    'eq:' || (select array_to_string(question_order, ',') from public.qz_attempts where id = ap1));
  o := o || pg_temp.ck('H-03a 응시 화면·제출 함수 반환 열에 정답·근거 없음',
    not exists (select 1 from pg_proc where proname in ('qz_attempt_view', 'qz_submit_attempt')
                and (proargnames && array['correct_choice', 'evidence', 'criterion']::text[])),
    'proargnames 검사');
  o := o || pg_temp.qt('H-03b 응시 화면 선택지 글자는 4개', 'player', p1, format($q$select min(cardinality(choice_texts))::text from public.qz_attempt_view(%L)$q$, ap1), 'eq:4');

  -- ---------- 7. 남의 응시, 표 직접 쓰기 ----------
  o := o || pg_temp.qt('H-04a 남의 응시 화면 보기', 'player', p2, format($q$select count(*)::text from public.qz_attempt_view(%L)$q$, ap1), 'blocked');
  o := o || pg_temp.qt('H-04b 남의 응시 제출', 'player', p2, format($q$select score::text from public.qz_submit_attempt(%L, '{}')$q$, ap1), 'blocked');
  o := o || pg_temp.qt('H-04c 남의 응시에 이탈 기록', 'player', p2, format($q$select public.qz_record_leave(%L)::text$q$, ap1), 'blocked');
  o := o || pg_temp.qt('F-40a 자기 응시 이탈 기록 1', 'player', p1, format($q$select public.qz_record_leave(%L)::text$q$, ap1), 'eq:1');
  o := o || pg_temp.qt('F-40b 자기 응시 이탈 기록 2', 'player', p1, format($q$select public.qz_record_leave(%L)::text$q$, ap1), 'eq:2');
  o := o || pg_temp.qt('H-05a 응시 표 점수 직접 update', 'player', p1, format($q$with u as (update public.qz_attempts set score = 100, leave_count = 0 where id = %L returning 1) select count(*)::text from u$q$, ap1), 'denied');
  o := o || pg_temp.qt('H-05b 응시 표 직접 insert', 'player', p1, format($q$with u as (insert into public.qz_attempts (contest_id, player_id, question_order, choice_orders) values (%L, %L, '{}', '{}') returning 1) select count(*)::text from u$q$, cd, p1), 'denied');
  o := o || pg_temp.qt('H-07a 남의 응시 기록 읽기', 'player', p2, format($q$select count(*)::text from public.qz_attempts where id = %L$q$, ap1), 'eq:0');
  o := o || pg_temp.qt('F-33 다른 대회 문항 번호로 답 제출', 'player', p2, format($q$select score::text from public.qz_submit_attempt(%L, jsonb_build_object(%L, 1))$q$, ap2, qa1), 'blocked');
  o := o || pg_temp.qt('F-39a 답 값 5로 제출', 'player', p2, format($q$select score::text from public.qz_submit_attempt(%L, jsonb_build_object(%L, 5))$q$, ap2, qb1), 'blocked');

  -- ---------- 8. 제출 ----------
  o := o || pg_temp.qt('K-8 응시자A 제출(모두 정답)', 'player', p1, format($q$select score::text || ',' || is_late::text from public.qz_submit_attempt(%L, %L::jsonb)$q$, ap1, ans_b), 'eq:5,false');
  o := o || pg_temp.qt('R-19a 제출 뒤 다시 제출', 'player', p1, format($q$select score::text from public.qz_submit_attempt(%L, '{}')$q$, ap1), 'blocked');
  o := o || pg_temp.qt('R-19b 제출 뒤 이탈 기록', 'player', p1, format($q$select public.qz_record_leave(%L)::text$q$, ap1), 'blocked');
  o := o || pg_temp.qt('H-08 답 표 직접 insert', 'player', p1, format($q$with u as (insert into public.qz_responses (attempt_id, question_id, choice) values (%L, %L, 1) returning 1) select count(*)::text from u$q$, ap2, qb1), 'denied');
  o := o || pg_temp.qt('H-07b 남의 답 읽기', 'player', p2, format($q$select count(*)::text from public.qz_responses where attempt_id = %L$q$, ap1), 'eq:0');
  o := o || pg_temp.qt('F-53 자기 답 읽기', 'player', p1, format($q$select count(*)::text from public.qz_responses where attempt_id = %L$q$, ap1), 'eq:5');
  update public.qz_attempts set started_at = now() - interval '301 seconds' where id = ap3;
  o := o || pg_temp.qt('R-15 301초 뒤 제출(모두 정답)', 'player', p3, format($q$select is_late::text || ',' || score::text from public.qz_submit_attempt(%L, %L::jsonb)$q$, ap3, ans_b), 'eq:true,0');
  o := o || pg_temp.qt('R-23 종료 직전 시작해 종료 뒤 120초에 제출', 'player', p2, format($q$select is_late::text || ',' || score::text from public.qz_submit_attempt(%L, %L::jsonb)$q$, af, ans_f), 'eq:false,5');

  -- ---------- 9. 결과·순위 ----------
  o := o || pg_temp.qt('R-16 순위표에 지각·미제출 빠짐(B: A만)', 'anon', null, format($q$select string_agg(display_name, ',') from public.qz_leaderboard(%L)$q$, cb), 'eq:시험응시A');
  o := o || pg_temp.qt('R-17a 동점 순위 1,1,3', 'anon', null, format($q$select string_agg(rank::text, ',' order by rank, display_name) from public.qz_leaderboard(%L)$q$, cd), 'eq:1,1,3');
  o := o || pg_temp.qt('R-17b 풀이 시간은 정수 초', 'anon', null, format($q$select string_agg(elapsed::text, ',' order by rank, display_name) from public.qz_leaderboard(%L)$q$, cd), 'eq:100,100,50');
  o := o || pg_temp.qt('R-18a 공개 전 내 답안에 정답 없음', 'player', p1, format($q$select count(correct_choice)::text || ',' || bool_or(revealed)::text from public.qz_my_result(%L)$q$, cb), 'eq:0,false');
  o := o || pg_temp.qt('R-18b 공개 뒤(종료+5분) 내 답안에 정답', 'player', p1, format($q$select count(correct_choice)::text || ',' || bool_or(revealed)::text from public.qz_my_result(%L)$q$, cd), 'eq:5,true');
  o := o || pg_temp.qt('H-26 미제출 응시는 공개 뒤에도 정답 없음', 'setter', s2, format($q$select count(correct_choice)::text from public.qz_my_result(%L)$q$, cd), 'eq:0');
  o := o || pg_temp.qt('H-10 출제자B가 남의 대회 응시 목록', 'setter', s2, format($q$select count(*)::text from public.qz_contest_attempts(%L)$q$, cb), 'blocked');
  o := o || pg_temp.qt('F-41 출제자A 응시 목록(응시자A 이탈 2)', 'setter', s1, format($q$select string_agg(display_name || ':' || leave_count, ',' order by display_name) from public.qz_contest_attempts(%L)$q$, cb), 'eq:시험응시A:2,시험응시B:0,시험응시C:0,시험출제B:0');
  o := o || pg_temp.qt('H-07d 응시자가 남의 대회 응시 목록', 'player', p1, format($q$select count(*)::text from public.qz_contest_attempts(%L)$q$, cb), 'blocked');

  npass := (length(o) - length(replace(o, chr(10) || 'PASS', ''))) / 5 + case when o like 'PASS%' then 1 else 0 end;
  nfail := (length(o) - length(replace(o, chr(10) || 'FAIL', ''))) / 5 + case when o like 'FAIL%' then 1 else 0 end;
  -- 결과를 오류로 내보내 모든 변경을 되돌림
  raise exception E'시험 결과(되돌림): PASS %, FAIL %\n%', npass, nfail, o;
end;
$main$;
