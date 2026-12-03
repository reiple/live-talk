# 똑똑이 귀여운 방향 레퍼런스

3D 리그 로봇(똑똑이)의 표정과 행동이 무섭다는 피드백을 받아, 귀여운 캐릭터·버튜버의 공통 원칙을 정리하고 같은 리그로 실험한 결과입니다.

> **결정: B안(머리에 직접 그린 얼굴)을 적용했습니다.** 캐릭터 정의의 `"face": "drawn"` (데모 방송 기본값), 코드는 `src/stage/drawnFace.ts`·`RigCharacter.ts`·`rigPose.ts`(`RIG_EXPRS_DRAWN`, `bounce`).
>
> ![방송 화면에 적용한 그린 얼굴](images/cute/app-expressions.png)

**기준: 캐릭터의 전반적인 색은 시그니처라 그대로 둡니다.** 청회색 몸, 빨간 귀와 안테나 구슬, 짙은 관절, 회색 주먹, 노란 발광 눈, 연두 그릴. 귀여움은 얼굴 모양, 비율, 볼터치, 움직임으로만 만듭니다.

<img src="images/cute/original-concept.png" alt="똑똑이 원본 콘셉트" width="280">

![현재 / A안 / B안 / C안 비교](images/cute/compare.png)

실험 페이지: `npx vite` 실행 후 `http://localhost:5173/lab/cute.html` (`lab/cute.ts`, `?looks=current,B` 처럼 골라 볼 수 있음).
캡처는 정지 화면이고, 모델 파일(`robot.glb`)은 고치지 않았습니다. 모두 three.js 에서 실행 중에 바꾼 것입니다.

## 지금 모습이 무서운 이유

| 요소 | 지금 | 왜 무섭게 보이나 |
|---|---|---|
| 입 | 이빨 열 줄이 드러난 넓은 입 | 이를 드러낸 얼굴은 위협·긴장으로 읽힌다. 웃는 표정에서도 이빨이 보여 억지 웃음 같다 |
| 눈 | 반짝임 없는 주황 원 | 하이라이트가 없어 멍하거나 노려보는 눈. 표정마다 모양이 거의 같다 |
| 눈썹 | 두껍고 짙은 일자 막대 | 기본 상태부터 굳은 인상. `angry` 에서는 노려보는 얼굴 |
| 비율 | 각진 머리가 몸과 비슷한 크기 | 머리가 클수록 어려 보이는데, 지금은 어른 비율 |
| 행동 | `angry` 노려보기, `sad` 고개 숙이고 이빨 | 표정이 '감정 연기'보다 '실제 위협'에 가깝다 |

색 자체는 문제가 아닙니다. 아래 B안처럼 같은 색에서도 얼굴만 바꾸면 인상이 크게 달라집니다.

## 귀여운 캐릭터의 공통 원칙

1. **아기 얼굴 비율(Kindchenschema)**: 큰 머리, 둥근 얼굴, 큰 눈이 귀엽고 돌봐 주고 싶은 느낌을 만든다 (Lorenz). 실제 연구에서도 이 특징이 강할수록 더 귀엽게 평가된다.
2. **눈은 크게, 낮게, 넓게**: 눈과 귀를 얼굴 아래쪽에 두면 이마가 넓어져 어려 보인다. 눈이 서로 가까우면 사냥하는 동물처럼 날카로워 보인다.
3. **얼굴 요소는 최소로**: 세부가 많으면 귀여움이 금방 '섬뜩함'으로 바뀐다. 코·이빨·눈썹은 빼거나 아주 단순하게 한다.
4. **눈의 반짝이**: 큰 눈 + 흰 하이라이트 점 1~2개가 생기를 준다.
5. **볼터치**: 분홍 볼은 '부끄럼·친근함' 신호. 거의 모든 귀여운 캐릭터에 들어간다.
6. **둥근 실루엣**: 각진 모서리보다 둥근 형태가 부드럽다. (똑똑이는 색을 지키고, 필요하면 머리 모서리만 더 둥글게)
7. **로봇이라면 '화면 얼굴'**: 귀여운 로봇 3D 에셋들은 머리 앞을 화면으로 만들고 눈·입을 발광 그림으로 그린다. 그림(텍스처)만 바꾸면 표정, 이모지, 상태 표시를 자유롭게 만들 수 있다.
8. **움직임은 통통 튀게**: 버튜버 리깅에서 귀여움을 만드는 것은 고개 갸웃(Angle Z), 숨쉬기 아이들 모션, 몸이 살짝 눌렸다 펴지는 바운스, 머리 장식이 늦게 따라오는 물리 흔들림이다.

