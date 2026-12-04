import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { anthropicParams, openAiBody, type ChatMessage } from '../src/llm.ts';

const msgs: ChatMessage[] = [
  { role: 'system', content: '너는 똑똑이' },
  { role: 'user', content: '예시' },
  { role: 'assistant', content: '{"expr":"smile","text":"네"}' },
  { role: 'user', content: '안녕' },
];

describe('openAiBody', () => {
  it('로컬은 짧은 토큰 한도와 생각 끄기 옵션', () => {
    const b = openAiBody(loadConfig({}), msgs);
    expect(b).toMatchObject({ model: 'qwen3:8b', max_tokens: 400, temperature: 0.8, reasoning_effort: 'none' });
    expect(b.response_format).toMatchObject({ type: 'json_schema' });
  });

  it('OpenAI 는 max_completion_tokens 를 쓰고 temperature 를 보내지 않는다', () => {
    const b = openAiBody(loadConfig({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'k' }), msgs);
    expect(b.max_completion_tokens).toBe(2000);
    expect(b).not.toHaveProperty('max_tokens');
    expect(b).not.toHaveProperty('temperature');
  });

  it('Gemini 는 OpenAI 호환 본문 그대로', () => {
    const b = openAiBody(loadConfig({ LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'k' }), msgs);
    expect(b).toMatchObject({ model: 'gemini-2.5-flash', max_tokens: 2000, reasoning_effort: 'low' });
  });
});

describe('anthropicParams', () => {
  const cfg = loadConfig({ LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' });

  it('system 은 최상위로, 나머지는 순서대로', () => {
    const p = anthropicParams(cfg, msgs);
    expect(p.system).toBe('너는 똑똑이');
    expect(p.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  });

  it('effort 와 JSON 스키마는 output_config 로, maxLength 는 뺀다', () => {
    const p = anthropicParams(cfg, msgs);
    expect(p.output_config?.effort).toBe('low');
    const schema = (p.output_config?.format as unknown as { schema: { properties: { text: object } } }).schema;
    expect(schema.properties.text).toEqual({ type: 'string' });
    expect(p).not.toHaveProperty('temperature');
  });

  it('지원 모델에만 거절 시 대체 모델(fallbacks)을 켠다', () => {
    expect(anthropicParams(cfg, msgs)).toMatchObject({ fallbacks: 'default', betas: ['server-side-fallback-2026-07-01'] });
    const haiku = anthropicParams({ ...cfg, model: 'claude-haiku-5-5' }, msgs);
    expect(haiku).not.toHaveProperty('fallbacks');
  });
});
