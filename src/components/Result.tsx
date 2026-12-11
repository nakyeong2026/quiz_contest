"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

// 한 화면에 result 표지를 1개만 두기 위한 공용 상자(공고 2.6.6항).
// 화면 안의 여러 단추(자료 저장, 문항 저장, 승인 등)가 모두 이 상자 하나에 결과를 쓴다.
type ResultApi = { message: string; setMessage: (m: string) => void };

const ResultContext = createContext<ResultApi | null>(null);

export function ResultProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  return <ResultContext.Provider value={{ message, setMessage }}>{children}</ResultContext.Provider>;
}

export function useResult(): ResultApi {
  const api = useContext(ResultContext);
  if (!api) throw new Error("ResultProvider 안에서만 쓸 수 있습니다");
  return api;
}

// 결과 글. 화면을 내려도 보이도록 아래쪽에 붙어 있게 한다(globals.css의 .result-sticky)
export function ResultBox() {
  const { message } = useResult();
  return (
    <p className="result result-sticky" data-testid="result" aria-live="polite">
      {message}
    </p>
  );
}
