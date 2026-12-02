import { pick, rand, randInt } from '../util';
import type { ChatMessage } from './ChatPanel';

const NICKS = [
  '야간조생존자', '진공펌프', '웨이퍼러버', '클린룸요정', '방진복장인', 'PM마스터',
  '설비3년차', '에칭장인', 'CVD지킴이', '파티클헌터', '리크체크중', 'O링교체중',
  '레시피덕후', '알람지옥', '교대근무중', 'FOUP배달부', '스펙인기원', '새벽PM조',
];

const LINES = [
  'ㅋㅋㅋㅋㅋ', 'ㅎㅇㅎㅇ', '야간조 출석!', '출석!', '점심시간에 보는 중', 'ㄹㅇㅋㅋ',
  '설명 깔끔하다', '똑똑이 화이팅!', '이 방송 유익하네', '처음 왔어요!', '헉', 'ㄷㄷ',
  '오 진짜?', '다음 방송 언제 해요?', '퇴근길에 보는 중', 'PM 끝나고 보는 중', '알람 또 떴다ㅠ',
  '공감ㅋㅋ', '이거 우리 라인 얘기임', '오늘 주제 뭐예요?', '팔로우 박고 갑니다', '👀', '👏👏👏',
  '메모 중', '시즈닝 국룰', '설비 무사고 기원',
  ':똑똑웃음:', ':하트: :하트:', ':ㅋㅋ:', ':박수: :박수:', '오늘도 :하트:', ':똑똑놀람:', ':웨이퍼: :웨이퍼:',
];

const DONATION_LINES = ['커피 한 잔 하세요!', '덕분에 알람 잡았어요', '응원합니다!!', '야간조 화이팅!'];

/** 가상 시청자 채팅 생성기 */
export class BotChat {
  private timer = 0;
  private running = false;
  private lastDonation = Date.now();
  private pending: number[] = [];

  private lastEvent = Date.now();

  constructor(
    private emit: (m: ChatMessage) => void,
    private onDonation: (user: string, amount: number, text: string) => void,
    private onFollow?: (user: string, kind: 'follow' | 'subscribe') => void,
  ) {}

  start() {
    if (this.running) return;
    this.running = true;
    this.tick();
  }

  stop() {
    this.stopVoting();
    this.running = false;
    clearTimeout(this.timer);
    this.pending.forEach(clearTimeout);
    this.pending = [];
  }

  private tick = () => {
    if (!this.running) return;
    const now = Date.now();
    if (now - this.lastDonation > 50000 && Math.random() < 0.08) {
      this.lastDonation = now;
      this.onDonation(pick(NICKS), pick([1000, 1000, 2000, 3000, 5000, 10000]), pick(DONATION_LINES));
    } else if (this.onFollow && now - this.lastEvent > 35000 && Math.random() < 0.1) {
      this.lastEvent = now;
      this.onFollow(pick(NICKS), Math.random() < 0.75 ? 'follow' : 'subscribe');
    } else {
      this.emit(this.randomMsg(pick(LINES)));
    }
    this.timer = window.setTimeout(this.tick, rand(700, 2800));
  };

  private voteTimer = 0;

  /**
   * 투표 참여: 가중치에 따라 번호를 골라 투표하고, 일부는 채팅에도 번호를 친다.
   * 모든 가중치가 0이면 봇은 투표하지 않는다.
   */
  startVoting(weights: number[], cast: (user: string, index: number) => boolean, active: () => boolean) {
    this.stopVoting();
    const sum = weights.reduce((a, b) => a + b, 0);
    if (!this.running || sum <= 0) return;
    const target = randInt(25, 60);
    let n = 0;
    const step = () => {
      if (!this.running || !active() || n >= target) return;
      let r = Math.random() * sum;
      let idx = 0;
      while (idx < weights.length - 1 && r >= weights[idx]) r -= weights[idx++];
      const user = `${pick(NICKS)}${randInt(1, 99)}`;
      if (cast(user, idx)) {
        n++;
        if (Math.random() < 0.4) this.emit({ user, text: pick([`${idx + 1}`, `!${idx + 1}`, `${idx + 1}번`]) });
      }
      this.voteTimer = window.setTimeout(step, rand(80, 450));
    };
    this.voteTimer = window.setTimeout(step, rand(400, 900));
  }

  stopVoting() {
    clearTimeout(this.voteTimer);
  }

  /** 대사에 맞춘 반응 채팅 (여러 명이 살짝 시간차를 두고) */
  burst(lines: string[]) {
    if (!this.running) return;
    const n = Math.min(lines.length + randInt(0, 2), 6);
    for (let i = 0; i < n; i++) {
      const id = window.setTimeout(() => this.emit(this.randomMsg(pick(lines))), rand(500, 3500));
      this.pending.push(id);
    }
    if (this.pending.length > 50) this.pending.splice(0, this.pending.length - 50);
  }

  private randomMsg(text: string): ChatMessage {
    const r = Math.random();
    return {
      user: pick(NICKS),
      text,
      badges: r < 0.05 ? ['manager'] : r < 0.35 ? ['sub'] : [],
    };
  }
}
