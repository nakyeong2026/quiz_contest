import { logout } from "@/app/actions/auth";

// 로그아웃 단추(공고 2.6.2항 logout). form POST로 서버 액션을 부른다.
export function LogoutButton() {
  return (
    <form action={logout} className="inline">
      <button data-testid="logout" type="submit">
        로그아웃
      </button>
    </form>
  );
}
