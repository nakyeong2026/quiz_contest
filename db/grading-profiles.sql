-- 채점용 계정 5개의 프로필(공고 4.2절 1번). 2026-12-12 01:28 KST에 Supabase MCP로 실행함.
-- 로그인 계정(auth.users)은 사용자가 대시보드 Authentication → Users → Add user → Create new user로
-- 만들었다(Auto Confirm User 켬, 비밀번호는 e-class 쪽지 값을 사용자가 직접 입력. 이 저장소에는 없음).
-- 이 SQL은 비밀번호를 다루지 않고, 표시 이름과 역할만 넣는다.
insert into public.qz_profiles (user_id, display_name, role)
select u.id, v.display_name, v.role
  from (values
    ('haewoong150+setter1@gmail.com', '출제자1', 'setter'),
    ('haewoong150+setter2@gmail.com', '출제자2', 'setter'),
    ('haewoong150+player1@gmail.com', '응시자1', 'player'),
    ('haewoong150+player2@gmail.com', '응시자2', 'player'),
    ('haewoong150+player3@gmail.com', '응시자3', 'player')
  ) as v(email, display_name, role)
  join auth.users u on u.email = v.email
on conflict (user_id) do nothing
returning display_name, role;
