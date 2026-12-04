# AI 자유 대화 LLM 설정 — SCR-06

> 작업 브랜치 `feat/cloud-llm-providers` · 정리 2026-12-04

AI 자유 대화(시청자 채팅에 캐릭터가 대답)에 쓸 LLM 을 고르고 연결하는 방법입니다.
`.env` 의 `LLM_PROVIDER` 하나로 로컬 LLM(Ollama, vLLM, LM Studio 등)과 클라우드 API(ChatGPT, Gemini, Claude)를 바꿉니다.
API 키는 api 서버에만 두고 브라우저에는 보내지 않습니다 (요구사항 SCR-06, 보안 항목).

```
브라우저 ──/api──▶ Vite 프록시 또는 web(nginx) ──▶ api 서버 (server/, :8787) ──▶ Ollama · vLLM · LM Studio 등 (로컬)
                                                                        └──▶ ChatGPT · Gemini · Claude (클라우드 API)
```

---

## 1. 공급자 한눈에 보기

| `LLM_PROVIDER` | 종류 | 키 | 기본 주소 | 기본 모델 | 기본 옵션 (`LLM_EXTRA_BODY`) |
|---|---|---|---|---|---|
| `ollama` (기본) | 로컬, GPU | 없음 (선택: `LLM_API_KEY`) | `http://localhost:11434/v1` | `qwen3:8b` | `{"reasoning_effort":"none"}` |
| `vllm` | 로컬, GPU | 없음 (선택: `LLM_API_KEY`) | `http://localhost:8000/v1` | `Qwen/Qwen3-4B-AWQ` | `{"chat_template_kwargs":{"enable_thinking":false}}` |
| `openai-compatible` | 로컬 (LM Studio, llama.cpp 서버 등) | 없음 (선택: `LLM_API_KEY`) | `http://localhost:1234/v1` | `local-model` | `{}` |
| `openai` (ChatGPT) | 클라우드 | **`OPENAI_API_KEY`** | `https://api.openai.com/v1` | `gpt-5-mini` | `{"reasoning_effort":"low"}` |
| `gemini` | 클라우드 | **`GEMINI_API_KEY`** | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.5-flash` | `{"reasoning_effort":"low"}` |
| `anthropic` (Claude) | 클라우드 | **`ANTHROPIC_API_KEY`** | `https://api.anthropic.com` | `claude-opus-5-5` | `{"effort":"low"}` |

- `anthropic` 은 공식 SDK(`@anthropic-ai/sdk`)로 Messages API 를 부릅니다. 나머지는 모두 OpenAI 호환 API(`/chat/completions`)를 씁니다 (Gemini 도 OpenAI 호환 주소를 제공).
- 클라우드 공급자는 키가 없으면 api 서버가 시작하면서 바로 멈추고 어떤 키가 필요한지 로그에 남깁니다.
- 기본 옵션은 모두 **생각(추론)을 끄거나 줄이는** 설정입니다. 방송 대답은 1~2문장이라 생각을 길게 하면 늦기만 합니다.

---

## 2. 설정값 전체

`.env` (docker compose) 또는 환경 변수로 지정합니다. 예시는 [.env.example](../.env.example).

