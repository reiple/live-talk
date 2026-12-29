# Live Talk

라이브 스트리밍 방송 화면처럼 꾸민 웹페이지입니다. 메인 플레이어에서 캐릭터가 버튜버처럼 방송하고, 대사는 비주얼 노벨식 대사창(자막)으로 출력됩니다.
요구사항은 [REQUIREMENT.KO.md](REQUIREMENT.KO.md)를 참고하세요.
캐릭터가 방송에서 지키는 원칙은 [docs/broadcast-principles.md](docs/broadcast-principles.md) (똑똑이 방송 3원칙)에 있습니다.

## 실행

진행자 원본 이미지(`character/`)는 Git LFS로 관리합니다. 클론 전에 [git-lfs](https://git-lfs.com)를 설치하고 `git lfs install`을 한 번 실행하세요 (이미 클론했다면 `git lfs pull`). 원본은 리그 에셋을 다시 만들 때만 필요하고, 실행과 빌드에는 필요하지 않습니다.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 단위 테스트 (대사 태그 파서, 페이지 분할, 채팅 필터)
npm run test:e2e   # E2E 테스트 (Playwright, 브라우저에서 실제 방송 흐름 검증)
npm run build      # dist/ 정적 빌드
```

E2E 테스트를 처음 실행할 때는 브라우저와 시스템 라이브러리가 필요합니다.

```bash
npx playwright install chromium
sudo npx playwright install-deps chromium   # Linux/WSL: libasound2 등 시스템 라이브러리
```

## 웹 화면 Docker 이미지 (다른 서버에 배포)

웹 화면만 nginx 이미지로 만들어 어느 서버에든 띄울 수 있습니다. `/api` 요청은 컨테이너가 `API_URL` 로 넘깁니다.
api 서버에는 CORS 가 없으므로 브라우저는 항상 웹 컨테이너의 `/api` 를 거칩니다 (api 를 다른 도메인으로 직접 부르지 않음).

```bash
docker build -f web/Dockerfile -t live-talk-web .                     # 빌드 (리포지토리 루트에서)
docker run -d -p 8080:80 -e API_URL=http://<api서버>:8787 live-talk-web # 배포 서버에서 실행
docker compose up -d --build web                                      # 이 PC 에서 api 와 함께 (http://localhost:8080)
```

- `API_URL` 끝에 `/` 를 붙이지 않습니다. api 서버에 연결할 수 없으면 화면은 정상으로 뜨고 AI 자유 대화와 음성만 꺼집니다.
- api 서버는 요청 제한(IP 당 분당 30회)에 쓸 접속자 IP 를 `TRUST_PROXY` 단수만큼 `X-Forwarded-For` 에서 읽습니다. docker compose 의 api 는 기본 `1` (웹 컨테이너 뒤). api 포트(8787)를 외부에 직접 열면 헤더 위조로 제한을 피할 수 있으므로 `TRUST_PROXY=0` 으로 두거나 포트를 닫습니다.
- 캐릭터 설정은 api 서버가 자기 쪽 `SCRIPTS_DIR` 에서 읽으므로, 웹 이미지와 api 서버의 `public/scripts` 를 같은 버전으로 맞춥니다.

## 자동 배포 (personal-server)

`main` 에 머지되면 GitHub Actions([.github/workflows/deploy.yml](.github/workflows/deploy.yml))가 테스트 → 이미지 빌드 → 서버 배포를 합니다. Actions 탭에서 **Run workflow** 로 직접 실행할 수도 있습니다.

```
브라우저 ──HTTPS──▶ 별도 운영 Caddy ──▶ web (nginx) ──/api──▶ api
```

- 서버 사양(1 vCPU, 1GB)이 작아 이미지는 Actions에서 빌드해 SSH 연결 한 번으로 보냅니다. 서버에서 이미지 태그를 검증하고 `docker load`로 불러옵니다. LLM은 띄우지 않으므로 AI 자유 대화는 꺼지고, 실시간 시청자 채팅은 동작합니다.
- **음성(TTS)** 은 이 PC(WSL)의 tts 컨테이너를 SSH 역방향 터널로 서버에 잇습니다. 서버 쪽 끝은 유닉스 소켓이라 외부에 열리는 포트가 없고, 서버의 `tts-relay` 컨테이너가 api 에 잇습니다. 이 PC 가 꺼져 있으면 브라우저는 효과음으로 진행합니다.
  ```
  api ──▶ tts-relay (서버) ──▶ ~/live-talk/tts-tunnel/tts.sock ⇐ ssh -R ⇐ WSL ──▶ tts (:8880)
  ```
  터널은 systemd 사용자 서비스 [deploy/tts-tunnel/live-talk-tts-tunnel.service](deploy/tts-tunnel/live-talk-tts-tunnel.service) 로 띄웁니다 (설치 방법은 파일 머리말). 상태: `systemctl --user status live-talk-tts-tunnel`
- CI는 앱 이미지와 `scripts/`(=`public/scripts`)를 전송합니다. 서버 관리자가 강제 명령과 Compose 파일을 따로 설치합니다. [배포 키 설치 및 되돌리기](deploy/README.md)
- 필요한 설정 (Settings → Secrets and variables → Actions): secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`(배포 전용 키), `DEPLOY_KNOWN_HOSTS`(`ssh-keyscan` 결과), variable `DEPLOY_DOMAIN`.
- 공용 Caddy가 HTTPS를 처리하고 외부 Docker 네트워크 `edge`를 통해 `live-talk-web:80`으로 요청을 전달합니다. 인증서를 발급하려면 도메인의 A 레코드가 서버 IP 를 가리켜야 합니다.
- 외부 LLM 을 붙이려면 서버의 `~/live-talk/.env` 에 `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` 를 넣고 `docker compose up -d` 합니다 (배포 때 지워지지 않음).

## 시청자 채팅

- **실제 시청자 채팅**: 시청자가 입력한 채팅은 api 서버가 같은 방송(`script`)을 보는 다른 시청자에게 나눠 줍니다 (`GET /api/chat/stream` SSE, `POST /api/chat`). 새로 들어온 시청자는 최근 채팅 50개를 먼저 받습니다. 닉네임은 브라우저마다 `시청자1234` 처럼 정해져 저장됩니다.
  - 방송 진행(대사·AI 대답·투표 집계)은 브라우저마다 따로이므로, 다른 시청자의 채팅은 **보여 주기만** 하고 키워드 반응·AI 대답·투표에는 쓰지 않습니다. 투표 번호 채팅은 다른 시청자에게 보내지 않습니다.
  - 채팅 제한: IP 당 분당 `CHAT_PER_MIN`(기본 20)회, 동시 접속 `CHAT_MAX_CONN`(기본 1000). api 서버가 없으면 내 채팅은 내 화면에만 보입니다.
- **가상 시청자 채팅**(봇 채팅·후원·투표 참여)은 **기본으로 꺼져 있습니다.** 운영 패널의 **채팅 → 가상 시청자 채팅** 에서 켜고 끌 수 있고, 설정은 그 브라우저에 저장됩니다.

## AI 자유 대화 (로컬 LLM)

스크립트의 `freetalk` 명령이나 운영 패널의 **자유 대화 시작** 버튼을 누르면, 정해진 시간 동안 캐릭터가 시청자 채팅에 AI로 대답합니다.
AI 서버가 꺼져 있으면 자유 대화만 건너뛰고 방송은 정상 진행됩니다.

```
브라우저 ──/api──▶ Vite 프록시 ──▶ api 서버 (server/, :8787) ──OpenAI 호환 API──▶ Ollama (:11434) 또는 vLLM (:8000)
```

### 실행

필요: Docker + NVIDIA Container Toolkit (GPU 사용)

```bash
npm run ai:up      # Ollama + api 서버 시작. 처음 한 번 모델(qwen3:8b, 약 5GB)을 내려받음
npm run dev        # 웹페이지 (http://localhost:5173), /api 는 api 서버로 프록시
npm run ai:logs    # api 서버 로그
npm run ai:down    # 모두 종료
```

연결 확인: `curl localhost:8787/api/health` 또는 운영 패널의 **AI 자유 대화** 상태 표시.

api 서버는 시작하면서 **모델을 GPU 에 미리 올립니다** (첫 요청이 모델 로딩 때문에 수십 초 걸리는 것을 방지). 올리는 동안 `/api/health` 는 `"warm": "loading"` 과 함께 503 을 돌려주고, 자유 대화는 건너뜁니다. 진행 상황은 `npm run ai:logs` 의 `[warmup]` 줄에서 볼 수 있습니다.

### vLLM 으로 전환

api 서버는 OpenAI 호환 API(`/v1/chat/completions`)만 쓰므로, `LLM_PROVIDER` 하나로 전환됩니다.
두 LLM은 같은 GPU를 쓰므로 먼저 내리고 전환하세요.

```bash
npm run ai:down
LLM_PROVIDER=vllm npm run ai:up     # vLLM + api 서버 (Ollama 는 뜨지 않음)
```

| 설정 (`.env` 또는 환경 변수) | Ollama 기본값 | vLLM 기본값 |
|---|---|---|
| `LLM_PROVIDER` | `ollama` | `vllm` |
| 모델 | `OLLAMA_MODEL=qwen3:8b` | `VLLM_MODEL=Qwen/Qwen3-4B-AWQ` |
| 생각 모드 끄기 (자동) | `{"reasoning_effort":"none"}` | `{"chat_template_kwargs":{"enable_thinking":false}}` |
| 개별 지정 (우선) | `LLM_BASE_URL`, `LLM_MODEL`, `LLM_EXTRA_BODY`, `LLM_TIMEOUT_MS` | 〃 |

예시는 [.env.example](.env.example). 8GB GPU에서 vLLM은 4B 압축(AWQ) 모델부터 권장합니다 (vLLM 은 GPU 메모리를 미리 확보하므로 `VLLM_GPU_MEM`, `VLLM_MAX_MODEL_LEN` 으로 조절).

Docker 없이 api 서버만 실행할 수도 있습니다 (Node 24 이상, 의존성 없음): `npm run server`

### 스크립트 설정

```json
"ai": {
  "persona": "너는 반도체 설비엔지니어 대상으로 방송하는 로봇 버튜버 \"똑똑이\"다. …",
  "examples": [{ "chat": "ROR 체크가 뭐예요?", "expr": "thinking", "reply": "챔버를 격리하고 압력 상승률을 보는 거예요!" }],
  "fallback": ["앗, 채팅을 놓쳤어요! 한 번만 다시 말씀해 주실래요?"],
  "idle": ["채팅이 조용하네요~ 요즘 제일 자주 뜨는 알람이 뭐예요?"]
}
```
```json
{ "cmd": "freetalk", "seconds": 60 }
```

- 캐릭터 설정(`persona`, `examples`)은 브라우저가 보내지 않고 **서버가 스크립트 파일에서 직접 읽습니다.**
- 모든 채팅에 답하지 않고 하나씩 고릅니다. 우선순위: 내 채팅 > 후원 > 이름 부르기·질문 > 일반. `ㅋㅋㅋ`, 투표 번호, 이모티콘만 있는 채팅, 20초 지난 채팅은 건너뜁니다.
- 대답을 기다리는 동안 캐릭터는 고민하는 표정이고, 대사창 위에 지금 답하는 채팅이 표시됩니다.
- AI 응답 실패 시 `fallback`, 12초 동안 채팅이 없으면 `idle` 대사를 씁니다.
- 자유 대화 중에는 키워드 반응(`triggers`)이 끼어들지 않습니다.
- 안전장치: 채팅은 데이터 블록으로만 전달(채팅 속 지시 무시 규칙), JSON 스키마로 출력 강제, 이모지·대사 태그 제거, 금칙어 마스킹, 길이 제한, IP 당 분당 요청 제한.

## 캐릭터 음성 (로컬 TTS)

화자(`who`)가 있는 대사를 캐릭터 목소리로 읽습니다 (SCR-07). 음성 볼륨에 맞춰 입이 움직입니다 (CHR-05).
TTS 서버가 없거나 설정에서 **캐릭터 음성**을 끄면 예전처럼 타이핑 효과음으로 진행합니다.
구조, 동작 규칙, 검증 결과, 알려진 제약은 [docs/tts.md](docs/tts.md) 에 정리되어 있습니다.

```
브라우저 ──/api/tts──▶ api 서버 (:8787) ──OpenAI 호환 /v1/audio/speech──▶ tts 컨테이너 (MeloTTS 한국어, CPU, :8880)
```

```bash
npm run ai:up                  # tts 도 함께 뜸 (첫 빌드는 PyTorch·모델을 받느라 몇 분 걸림)
docker compose up -d tts api   # LLM 없이 음성만 쓸 때
docker compose stop tts        # 음성 끄기 (브라우저는 효과음으로 진행)
```

연결 확인: `curl localhost:8787/api/tts/health` 또는 운영 패널의 **캐릭터 음성 (TTS)** 상태 표시. 브라우저는 15초마다 다시 확인하므로 TTS 서버가 늦게 떠도 이어서 씁니다.

- 글자 출력 속도를 음성 길이에 맞춥니다. 음성이 있는 대사에서는 `{wait}`, `{speed}` 태그와 문장부호 멈춤을 무시하고, 출력이 끝나도 음성이 끝날 때까지 기다립니다. 클릭하면 음성을 멈추고 넘어갑니다.
- 출력 속도가 **즉시**이거나 움직임 줄이기가 켜져 있으면 글자는 바로 다 보여 주고, 음성은 그대로 재생합니다.
- 다음 대사는 미리 받아 둡니다 (분기·투표·자유 대화 앞까지만). 음성이 2.5초 안에 준비되지 않으면 그 대사는 목소리 없이 진행합니다.
- 나레이션(화자 없음)은 읽지 않습니다. 일시정지하면 음성도 그 자리에서 멈춥니다.
- 캐릭터별 목소리는 스크립트에서 지정합니다 (`voice`: TTS 목소리 이름, `speed`: 0.5~2).
- 시청자 설정의 **음성 속도**(0.8~2배, 기본 1.5배)는 캐릭터 `speed` 에 곱해져 합성됩니다 (최대 3, 음 높이는 그대로). 2배를 넘는 속도를 쓰려면 tts 컨테이너를 다시 빌드하세요 (`docker compose up -d --build tts`).
- **자막 속도**를 보통보다 빠르게(빠름·매우 빠름) 고르면 음성이 있는 대사도 자막이 그만큼 먼저 나옵니다. 보통·느림은 음성에 맞춥니다.

```json
"characters": { "host": { "name": "똑똑이", "tts": { "voice": "KR", "speed": 1.05 } } }
```

| 설정 | 기본값 |
|---|---|
| `TTS_BASE_URL` (비우면 음성 끔) | compose: `http://tts:8880/v1`, `npm run server`: `http://localhost:8880/v1` |
| `TTS_MODEL` / `TTS_VOICE` | `melotts-kr` / `KR` |
| `TTS_TIMEOUT_MS` | `15000` |

다른 TTS 엔진으로 바꿀 때는 같은 OpenAI 호환 엔드포인트(`/v1/models`, `/v1/audio/speech`, wav 응답)를 제공하는 컨테이너로 교체하면 됩니다.

## URL 옵션

| 옵션 | 설명 |
|---|---|
| `?admin` | 운영 패널을 연 상태로 시작 |
| `?script=이름` | `public/scripts/이름.json` 방송을 바로 연다 (운영·테스트용, 방송 선택 기능이 꺼져 있어도 동작). 없으면 아래 [방송 목록](#방송-목록과-선택-화면) 설정을 따른다 |
| `?view=chat` | 채팅만 보이는 창 (채팅 설정의 **채팅창 새 창으로 열기**가 여는 창). 방송 창과 같은 채팅을 보여 주고, 여기서 보낸 채팅은 방송 창에서 처리 |

## 조작

| 키 | 동작 |
|---|---|
| 클릭 / Space / Enter | 출력 중이면 전체 표시, 끝났으면 다음 대사 |
| P 또는 K | 일시정지 / 재생 |
| M | 음소거 |
| C | 자막 켜기/끄기 |
| F | 전체화면 |
| ` (백틱) | 운영 패널 열기/닫기 |

## 방송 목록과 선택 화면

방송(시나리오)은 `public/scripts/` 의 JSON 파일 하나씩이고, 목록과 선택 기능은 `public/broadcasts.json` 으로 설정합니다.

```json
{
  "selectable": false,
  "broadcasts": ["demo", "vacuum", "pump", "safety"]
}
```

- `selectable: false` (기본): 선택 화면 없이 **라이브만** 보입니다. 접속(새로고침)할 때마다 `broadcasts` 중 하나를 무작위로 틉니다.
- `selectable: true`: 첫 화면이 **방송 선택 화면**(카드 목록)이 되고, 방송 화면 사이드바의 **라이브 방송** 목록에서 다른 방송으로 바로 옮겨 갈 수 있습니다.
- 방송을 추가하려면 `public/scripts/이름.json` 을 만들고 `broadcasts` 에 이름을 넣습니다. 카드의 제목·태그·썸네일 배경은 스크립트의 `meta` 와 첫 `bg` 명령에서 가져옵니다.
- 웹 Docker 이미지(`web`)는 빌드할 때 이 파일을 담으므로, 바꾼 뒤에는 이미지를 다시 빌드합니다.

| 방송 | 내용 |
|---|---|
| `demo` | 식각 챔버 PM 후 파티클 급증 → 시즈닝 부족 |
| `vacuum` | CVD 챔버 ROR 불합격 → 헬륨 리크 디텍터로 뷰포트 O-ring 찾기 |
| `pump` | 드라이 펌프 전류 상승 경고 → N2 퍼지 부족으로 부산물 퇴적 |
| `safety` | LOTO 안전 특집 → 잠금·표지 후 잔류 에너지 제거와 무에너지 확인 퀴즈 |

배경 프리셋: `studio`, `night`, `cafe`, `fab`(클린룸), 또는 이미지 경로.

## 스크립트 작성

`public/scripts/*.json` — 예시는 [demo.json](public/scripts/demo.json).

- 명령: `say`, `expr`, `show`, `hide`, `bg`, `effect`(shake/flash/cutin), `sfx`(hit/flash/chime/pop/whoosh), `bgm`, `chat`, `banner`(방송 제목 배너), `notice`(채팅 고정 공지, text 생략 시 내림), `vote`(시청자 투표), `wait`, `label`, `jump`, `call`, `return`, `end`
- 대사 태그: `{red}..{/red}` `{blue}` `{green}` `{yellow}` `{color:#hex}` `{b}` `{shake}` `{wait:ms}` `{speed:배율}`, 리터럴 `{`는 `{{`
- 표정: `normal`, `smile`, `angry`, `surprised`, `thinking`, `point`, `sad`
- 배경 프리셋: `studio`, `night`, `cafe` (또는 이미지 경로)
- `triggers`: 해당 `label` 블록을 호출하는 조건
  - `keyword`: 시청자 채팅에 키워드가 있을 때 (`$user` = 채팅 작성자)
  - `event`: `donation` 이벤트(후원)가 생겼을 때 (`$user`, 후원은 `$amount`)
- `meta.notice`: 채팅 고정 공지 초기값 (대사 태그로 색상 강조 가능)
- `say.reactions`: 대사에 맞춰 가상 시청자들이 칠 채팅 목록
- 대사가 대사창 3줄을 넘으면 자동으로 페이지가 나뉩니다. 클릭하거나 자동 진행 시 다음 페이지로 넘어갑니다.

### 시청자 투표

```json
{ "cmd": "vote", "question": "PM 후 파티클 급증, 원인은?", "seconds": 15, "options": [
  { "text": "시즈닝 부족", "jump": "v_season", "weight": 3 },
  { "text": "진공 리크", "jump": "v_leak" }
] }
```

- 선택지 2~4개. 시청자는 채팅에 번호(`1`, `!1`, `1번`)를 치거나, 선택지를 클릭하거나, 숫자 키를 눌러 투표합니다 (1인 1표).
- 시간이 끝나거나 운영 패널에서 **투표 마감**을 누르면 최다 득표 선택지의 `jump` label 로 이동합니다 (동점이면 앞 번호).
- 이후 대사에서 `$winner`(이긴 선택지), `$winnerPct`(득표율)를 쓸 수 있습니다.
- `weight`: 가상 시청자가 그 선택지를 고를 상대적 확률 (기본 1, 0이면 봇이 고르지 않음).

### 채널 소개 / 채팅 설정 / 방송 정보 편집

- 채팅 헤더의 톱니바퀴: **글자 크기**(작게/보통/크게), **채팅 시간 표시**, **채팅창 새 창으로 열기**. 설정은 브라우저에 저장되고 새 창과 공유됩니다.
- 운영 패널 **방송 정보**: 제목·카테고리·태그(쉼표로 구분, 최대 5개)를 바꾸면 화면, 탭 제목, 제목 배너에 바로 반영됩니다.

### 채팅 이모티콘

채팅에 `:이름:` 으로 입력하거나 입력창 왼쪽 버튼으로 고릅니다.
`똑똑웃음` `똑똑놀람` `똑똑눈물` `똑똑화남` `하트` `웨이퍼` `ㅋㅋ` `박수` — 모두 `src/chat/emotes.ts` 에 코드로 그린 오리지널 SVG입니다.

### 진행자 외형 선택

방송 시작 화면에서 진행자(첫 번째 캐릭터 `host`)의 외형을 고를 수 있습니다. 선택은 방송별로 브라우저에 저장되고, 이름·대사·AI 페르소나·TTS 목소리는 스크립트 그대로입니다.

| 외형 | 설명 |
|---|---|
| 기본 로봇 | 아래의 3D 리그 로봇 |
| 모드 1 · 2D 리그 | `public/rigs/mod1` ([robot-rig-2](https://github.com/reiple/robot-rig-2) `5d7569f` 기반 WebGL 리그) |
| 모드 2 · 2D 리그 | 같은 실행기를 `?rig=mod2` 로 공유, 에셋은 `tools/prep-mod2.py` 로 생성 |
| 모드 3 · 2D 리그 | 같은 실행기를 `?rig=mod3` 로 공유, 에셋은 `tools/prep-mod3.py` 로 생성 |
| 내장 2D | 코드로 그린 캐릭터 |

2D 리그는 방송의 표정·시선·TTS 음량에 맞춰 표정 전환, 눈 깜빡임, 립싱크를 합니다. WebGL2 가 없으면 내장 2D 로 대체합니다. 리그 구조, 에셋 재생성 방법, 다음 단계 계획은 [docs/host-profiles.md](docs/host-profiles.md) 에 있습니다.

### 캐릭터 이미지 교체

데모 방송의 똑똑이는 **3D 리그 로봇**(`public/models/robot.glb`, [reiple/robot-rig-1](https://github.com/reiple/robot-rig-1)의 Blender 리그)입니다. 캐릭터 정의에 `model`(glTF/GLB 경로)을 넣으면 three.js 로 그리며, 표정은 셰이프키(`blink_L/R`, `eyeSmile`, `mouthOpen`, `smile`, `pucker`, `browUp/Down`)와 뼈(`hips`·`chest`·`neck`·`head`, 팔, `antenna`, `eye_L/R`)로 만듭니다.

- **그린 얼굴** (`"face": "drawn"`, 데모 방송 기본값): 얼굴 메시 대신 머리 앞면에 눈·입·볼을 그립니다 (`src/stage/drawnFace.ts`). 색은 캐릭터 시그니처(노란 발광 눈, 크림색 이빨)를 그대로 쓰고, 화남은 `> <` 눈, 슬픔은 눈물처럼 무섭지 않은 표정으로 그립니다. 머리가 1.14배 커지고, 표정이 바뀔 때 몸이 한 번 통 튀며, 웃을 때 좌우로 흔들흔들합니다. 방향과 비교는 [docs/cute-direction.md](docs/cute-direction.md).
- `face` 를 빼면(`"mesh"`) 모델의 얼굴 셰이프키를 그대로 씁니다.
- 음성 볼륨에 맞춰 입이 열리고 가슴 그릴이 빛납니다. 고개·시선이 마우스를 따라오는 기능은 기본으로 꺼져 있고, 운영 패널의 **마우스 따라 움직이기** 로 켭니다 (브라우저에 저장). 안테나와 팔은 스프링으로 흔들립니다.
- 표정별 리그 값은 `src/stage/rigPose.ts` 에서 조정합니다 (`RIG_EXPRS`: 셰이프키 얼굴, `RIG_EXPRS_DRAWN`: 그린 얼굴). 같은 뼈·셰이프키 이름을 가진 다른 모델로 바꿔 끼울 수 있습니다.
- 표정 비교 실험 페이지: `npm run dev` 후 `/lab/cute.html`
- three.js 는 `model` 캐릭터가 있을 때만 따로 불러옵니다. WebGL 이 없거나 모델을 못 불러오면 `sprites` 또는 코드로 그린 캐릭터(`palette`)로 대신합니다.

```json
"host": { "name": "똑똑이", "model": "/models/robot.glb", "face": "drawn", "palette": { "hair": "#4f7f8c" } }
```

`model` 이 없으면 코드로 그린 임시 캐릭터를 씁니다. 표정별 이미지를 넣으려면 캐릭터 정의에 `sprites`를 추가하세요 (입 닫힘, 입 열림 순서).

```json
"host": {
  "name": "똑똑이",
  "sprites": {
    "normal": ["/chars/ddok_normal_0.png", "/chars/ddok_normal_1.png"],
    "smile":  ["/chars/ddok_smile_0.png",  "/chars/ddok_smile_1.png"]
  }
}
```
