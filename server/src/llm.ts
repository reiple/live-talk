import type Anthropic from '@anthropic-ai/sdk';
import { isLocal, type LlmConfig } from './config.ts';
import { REPLY_SCHEMA } from './reply.ts';

export class LlmError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export interface Health {
  reachable: boolean;
  modelReady: boolean;
  error?: string;
}

/* ============================================================
 * OpenAI 호환 API: ollama, vllm, openai-compatible, openai, gemini
 * ============================================================ */

const headers = (cfg: LlmConfig) => ({
  'content-type': 'application/json',
  ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}),
});

/**
 * /chat/completions 요청 본문. JSON 스키마로 출력 형식을 강제한다.
 *  - 로컬 모델은 생각 모드를 끄므로 400 토큰이면 충분
 *  - 클라우드 모델은 생각(추론) 토큰도 출력 한도에 들어가므로 넉넉히
 *  - OpenAI 추론 모델(gpt-5 계열)은 max_tokens 대신 max_completion_tokens 를 쓰고 temperature 를 바꿀 수 없다
 */
export function openAiBody(cfg: LlmConfig, messages: ChatMessage[]): Record<string, unknown> {
  const limit = isLocal(cfg.provider) ? 400 : 2000;
  return {
    model: cfg.model,
    messages,
    ...(cfg.provider === 'openai' ? { max_completion_tokens: limit } : { temperature: 0.8, max_tokens: limit }),
    response_format: { type: 'json_schema', json_schema: { name: 'reply', schema: REPLY_SCHEMA, strict: true } },
    ...cfg.extraBody,
  };
}

async function completeOpenAi(cfg: LlmConfig, messages: ChatMessage[], signal?: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(cfg.timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: headers(cfg),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify(openAiBody(cfg, messages)),
    });
  } catch (e) {
    if (timeout.aborted) throw new LlmError(`LLM 응답 시간 초과 (${cfg.timeoutMs}ms)`, 504);
    throw new LlmError(`LLM 서버에 연결할 수 없습니다: ${(e as Error).message}`, 503);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new LlmError(`LLM 오류 ${res.status}: ${body.slice(0, 300)}`, 502);
  }
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new LlmError('LLM 응답이 비어 있습니다', 502);
  return content;
}

