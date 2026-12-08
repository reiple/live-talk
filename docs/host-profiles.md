# 방송 진행자 선택 계획

## 1단계 — 외형 선택 (구현)

- 방송 시작 화면에서 기본 로봇 / mod1 2D 리그 / mod2 2D 리그 / 내장 2D 중 하나를 고른다.
- 선택은 방송별로 브라우저에 저장하고, 기존 방송의 첫 번째 캐릭터(`host`) 외형에만 적용한다.
- [robot-rig-2](https://github.com/reiple/robot-rig-2) 커밋 `5d7569f`의 웹 리그를 `public/rigs/mod1`에 포함한다. 투명 배경 임베드에서 방송의 표정·시선·TTS 음량으로 원본 리그의 눈 깜빡임, 입 패치 립싱크와 애니메이션을 구동한다. 원본 PNG는 `character/mod1`에 그대로 둔다.
- mod1의 원본 '활짝 웃음' 입은 그림에 크게 고정되어 있으므로, 웃음에는 옅은 미소 그림과 감은 눈·작은 입 패치를 합성한다. 말하는 미소·윙크의 입 패치도 절반 정도로 줄인다.
- mod2는 `character/mod2`의 PNG 9장을 `tools/prep-mod2.py`로 배경 제거·눈/입 패치 아틀라스·WebP/리그 메타데이터로 변환해 `public/rigs/mod2/assets`에 포함한다. mod1의 WebGL 실행기를 `?rig=mod2`로 공유하며 표정 전환, 고개·시선·눈 깜빡임과 음량 기반 립싱크를 제공한다. 원본 PNG는 커밋하지 않는다.
- 이름, 대사, AI 페르소나와 TTS 목소리는 방송 스크립트 그대로 유지한다. WebGL2를 사용할 수 없으면 내장 2D 캐릭터로 대체한다.

### mod2 리그 에셋 다시 만들기

원본 PNG 9장을 `character/mod2`에 둔 뒤, Python 가상 환경에 `pillow`, `numpy`, `scipy`를 설치하고 `python tools/prep-mod2.py`를 실행한다. 생성된 `public/rigs/mod2/assets`만 서비스·커밋한다. 빨간 배경의 알파 매팅과 표정별 눈/입 패치는 mod2 그림 좌표에 맞췄다. mod2의 '밝은 웃음'은 원본 자체의 작은 미소를 유지한다 (mod1 전용 큰 입 보정은 적용하지 않는다).

## 2단계 — 독립된 캐릭터로 확장 (미구현)

- 캐릭터별 표시 이름, 자기소개/대사, AI 페르소나, TTS 목소리를 정의하고 서버의 허용 목록에서 선택하도록 한다. 클라이언트 입력으로 서버 페르소나/목소리를 임의 변경하지 않는다.
- 추가 캐릭터 리그의 표정/립싱크 인터페이스를 정의한다 (mod1·mod2는 공유 WebGL 실행기와 각각의 이미지·패치 메타데이터로 구현됨).
- 방송 중 전환과 여러 진행자의 동시 출연이 필요하다면, 현재의 방송 시작 전 단일 진행자 선택과 별도 기능으로 설계한다.

## 확인

`npm run test`, `npm run build`, `npx playwright test e2e/broadcast.spec.ts -g '외형|모드 2'`, `npx playwright test e2e/mod1-mouth.spec.ts`