| 변수 | 설명 | 기본값 |
|---|---|---|
| `LLM_PROVIDER` | 위 표의 공급자 이름 (대소문자 무관) | `ollama` |
| `OPENAI_API_KEY` / `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` | 클라우드 공급자별 키. 고른 공급자의 키만 읽음 | 없음 |
| `LLM_API_KEY` | 모든 공급자 공통 키. 공급자별 키보다 우선. 로컬 공급자에서는 `Authorization: Bearer` 헤더로 보냄 | 없음 |
| `LLM_BASE_URL` | API 주소. 끝의 `/` 는 무시 | 공급자 기본값 |
| `LLM_MODEL` | 모델 이름 | 공급자 기본값 |
| `LLM_EXTRA_BODY` | 요청 본문에 합칠 공급자별 옵션 (JSON). 지정하면 기본 옵션을 **대체** | 공급자 기본값 |
| `LLM_TIMEOUT_MS` | 대답 하나를 기다리는 최대 시간 (ms) | `20000` |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | `ollama` 일 때만 읽는 주소/모델 | compose: `http://ollama:11434/v1`, `qwen3:8b` |
| `VLLM_BASE_URL`, `VLLM_MODEL` | `vllm` 일 때만 읽는 주소/모델 | compose: `http://vllm:8000/v1`, `Qwen/Qwen3-4B-AWQ` |
| `VLLM_MAX_MODEL_LEN`, `VLLM_GPU_MEM` | vLLM 컨테이너의 최대 문맥 길이, GPU 메모리 비율 | `4096`, `0.85` |
| `RATE_PER_MIN` | 접속자 IP 당 분당 AI 대답 요청 수 | `30` |

**우선순위**: `LLM_*` → 공급자별 변수(`OLLAMA_*`, `VLLM_*`, `*_API_KEY`) → 공급자 기본값.

---

## 3. 공급자별 설정 예시

### 3-1. Ollama (기본, 로컬 GPU)

```bash
# .env
LLM_PROVIDER=ollama
OLLAMA_MODEL=qwen3:8b
```
```bash
npm run ai:up      # Ollama + api + tts. 처음 한 번 모델(약 5GB)을 내려받음
```

**다른 서버의 Ollama 를 쓰거나, 인증 프록시 뒤에 있을 때**: Ollama 자체에는 키가 없지만, 앞에 nginx 같은 인증 프록시를 두었다면 `LLM_API_KEY` 로 키를 보낼 수 있습니다.
```bash
LLM_PROVIDER=ollama
LLM_BASE_URL=https://my-ollama.example.com/v1
LLM_API_KEY=...
LLM_MODEL=qwen3:8b
```
이 경우 compose 의 `ollama` 컨테이너는 필요 없으므로 `docker compose up -d --build api tts` 로 api 와 tts 만 띄웁니다.

### 3-2. vLLM (로컬 GPU)

Ollama 와 같은 GPU 를 쓰므로 먼저 내리고 전환합니다.
```bash
npm run ai:down
LLM_PROVIDER=vllm npm run ai:up
```
8GB GPU 에서는 4B 압축(AWQ) 모델부터 권장합니다. vLLM 은 GPU 메모리를 미리 확보하므로 `VLLM_GPU_MEM`, `VLLM_MAX_MODEL_LEN` 으로 조절합니다.

### 3-3. LM Studio, llama.cpp 등 OpenAI 호환 로컬 서버

```bash
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=http://localhost:1234/v1     # LM Studio. llama.cpp 서버는 http://localhost:8080/v1
LLM_MODEL=qwen3-8b                        # 서버에 올린 모델 이름 (/v1/models 의 id)
# LLM_EXTRA_BODY={"reasoning_effort":"none"}   서버가 지원하면 생각 끄기
```
- docker compose 안의 api 서버에서 **호스트 PC** 의 서버에 붙을 때는 `LLM_BASE_URL=http://host.docker.internal:1234/v1`. Linux 에서도 되도록 compose 에 `extra_hosts` 를 넣어 두었습니다.
- 서버가 JSON 스키마 출력(`response_format: json_schema`)을 지원해야 합니다. 지원하지 않으면 모델이 형식을 어길 때 대답이 실패하고 준비된 대사로 대신합니다.

### 3-4. ChatGPT (OpenAI API)

```bash
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-...
# LLM_MODEL=gpt-5-mini
```
- 추론 모델(gpt-5 계열)에 맞춰 `max_tokens` 대신 `max_completion_tokens` 를 쓰고 `temperature` 는 보내지 않습니다.
- 추론 모델이 아닌 모델(예: `gpt-4.1-mini`)은 `reasoning_effort` 를 받지 않으므로 `LLM_EXTRA_BODY={}` 로 둡니다.

### 3-5. Gemini (Google AI Studio)

