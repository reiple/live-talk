/**
 * LLM 공급자 설정.
 *
 * LLM_PROVIDER 하나만 바꾸면 주소/모델/키/공급자별 옵션이 함께 바뀌고,
 * 각 값은 환경 변수로 개별 지정할 수도 있다.
 *
 *   로컬:   ollama | vllm | openai-compatible (LM Studio, llama.cpp 서버 등 OpenAI 호환 서버)
 *   클라우드: openai (ChatGPT) | gemini (Google AI) | anthropic (Claude)
 *
 * anthropic 은 공식 SDK(@anthropic-ai/sdk)로 Messages API 를 쓰고,
 * 나머지는 모두 OpenAI 호환 API(/chat/completions)를 쓴다 (Gemini 도 OpenAI 호환 주소 제공).
 */

export const PROVIDERS = ['ollama', 'vllm', 'openai-compatible', 'openai', 'gemini', 'anthropic'] as const;
export type Provider = (typeof PROVIDERS)[number];

/** 모델을 GPU 에 올려야 하는 로컬 공급자인지 (클라우드는 미리 올리기 생략) */
export const isLocal = (p: Provider) => p === 'ollama' || p === 'vllm' || p === 'openai-compatible';

export interface LlmConfig {
  provider: Provider;
  baseUrl: string;
  model: string;
  apiKey: string;
  timeoutMs: number;
  /** 요청 본문에 그대로 합쳐 넣는 공급자별 옵션 (예: 생각 모드 끄기) */
  extraBody: Record<string, unknown>;
}

type Defaults = Omit<LlmConfig, 'provider' | 'apiKey' | 'timeoutMs'> & {
  /** 공급자별 키 환경 변수 (LLM_API_KEY 가 없을 때 읽음) */
  keyEnv?: string;
  /** 공급자별 주소/모델 환경 변수 (예: OLLAMA_BASE_URL, OLLAMA_MODEL) */
  prefix?: string;
};

const DEFAULTS: Record<Provider, Defaults> = {
  ollama: {
    prefix: 'OLLAMA',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen3:8b',
    // Qwen3 등 생각 모드가 있는 모델: 끄면 응답이 약 10배 빨라진다 (방송용 짧은 대답에 충분)
    extraBody: { reasoning_effort: 'none' },
  },
  vllm: {
    prefix: 'VLLM',
    baseUrl: 'http://localhost:8000/v1',
    model: 'Qwen/Qwen3-4B-AWQ',
    extraBody: { chat_template_kwargs: { enable_thinking: false } },
  },
  // LM Studio 기본 주소. llama.cpp 서버는 http://localhost:8080/v1
  'openai-compatible': { baseUrl: 'http://localhost:1234/v1', model: 'local-model', extraBody: {} },
  // 추론 모델(gpt-5 계열)은 생각을 적게 해야 방송 대답이 빠르다. 추론 모델이 아니면 LLM_EXTRA_BODY={} 로
  openai: {
    keyEnv: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-5-mini',
    extraBody: { reasoning_effort: 'low' },
  },
  gemini: {
    keyEnv: 'GEMINI_API_KEY',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    extraBody: { reasoning_effort: 'low' },
  },
  anthropic: {
    keyEnv: 'ANTHROPIC_API_KEY',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-opus-5-5',
    // Messages API 의 output_config 에 합쳐진다. 짧은 방송 대답이므로 생각을 적게
    extraBody: { effort: 'low' },
  },
};

export function loadConfig(env: Record<string, string | undefined> = process.env): LlmConfig {
  const raw = (env.LLM_PROVIDER || 'ollama').trim().toLowerCase();
  if (!(PROVIDERS as readonly string[]).includes(raw))
    throw new Error(`LLM_PROVIDER 는 ${PROVIDERS.join(' | ')} 중 하나여야 합니다 (받은 값: ${raw})`);
  const provider = raw as Provider;
  const d = DEFAULTS[provider];
  let extraBody = d.extraBody;
  if (env.LLM_EXTRA_BODY) {
    try {
      extraBody = JSON.parse(env.LLM_EXTRA_BODY);
    } catch {
      throw new Error('LLM_EXTRA_BODY 는 JSON 이어야 합니다');
    }
  }
  const scoped = (name: string) => (d.prefix ? env[`${d.prefix}_${name}`] : undefined);
  const apiKey = env.LLM_API_KEY || (d.keyEnv ? env[d.keyEnv] : '') || '';
  if (!isLocal(provider) && !apiKey)
    throw new Error(`LLM_PROVIDER=${provider} 는 API 키가 필요합니다 (${d.keyEnv} 또는 LLM_API_KEY)`);
  return {
    provider,
    baseUrl: (env.LLM_BASE_URL || scoped('BASE_URL') || d.baseUrl).replace(/\/+$/, ''),
    model: env.LLM_MODEL || scoped('MODEL') || d.model,
    apiKey,
    timeoutMs: Number(env.LLM_TIMEOUT_MS) || 20000,
    extraBody,
  };
}

/** 로그/상태 표시용: 키는 가린다 */
export const describe = (c: LlmConfig) => `provider=${c.provider} model=${c.model} base=${c.baseUrl} key=${c.apiKey ? 'set' : '-'}`;
