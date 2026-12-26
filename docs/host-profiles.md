# 방송 진행자 선택 계획

## 1단계 — 외형 선택 (구현)

- 방송 시작 화면에서 기본 로봇 / mod1·mod2·mod3 2D 리그 / 내장 2D 중 하나를 고른다.
- 선택은 방송별로 브라우저에 저장하고, 기존 방송의 첫 번째 캐릭터(`host`) 외형에만 적용한다.
- [robot-rig-2](https://github.com/reiple/robot-rig-2) 커밋 `5d7569f`의 웹 리그를 `public/rigs/mod1`에 포함한다. 투명 배경 임베드에서 방송의 표정·시선·TTS 음량으로 원본 리그의 눈 깜빡임, 입 패치 립싱크와 애니메이션을 구동한다. 원본 PNG는 `character/mod1`에 Git LFS로 보관한다.
- mod1의 원본 '활짝 웃음' 입은 그림에 크게 고정되어 있으므로, 웃음에는 옅은 미소 그림과 감은 눈·작은 입 패치를 합성한다. 말하는 미소·윙크의 입 패치도 절반 정도로 줄인다.
- mod2는 `character/mod2`의 PNG 9장을 `tools/prep-mod2.py`로 배경 제거·눈/입 패치 아틀라스·WebP/리그 메타데이터로 변환해 `public/rigs/mod2/assets`에 포함한다. mod1의 WebGL 실행기를 `?rig=mod2`로 공유하며 표정 전환, 고개·시선·눈 깜빡임과 음량 기반 립싱크를 제공한다.
- mod3는 `character/mod3`의 PNG 9장을 `tools/prep-mod3.py`로 보라색 배경 제거·눈/입 패치·WebP/리그 메타데이터로 변환해 `public/rigs/mod3/assets`에 포함한다. `?rig=mod3`로 같은 WebGL 실행기를 공유한다. 얼굴의 보라색 눈은 남기고 머리카락 사이의 보라색 배경만 제거하도록 색상과 연결 영역을 구분한다.
- 마우스를 따라 얼굴·시선이 움직이는 기능은 기본적으로 꺼져 있다. 방송 중 운영 패널의 `마우스 따라 움직이기` 버튼에서 켜고 끌 수 있고 선택은 브라우저에 저장된다. 끄면 마우스 시선을 정면으로 되돌린다. 원래의 간헐적인 대기 애니메이션은 별도로 유지한다.
- 이름, 대사, AI 페르소나와 TTS 목소리는 방송 스크립트 그대로 유지한다. WebGL2를 사용할 수 없으면 내장 2D 캐릭터로 대체한다.

### 원본 이미지 (Git LFS)

`character/mod1`·`mod2`·`mod3`의 표정 원본 PNG(각 9장, 약 58MB)는 Git LFS로 커밋되어 있다 (`.gitattributes`: `character/**/*.png`). 클론 전에 `git lfs install`을 한 번 실행해야 실제 이미지를 받는다. LFS 없이 클론했다면 git-lfs 설치 후 `git lfs pull`을 실행한다. 웹 화면은 `public/rigs/`의 생성 에셋만 쓰므로 원본이 없어도 방송은 동작한다.

### mod2·mod3 리그 에셋 다시 만들기

`character/mod2` 또는 `character/mod3`의 원본 PNG 9장을 쓴다. Python 가상 환경에 `pillow`, `numpy`, `scipy`를 설치하고 각각 `python tools/prep-mod2.py` 또는 `python tools/prep-mod3.py`를 실행한다. 생성된 `public/rigs/mod2/assets` 또는 `public/rigs/mod3/assets`를 서비스한다. 배경색과 눈/입 패치 좌표는 각 그림에 맞췄다. mod2·mod3의 웃음은 원본 그림을 유지한다 (mod1 전용 큰 입 보정은 적용하지 않는다).

## 2단계 — 독립된 캐릭터로 확장 (미구현)

- 캐릭터별 표시 이름, 자기소개/대사, AI 페르소나, TTS 목소리를 정의하고 서버의 허용 목록에서 선택하도록 한다. 클라이언트 입력으로 서버 페르소나/목소리를 임의 변경하지 않는다.
- 추가 캐릭터 리그의 표정/립싱크 인터페이스를 정의한다 (mod1·mod2·mod3는 공유 WebGL 실행기와 각각의 이미지·패치 메타데이터로 구현됨).
- 방송 중 전환과 여러 진행자의 동시 출연이 필요하다면, 현재의 방송 시작 전 단일 진행자 선택과 별도 기능으로 설계한다.

## 확인

`npm run test`, `npm run build`, `npx playwright test e2e/broadcast.spec.ts -g '외형|모드 2|모드 3'`, `npx playwright test e2e/mod1-mouth.spec.ts`
