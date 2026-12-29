import { describe, expect, it } from 'vitest';
import { rms, speechText } from '../src/audio/Voice';

describe('speechText', () => {
  it('이모지 제거, 공백 정리', () => {
    expect(speechText('안녕  하세요 🍰\n반가워')).toBe('안녕 하세요 반가워');
  });
  it('읽을 글자가 없으면 null', () => {
    expect(speechText('…!!')).toBeNull();
  });
});

describe('rms', () => {
  it('무음은 0, 진폭 a 의 사각파는 a', () => {
    expect(rms(new Float32Array(100))).toBe(0);
    expect(rms(Float32Array.from({ length: 100 }, (_, i) => (i % 2 ? 0.5 : -0.5)))).toBeCloseTo(0.5);
    expect(rms(new Float32Array(0))).toBe(0);
  });
});

import { voiceCharMs } from '../src/dialogue/DialogueBox';

describe('voiceCharMs (음성이 있는 대사의 자막 속도)', () => {
  // 2초 음성, 46글자 → 음성에 맞추면 글자당 40ms
  it('보통 이하 설정이면 음성 길이에 맞춘다', () => {
    expect(voiceCharMs(2, 46, 40)).toBeCloseTo(40);
    expect(voiceCharMs(2, 46, 70)).toBeCloseTo(40); // 음성보다 느려지지 않는다
  });
  it('더 빠른 설정이면 그 비율만큼 자막이 음성보다 앞서간다', () => {
    expect(voiceCharMs(2, 46, 20)).toBeCloseTo(20);
    expect(voiceCharMs(2, 46, 10)).toBeCloseTo(10);
  });
});