/** /models 로 서버 연결과 모델 준비 여부 확인 (Gemini 는 id 앞에 models/ 가 붙는다) */
async function healthOpenAi(cfg: LlmConfig): Promise<Health> {
  try {
    const res = await fetch(`${cfg.baseUrl}/models`, { headers: headers(cfg), signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { reachable: true, modelReady: false, error: `HTTP ${res.status}` };
    const json = (await res.json()) as { data?: { id: string }[] };
    const ids = new Set((json.data ?? []).map((m) => m.id.replace(/^models\//, '')));
    return { reachable: true, modelReady: ids.has(cfg.model.replace(/^models\//, '')) };
  } catch (e) {
    return { reachable: false, modelReady: false, error: (e as Error).message };
  }
}

/* ============================================================
 * Claude: 공식 SDK 로 Messages API 호출
 * (SDK 는 anthropic 을 쓸 때만 불러온다. 로컬 LLM 만 쓰면 설치하지 않아도 된다)
 * ============================================================ */

type Sdk = typeof import('@anthropic-ai/sdk');
let sdkPromise: Promise<Sdk> | undefined;
let client: { key: string; c: Anthropic } | undefined;

async function anthropicClient(cfg: LlmConfig): Promise<{ sdk: Sdk; c: Anthropic }> {
  sdkPromise ??= import('@anthropic-ai/sdk').catch((e: Error) => {
    sdkPromise = undefined;
    throw new LlmError(`@anthropic-ai/sdk 를 불러올 수 없습니다 (npm install 필요): ${e.message}`, 503);
  });
  const sdk = await sdkPromise;
  const key = `${cfg.apiKey}|${cfg.baseUrl}`;
  if (client?.key !== key) {
    // 방송 중 대답은 늦으면 의미가 없으므로 재시도는 한 번만
    client = { key, c: new sdk.default({ apiKey: cfg.apiKey, baseURL: cfg.baseUrl, timeout: cfg.timeoutMs, maxRetries: 1 }) };
  }
  return { sdk, c: client.c };
}

/** 거절 시 서버 쪽에서 다른 모델로 이어 주는 기능(fallbacks)을 지원하는 모델 */
const FALLBACK_MODELS = ['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5'];

/** Claude 구조화 출력은 문자열 길이 제한(maxLength)을 받지 않으므로 뺀다 (길이는 sanitizeReply 가 자른다) */
const CLAUDE_SCHEMA = {
  ...REPLY_SCHEMA,
  properties: { expr: REPLY_SCHEMA.properties.expr, text: { type: 'string' } },
};

/** Messages API 요청. system 메시지는 최상위 system 으로 옮긴다. extraBody.effort 는 output_config 로 간다. */
export function anthropicParams(cfg: LlmConfig, messages: ChatMessage[]): Anthropic.Beta.MessageCreateParamsNonStreaming {
  const { effort, ...rest } = cfg.extraBody as { effort?: Anthropic.Beta.BetaOutputConfig['effort'] };
  const fallback = FALLBACK_MODELS.includes(cfg.model);
  return {
    model: cfg.model,
    max_tokens: 2000,
    system: messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n') || undefined,
    messages: messages
      .filter((m): m is ChatMessage & { role: 'user' | 'assistant' } => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content })),
    output_config: { ...(effort ? { effort } : {}), format: { type: 'json_schema', schema: CLAUDE_SCHEMA } },
    ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    ...rest,
  };
}

async function completeAnthropic(cfg: LlmConfig, messages: ChatMessage[], signal?: AbortSignal): Promise<string> {
  const { sdk, c } = await anthropicClient(cfg);
  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await c.beta.messages.create(anthropicParams(cfg, messages), { signal });
  } catch (e) {
    if (e instanceof sdk.APIUserAbortError) throw e;
    if (e instanceof sdk.APIConnectionTimeoutError) throw new LlmError(`LLM 응답 시간 초과 (${cfg.timeoutMs}ms)`, 504);
    if (e instanceof sdk.APIConnectionError) throw new LlmError(`Claude API 에 연결할 수 없습니다: ${e.message}`, 503);
    if (e instanceof sdk.AuthenticationError) throw new LlmError('Claude API 키가 올바르지 않습니다', 502);
    if (e instanceof sdk.RateLimitError) throw new LlmError('Claude API 요청 한도 초과', 429);
    if (e instanceof sdk.APIError) throw new LlmError(`LLM 오류 ${e.status}: ${e.message.slice(0, 300)}`, 502);
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new LlmError('모델이 대답을 거절했습니다', 502);
  const text = res.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
  if (!text) throw new LlmError('LLM 응답이 비어 있습니다', 502);
  return text;
}

async function healthAnthropic(cfg: LlmConfig): Promise<Health> {
  let sdk: Sdk, c: Anthropic;
  try {
    ({ sdk, c } = await anthropicClient(cfg));
  } catch (e) {
    return { reachable: false, modelReady: false, error: (e as Error).message };
  }
  try {
    await c.models.retrieve(cfg.model, {}, { timeout: 5000, maxRetries: 0 });
    return { reachable: true, modelReady: true };
  } catch (e) {
    if (e instanceof sdk.AuthenticationError) return { reachable: true, modelReady: false, error: 'API 키 오류' };
    if (e instanceof sdk.NotFoundError) return { reachable: true, modelReady: false, error: `모델 없음: ${cfg.model}` };
    if (e instanceof sdk.APIError && e.status) return { reachable: true, modelReady: false, error: `HTTP ${e.status}` };
    return { reachable: false, modelReady: false, error: (e as Error).message };
  }
}

/* ============================================================
 * 공급자에 맞게 나눠 부르는 공개 함수
 * ============================================================ */

export function complete(cfg: LlmConfig, messages: ChatMessage[], signal?: AbortSignal): Promise<string> {
  return cfg.provider === 'anthropic' ? completeAnthropic(cfg, messages, signal) : completeOpenAi(cfg, messages, signal);
}

export function health(cfg: LlmConfig): Promise<Health> {
  return cfg.provider === 'anthropic' ? healthAnthropic(cfg) : healthOpenAi(cfg);
}

/**
 * 모델을 GPU 에 올리기 위한 아주 작은 요청 (첫 로딩은 오래 걸리므로 시간 제한을 넉넉히).
 * 클라우드 API 는 미리 올릴 것이 없으므로 바로 끝난다.
 */
export async function loadModel(cfg: LlmConfig, timeoutMs = 300_000): Promise<void> {
  if (!isLocal(cfg.provider)) return;
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: headers(cfg),
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ model: cfg.model, messages: [{ role: 'user', content: '안녕' }], max_tokens: 1, ...cfg.extraBody }),
    });
  } catch (e) {
    throw new LlmError(`모델 불러오기 실패: ${(e as Error).message}`, 503);
  }
  if (!res.ok) throw new LlmError(`모델 불러오기 실패: HTTP ${res.status}`, 502);
  await res.body?.cancel();
}