```bash
LLM_PROVIDER=gemini
GEMINI_API_KEY=...          # https://aistudio.google.com/apikey
# LLM_MODEL=gemini-2.5-flash-lite
```
- Gemini 의 OpenAI 호환 주소를 씁니다. 모델 목록의 id 에 붙는 `models/` 는 알아서 무시합니다.

### 3-6. Claude (Anthropic API)

```bash
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
# LLM_MODEL=claude-haiku-5-5        응답 속도를 우선할 때
# LLM_EXTRA_BODY={"effort":"low"}   low | medium | high | xhigh | max
```
- 공식 SDK 로 Messages API 를 부르고, 구조화 출력(`output_config.format`)으로 `{expr, text}` JSON 을 받습니다.
- `LLM_EXTRA_BODY` 의 `effort` 는 `output_config.effort` 로 들어가고, 나머지 키는 요청 본문에 그대로 합쳐집니다. effort 를 받지 않는 모델(Haiku 4.5 등)은 `LLM_EXTRA_BODY={}` 로 둡니다.
- Opus 5.5 처럼 지원하는 모델은 안전 판단으로 대답을 거절하면 서버 쪽에서 다른 모델로 이어서 대답하도록(`fallbacks: "default"`) 켜 둡니다. 그래도 거절되면 대답은 실패하고 준비된 대사로 대신합니다.
- SDK 는 Claude 를 쓸 때만 불러옵니다. Docker 이미지에는 들어 있고, Docker 없이 `npm run server` 로 띄울 때는 루트에서 `npm install` 을 먼저 합니다.

클라우드 공급자는 GPU 가 필요 없습니다. `npm run ai:up` 은 `LLM_PROVIDER` 이름의 compose profile 을 켜는데, 클라우드 공급자에는 해당 profile 이 없으므로 GPU 컨테이너 없이 api 와 tts 만 뜹니다.

---

## 4. 동작

### 4-1. 시작과 준비 상태

api 서버는 시작하면서 LLM 이 준비될 때까지 기다립니다. 그동안 `/api/health` 는 503 을 돌려주고 자유 대화는 건너뜁니다.

| 단계 | 로컬 (`ollama`, `vllm`, `openai-compatible`) | 클라우드 (`openai`, `gemini`, `anthropic`) |
|---|---|---|
| 연결 확인 | `GET {base}/models` 에 모델이 있는지 | OpenAI·Gemini: `GET {base}/models` / Claude: 모델 조회 API |
| 미리 올리기 | 1토큰짜리 요청으로 모델을 GPU 에 올림 (첫 로딩 수십 초) | 생략 |
| 상태 표시 | `"warm": "waiting" → "loading" → "ready"` | `"waiting" → "ready"` |

확인 방법: `curl localhost:8787/api/health` 또는 운영 패널의 **AI 자유 대화** 상태 (`연결됨 · {provider} · {model}`).
```json
{ "ok": true, "provider": "gemini", "model": "gemini-2.5-flash", "warm": "ready", "reachable": true, "modelReady": true }
```
서버 시작 로그에는 키 값 대신 설정 여부만 찍힙니다: `provider=gemini model=gemini-2.5-flash base=... key=set`.

### 4-2. 대답 요청

| 항목 | 로컬 | OpenAI | Gemini | Claude |
|---|---|---|---|---|
| 출력 형식 강제 | `response_format: json_schema` | 〃 | 〃 | `output_config.format: json_schema` |
| 최대 출력 토큰 | 400 | 2000 (`max_completion_tokens`) | 2000 | 2000 |
| temperature | 0.8 | 보내지 않음 | 0.8 | 보내지 않음 |
| 시간 제한 | `LLM_TIMEOUT_MS` | 〃 | 〃 | 〃 (재시도 1회 포함) |

