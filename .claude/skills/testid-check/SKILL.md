---
name: testid-check
description: 화면 코드의 data-testid 표지가 공고 2.6절 목록과 철자·위치 규칙에 맞는지 점검한다. 화면을 만들거나 고친 뒤, 커밋하기 전에 /testid-check 로 부른다.
---

# 표지 점검(공고 2.6절)

화면을 고칠 때마다 같은 기준으로 되풀이하는 점검이라 스킬로 만들었다. 결과는 지금 대화에 남겨 이어서 고치는 데 쓴다.

## 1. 공고 목록(철자 그대로)

```
login-email login-password login-submit login-github logout
contest-title contest-starts contest-ends contest-save contest-new
question-body question-choice-1 question-choice-2 question-choice-3 question-choice-4
question-correct question-save source-text source-save ai-draft
question-criterion question-evidence question-evidence-source question-approve
contest-link start-attempt attempt-question answer-choice leave-count submit-answers result
my-answers my-score my-answer-row my-choice correct-choice my-answers-link
leaderboard-row rank name score elapsed leaderboard-link build-sha submitter
```

## 2. 점검 순서

1. 소스 전체에서 `data-testid`에 쓰인 이름을 모은다(예: `rg -o 'data-testid="[^"]+"' src app components`, 템플릿 문자열로 만든 이름도 찾음).
2. 목록에 없는 이름(오타 의심)과, 목록에 있는데 코드에 한 번도 없는 이름을 표로 보인다.
3. 아래 위치 규칙을 코드로 확인한다. 확인한 파일과 줄을 적는다.
   - 로그인 칸은 첫 화면이나 `/login`, 대회 목록과 `contest-link`는 첫 화면
   - 문항 넣기 칸, `question-approve`, `start-attempt`는 대회 화면
   - `answer-choice`는 그 문항의 `attempt-question` 요소 안
   - 초안 카드 하나에 본문 글자 1개와 `question-approve` 1개. 승인한 문항에는 `question-approve` 없음
   - `my-score`, `my-answer-row`는 `my-answers` 안, `my-choice`·`correct-choice`는 `my-answer-row` 안
   - `rank`, `name`, `score`, `elapsed`는 `leaderboard-row` 안이고, `rank`·`score`·`elapsed`의 글은 숫자만
   - `build-sha`, `submitter`는 모든 화면 아래쪽(로그인 안 한 첫 화면 포함)
   - 이어 푸는 단추에는 `start-attempt`를 붙이지 않음
4. 코드를 읽은 결과는 「코드로 확인」, 브라우저에서 공고 2.6.11항 점검 코드를 실행한 결과는 「화면으로 확인」으로 나눠 적는다. 브라우저로 확인하지 않았으면 그렇다고 쓴다.

## 3. 보고

- 표: 표지 이름 / 있는 파일:줄 / 위치 규칙 통과 여부 / 확인 방법
- 고칠 것이 있으면 목록으로 정리하고, 고치기 전에 지금 상태를 커밋해야 하는지 사용자에게 묻는다(CLAUDE.md의 「틀린 곳을 찾았을 때」).
