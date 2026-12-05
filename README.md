# 코드 맞춤 (Code Fit)

**README가 GitHub 화면에서 한 줄은 한 줄로 보이게 맞춥니다.**\
양식 맞춤이 hwpx 한 줄에 드는지 재듯, GitHub 글 폭에 드는지 잽니다.\
의존 꾸러미가 없는 스크립트 하나입니다.

Keeps a Markdown README tidy on GitHub: every line fits one rendered line,\
tables fit the page, and Korean particles sit right after the word.

## 쓰는 법

```
node fit.mjs README.md            재기만 함(어긋난 곳이 있으면 끝 코드 1)
node fit.mjs --fix README.md      손 안 대도 되는 것을 고침
```

| `--fix`가 고치는 것 | 보기 |
|---|---|
| **토씨 붙이기** | `「확인 못 함」 은` → `「확인 못 함」은` |
| **줄 끝 `\`** | 문단 안의 줄이 화면에서 한 줄로 붙지 않게 |
| **문장 끝에서 나누기** | 넘는 줄을 `~니다.` 뒤에서 나눔 |

| 재기만 하는 것 | 고치는 사람 |
|---|---|
| **줄 넘침** | 한 문장이 한도를 넘으면 줄여 씀 |
| **표 폭** | 칸 말을 줄이거나 열을 나눔 |
| **칸 끝 마침표 · 긴 줄표** | 지움 |

규칙과 폭 한도는 [RULES.md](RULES.md)에 있습니다.

## 이 저장소

MIT입니다.
