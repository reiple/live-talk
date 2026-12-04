import { describe, expect, it } from 'vitest';
import { isLocal, loadConfig } from '../src/config.ts';

describe('loadConfig', () => {
  it('기본은 ollama', () => {
    const c = loadConfig({});
    expect(c.provider).toBe('ollama');
    expect(c.baseUrl).toBe('http://localhost:11434/v1');
    expect(c.extraBody).toEqual({ reasoning_effort: 'none' });
  });

  it('공급자별 주소/모델 환경 변수를 읽는다', () => {
    const c = loadConfig({ LLM_PROVIDER: 'vllm', VLLM_BASE_URL: 'http://vllm:8000/v1/', VLLM_MODEL: 'm' });
    expect(c).toMatchObject({ provider: 'vllm', baseUrl: 'http://vllm:8000/v1', model: 'm' });
  });

  it('클라우드 공급자는 공급자별 키 환경 변수를 읽는다', () => {
    expect(loadConfig({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-1' })).toMatchObject({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-1',
    });
    expect(loadConfig({ LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'g' })).toMatchObject({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      apiKey: 'g',
    });
    expect(loadConfig({ LLM_PROVIDER: 'Anthropic', ANTHROPIC_API_KEY: 'a' })).toMatchObject({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      extraBody: { effort: 'low' },
    });
  });

  it('LLM_* 값이 공급자 기본값보다 우선한다', () => {
    const c = loadConfig({
      LLM_PROVIDER: 'gemini',
      GEMINI_API_KEY: 'g',
      LLM_API_KEY: 'override',
      LLM_MODEL: 'gemini-x',
      LLM_EXTRA_BODY: '{}',
    });
    expect(c).toMatchObject({ apiKey: 'override', model: 'gemini-x', extraBody: {} });
  });

  it('클라우드 공급자에 키가 없으면 알려 준다', () => {
    expect(() => loadConfig({ LLM_PROVIDER: 'openai' })).toThrow(/OPENAI_API_KEY/);
  });

  it('openai-compatible 은 키 없이 로컬 주소로', () => {
    const c = loadConfig({ LLM_PROVIDER: 'openai-compatible', LLM_BASE_URL: 'http://localhost:8080/v1' });
    expect(c.baseUrl).toBe('http://localhost:8080/v1');
    expect(isLocal(c.provider)).toBe(true);
  });

  it('모르는 공급자는 거부', () => {
    expect(() => loadConfig({ LLM_PROVIDER: 'foo' })).toThrow(/LLM_PROVIDER/);
  });
});