## 실험 결과

세 안 모두 색은 그대로이고, 머리를 1.14배 키우고 표정값(고개 갸웃, 노려보기 대신 볼 부풀리기)을 조정했습니다.

### A안: 기존 얼굴 메시 + 최소 수정

- 바꾼 것: 이빨·눈썹 숨김, 귀와 같은 빨강 계열 볼터치
- 좋아진 점: 노려보는 인상은 줄었다.
- 한계: **입이 큰 검은 사각형으로 남아** 놀람·화남에서는 비명 같다. 입·눈 크기와 모양이 모델에 굳어 있어 더 바꾸려면 Blender 에서 모델(`robot-rig-1/vtuber-test/blender/robot.py`)을 다시 만들어야 한다.

### B안: 머리에 직접 그린 얼굴 — 추천

- 원래 얼굴 메시를 숨기고, 머리 앞면에 투명 그림(캔버스 텍스처)을 붙여 눈·입·볼을 그린다. 머리의 청회색이 그대로 보인다.
- 시그니처 유지: 노란 발광 동그란 눈(가운데가 밝은 크림색), 크림색 이빨 입. 이빨 입은 **작고 둥근 알약 모양**으로 바꿔 `normal`·`smile`·`point` 에만 쓴다.
- 표정: `normal` 반짝이 눈 + 작은 이빨 입, `smile` ^ ^ 눈 + 웃는 이빨 입, `angry` > < 눈 + 삐죽 입, `surprised` 큰 눈 + o 입, `thinking` 위를 보는 눈 + 말줄임표, `point` 윙크, `sad` 반쯤 감긴 눈 + 눈물
- 좋은 점
  - 원본 콘셉트(위 그림)의 인상을 가장 잘 유지하면서도, 화나거나 슬픈 표정이 '삐짐', '훌쩍'으로 귀엽게 읽힌다.
  - 모델 파일을 고치지 않고 코드만으로 만들 수 있다. 지금 리그의 고개·몸·팔·안테나 움직임은 그대로 쓴다.
  - 하트 눈, 별 눈, 땀방울, 물음표 같은 표정이나, 방송 주제에 맞춘 경고 아이콘·진행 막대 연출을 쉽게 늘릴 수 있다.
  - 립싱크는 음성 볼륨에 맞춰 입 그림 크기만 바꾸면 된다.
- 주의할 점
  - 그림이 평면이라 머리를 크게 돌리면 티가 난다. 고개 각도는 지금처럼 작게 둔다.
  - 매 프레임 다시 그리면 모바일에서 부담이 될 수 있다 → 표정·깜빡임·입 크기가 바뀔 때만 다시 그린다.

### C안: 어두운 화면 패널 + 같은 얼굴

- B안과 같은 그림을 어두운 화면 패널 위에 그린다. 눈이 더 또렷하게 빛나고 '모니터 얼굴 로봇' 느낌이 강하다.
- 다만 얼굴 면적이 검게 바뀌어 원본의 청회색 얼굴 인상이 약해진다. 시그니처를 지키는 기준에서는 B안이 낫다.

## 행동(모션) 방향

지금 리그 값(`src/stage/rigPose.ts`, `RigCharacter.ts`)에서 바꿀 것:

| 지금 | 귀여운 방향 |
|---|---|
| `angry`: 고개 숙이고 노려보기 (`pitch +0.1`, 눈썹 찡그림) | 고개를 옆으로 돌리고 볼 부풀리기 (`yaw`, `roll`, `pucker`) |
| `sad`: 고개 푹 숙이기 | 고개 갸웃 + 시선만 아래로, 몸이 살짝 움츠러드는 바운스 |
| 기본 고개 흔들림이 작고 무표정 | 기본 상태에서 살짝 웃는 입, 가끔 고개 갸웃 |
| 표정 전환이 부드럽게 옮겨 가기만 함 | 표정이 바뀔 때 몸이 한 번 통 튀었다가(눌림→폄) 자리 잡기 |
| 말할 때 작은 끄덕임 | 문장 끝에 고개 갸웃, 기쁠 때 좌우로 흔들흔들 |
| 안테나·팔 스프링 흔들림 | 유지 (귀여운 2차 모션) |

## 적용 내용과 남은 일

적용함
- 그린 얼굴: 표정 7종, 깜빡임(눈이 감기면 아래로 둥근 선), 시선(눈·입 위치가 따라감), 립싱크(음성 볼륨만큼 입이 벌어지고 위 이빨 줄과 혀가 보임)
- 다시 그리기는 표정·시선·깜빡임·입 크기가 눈에 띄게 바뀔 때만 (`faceKey`)
- 머리 1.14배, 안테나가 잘리지 않게 카메라를 조금 위로
- 표정이 바뀔 때 통 튀는 바운스(위로 튈 때 머리가 길쭉, 내려앉을 때 납작), 웃을 때 좌우 흔들흔들. '움직임 줄이기' 설정에서는 끔
- 표정값: 화남은 고개를 옆으로 돌려 갸웃, 슬픔은 고개 갸웃 + 시선 아래

남은 일
- 하트 눈, 별 눈, 땀방울, 물음표 같은 표정 추가 (스크립트의 `expr` 이름으로)
- 문장 끝 고개 갸웃 같은 말하기 모션
- 필요하면 Blender 에서 머리 모서리를 더 둥글게(`bevel` 값). 색은 바꾸지 않는다

## 참고 자료

- 귀여운 캐릭터 디자인 원칙: [The Elements of Cute Character Design (Envato Tuts+)](https://design.tutsplus.com/articles/the-elements-of-cute-character-design--vector-3533), [10 tips for kawaii character design (Creative Bloq)](https://www.creativebloq.com/character-design/10-tips-kawaii-character-design-514833), [Kawaii (Wikipedia)](https://en.wikipedia.org/wiki/Kawaii)
- 아기 얼굴 비율 연구: [Baby schema and cuteness (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC8786738), [Springer AI & Society 2024](https://link.springer.com/article/10.1007/s00146-024-01878-3/fulltext.html)
- 화면 얼굴 로봇 에셋 예시: [Cute Robot (Fab, 발광 얼굴 텍스처로 표정 교체)](https://www.fab.com/listings/0fecd4a6-376d-4505-b73a-ca43ce0689b3), [Cute rectangular robot for VRChat (CGTrader)](https://www.cgtrader.com/3d-models/character/sci-fi-character/cute-rectangular-robot-for-vrchat), [Cute Robot Character - Blender (CGTrader, 셰이프키 눈·입)](https://www.cgtrader.com/3d-models/character/sci-fi-character/cute-robot-character-blender)
- 버튜버 리깅·모션: [VTuber rigging tips (VIVERSE)](https://news.viverse.com/post/vtuber-rigging-tips-and-tricks-for-beginners-workflow), [Live2D rigging explained (VIVERSE)](https://news.viverse.com/post/live2d-rigging-explained), [How to Rig a VTuber Model in Live2D (Medium)](https://medium.com/@animationriggingtutorials/how-to-rig-a-vtuber-model-in-live2d-318b8727b1df)

다른 캐릭터의 그림이나 스크린샷은 저작권 때문에 저장소에 넣지 않았습니다. 위 링크에서 직접 보시고, 이 문서의 그림은 모두 똑똑이 리그로 새로 렌더링한 것입니다.