- 클라우드는 생각(추론) 토큰도 출력 한도에 들어가므로 한도를 넉넉히 둡니다.
- Claude 구조화 출력은 문자열 길이 제한(`maxLength`)을 받지 않으므로 스키마에서 빼고, 대사 길이는 서버의 정리 단계에서 자릅니다.
- 시청자가 연결을 끊으면 LLM 호출도 취소합니다.
- 대답이 실패하거나 늦으면 브라우저는 스크립트의 `ai.fallback` 대사로 대신하고, 방송은 계속됩니다.

---

## 5. 문제 해결

| 증상 (`/api/health` 의 `error` 또는 로그) | 원인과 해결 |
|---|---|
| 시작 직후 `LLM_PROVIDER=... 는 API 키가 필요합니다` 로 종료 | 고른 클라우드 공급자의 키가 없음. `.env` 에 `*_API_KEY` 또는 `LLM_API_KEY` |
| `LLM_PROVIDER 는 ... 중 하나여야 합니다` | 공급자 이름 오타 |
| `LLM_EXTRA_BODY 는 JSON 이어야 합니다` | `LLM_EXTRA_BODY` 가 올바른 JSON 이 아님 |
| `API 키 오류` / `HTTP 401` | 키가 틀렸거나 만료됨 |
| `모델 없음: ...` / `modelReady: false` | 모델 이름이 틀렸거나 (로컬) 아직 내려받는 중 |
| `연결 안 됨` | 주소가 틀렸거나 LLM 서버가 꺼짐. 컨테이너 안에서 호스트로는 `host.docker.internal` |
| `LLM 오류 400: ... reasoning_effort ...` | 추론 모델이 아닌데 생각 옵션을 보냄. `LLM_EXTRA_BODY={}` |
| `LLM 응답 시간 초과` | 모델이 느림. 작은 모델로 바꾸거나 `LLM_TIMEOUT_MS` 를 늘림 |
| `모델이 대답을 거절했습니다` | Claude 가 안전 판단으로 거절. 준비된 대사로 대신함 |
| `@anthropic-ai/sdk 를 불러올 수 없습니다` | Docker 없이 실행할 때 `npm install` 을 하지 않음 |

---

## 6. 관련 파일

| 파일 | 내용 |
|---|---|
| [server/src/config.ts](../server/src/config.ts) | 공급자 목록, 기본값, 환경 변수 읽기 |
| [server/src/llm.ts](../server/src/llm.ts) | 공급자별 요청 (OpenAI 호환 / Claude SDK), 연결 확인, 미리 올리기 |
| [server/src/warmup.ts](../server/src/warmup.ts) | 시작 시 준비 상태 관리 |
| [server/src/reply.ts](../server/src/reply.ts) | 프롬프트(방송 3원칙 포함), 출력 JSON 스키마, 대사 정리 |
| [docker-compose.yml](../docker-compose.yml) | `ollama`, `vllm` profile 과 api 서버 환경 변수 |
| [.env.example](../.env.example) | 설정 예시 |
| [server/tests/config.test.ts](../server/tests/config.test.ts), [server/tests/llm.test.ts](../server/tests/llm.test.ts) | 설정과 요청 형식 테스트 |

---

## 7. 알려진 제약

- **실제 키로 확인하지 않음**: OpenAI, Gemini, Claude 는 요청 형식 테스트와 가짜 키 접속(키 오류 표시)까지만 확인했습니다. 처음 쓸 때 실제 키로 대답이 나오는지 확인해 주세요.
- **기본 모델 이름**: `gpt-5-mini`, `gemini-2.5-flash` 는 정리 시점에 알던 이름입니다. 새 모델이 나오면 `LLM_MODEL` 로 바꿉니다.
- **설정은 `.env` 로만**: 운영 패널 화면에서 공급자를 고르거나 키를 입력하는 기능은 없습니다. 바꾼 뒤에는 api 서버를 다시 시작합니다 (`npm run ai:up`).
- **클라우드 비용**: 클라우드 공급자는 대답마다 요금이 나갑니다. 요청 수는 `RATE_PER_MIN` (IP 당 분당) 으로 제한됩니다.
