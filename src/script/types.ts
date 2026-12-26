import type { VoteOption } from '../vote/VotePanel';

export type Position = 'left' | 'center' | 'right';

export interface CharacterDef {
  name: string;
  nameColor?: string;
  /** 타이핑 효과음 음색: blip_high | blip_mid | blip_low | blip_soft */
  voice?: string;
  /** 표정 → [입 닫힘, 입 열림] 이미지. 없으면 내장 플레이스홀더 사용 */
  sprites?: Record<string, [string, string]>;
  /** robot-rig-2 일러스트 리그 임베드 페이지 경로 */
  rig2?: string;
  /** 3D 리그 모델(glTF/GLB) 경로. 있으면 sprites 보다 우선 (예: reiple/robot-rig-1 의 robot.glb) */
  model?: string;
  /**
   * 3D 리그 얼굴: "mesh" 모델의 얼굴 셰이프키(기본), "drawn" 머리 앞면에 그린 얼굴(눈·입·볼).
   * drawn 은 표정이 더 귀엽고 머리가 조금 커진다 (docs/cute-direction.md)
   */
  face?: 'mesh' | 'drawn';
  /** 캐릭터 음성 (TTS). voice: TTS 엔진의 목소리 이름, speed: 0.5~2 */
  tts?: { voice?: string; speed?: number };
  /** 플레이스홀더 캐릭터 색상 */
  palette?: { hair?: string; eyes?: string; outfit?: string; accent?: string };
}

export type Command =
  | { cmd: 'say'; who?: string; expr?: string; text: string; speed?: number; reactions?: string[] }
  | { cmd: 'expr'; who: string; expr: string }
  | { cmd: 'show'; who: string; pos?: Position; expr?: string }
  | { cmd: 'hide'; who: string }
  | { cmd: 'bg'; src: string; transition?: 'cut' | 'fade' }
  | { cmd: 'effect'; type: 'shake' | 'flash' | 'cutin'; text?: string }
  | { cmd: 'sfx'; src: string }
  | { cmd: 'bgm'; src?: string; volume?: number }
  | { cmd: 'chat'; user: string; text: string; donation?: number }
  /** 방송 제목 배너 (기본값: meta.title / meta.channel) */
  | { cmd: 'banner'; text?: string; sub?: string; ms?: number }
  /** 채팅 고정 공지. text 가 없으면 공지를 내린다 */
  | { cmd: 'notice'; text?: string }
  /**
   * 시청자 투표 (선택지 2~4개). 이긴 선택지의 jump label 로 이동하고,
   * 이후 대사에서 $winner(선택지 글자), $winnerPct(득표율) 를 쓸 수 있다.
   */
  | { cmd: 'vote'; question: string; options: VoteOption[]; seconds?: number }
  /** 자유 대화: seconds 동안 시청자 채팅에 AI 로 대답 (AI 서버가 없으면 건너뜀) */
  | { cmd: 'freetalk'; seconds?: number }
  | { cmd: 'wait'; ms: number }
  | { cmd: 'label'; name: string }
  | { cmd: 'jump'; to: string }
  | { cmd: 'call'; to: string }
  | { cmd: 'return' }
  | { cmd: 'end' };

export type StreamEvent = 'donation';

/** keyword 또는 event 중 하나로 발동한다. label 블록에서 $user, $amount 를 쓸 수 있다. */
export interface Trigger {
  /** 시청자 채팅에 포함되면 발동 */
  keyword?: string;
  /** 후원 이벤트 발생 시 발동 */
  event?: StreamEvent;
  /** 실행할 label 이름 (블록은 return 으로 끝나야 함) */
  call: string;
  cooldownMs?: number;
}

export interface StreamMeta {
  title: string;
  channel: string;
  category?: string;
  tags?: string[];
  loop?: boolean;
  /** 채팅 고정 공지 초기값 (대사 태그 사용 가능) */
  notice?: string;
}

/** AI 자유 대화 설정. persona/examples 는 서버가 이 파일에서 직접 읽는다. */
export interface ScriptAi {
  /** 대답할 캐릭터 id (기본: characters 의 첫 번째) */
  who?: string;
  persona: string;
  examples?: { chat: string; reply: string; expr?: string }[];
  /** AI 대답 실패 시 대사 */
  fallback?: string[];
  /** 채팅이 조용할 때 잡담 대사 */
  idle?: string[];
}

export interface ScriptFile {
  meta: StreamMeta;
  ai?: ScriptAi;
  characters: Record<string, CharacterDef>;
  triggers?: Trigger[];
  script: Command[];
}
