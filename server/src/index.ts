/**
 * Live Talk AI 대화 서버 (의존성 없음, Node 24 이상에서 .ts 를 바로 실행)
 *
 *   GET  /api/health   LLM 연결 상태
 *   POST /api/reply    채팅 하나 → 캐릭터 대답 { expr, text }
 *   GET  /api/chat/stream?script=  시청자 채팅 받기 (SSE, 같은 방송을 보는 시청자끼리)
 *   POST /api/chat     시청자 채팅 보내기 { script, user, text, nonce }
 *
 * 캐릭터 설정은 클라이언트가 보내지 않고, 서버가 스크립트 파일의 `ai` 항목에서 읽는다.
 */
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import { loadConfig } from './config.ts';
import { complete, health, LlmError, loadModel } from './llm.ts';
import { buildMessages, parseRequest, sanitizeReply, type AiPersona } from './reply.ts';
import { Warmer } from './warmup.ts';
import { clientIp, trustedHops } from './clientIp.ts';
import { ChatHub, isRoomName } from './chat.ts';
import { cleanRate, cleanTtsText, loadTtsConfig, synthesize, ttsHealth, ttsSpeed, voiceFor } from './tts.ts';

const cfg = loadConfig();
const ttsCfg = loadTtsConfig();
const PORT = Number(process.env.PORT) || 8787;
const SCRIPTS_DIR = resolve(process.env.SCRIPTS_DIR ?? join(import.meta.dirname, '../../public/scripts'));
const MAX_BODY = 16 * 1024;
const RATE_PER_MIN = Number(process.env.RATE_PER_MIN) || 30;
const TRUST_PROXY = trustedHops();

/* ---------------- 모델 미리 올리기 ---------------- */
const warmer = new Warmer({
  check: () => health(cfg),
  load: () => loadModel(cfg),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  log: (m) => console.log(m),
  now: () => Date.now(),
});

/* ---------------- 캐릭터 설정 로드 (스크립트 파일의 ai 항목) ---------------- */
interface ScriptAi {
  ai?: AiPersona & { who?: string };
  characters?: Record<string, { name?: string; tts?: { voice?: string; speed?: number } }>;
}
const personaCache = new Map<string, { at: number; data: ScriptAi }>();

async function loadScript(name: string): Promise<ScriptAi> {
  const hit = personaCache.get(name);
  if (hit && Date.now() - hit.at < 5000) return hit.data;
  const data = JSON.parse(await readFile(join(SCRIPTS_DIR, `${name}.json`), 'utf8')) as ScriptAi;
  personaCache.set(name, { at: Date.now(), data });
  return data;
}

/* ---------------- 간단한 요청 제한 (IP 당 분당 N회) ---------------- */
const hits = new Map<string, number[]>();
const ipOf = (req: IncomingMessage) => clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for'], TRUST_PROXY);
function rateLimited(key: string, perMin = RATE_PER_MIN) {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > perMin;
}

/* ---------------- TTS (대사 → 음성) ---------------- */
async function handleTts(req: IncomingMessage, res: ServerResponse) {
  if (!ttsCfg.baseUrl) return send(res, 503, { error: 'TTS 꺼짐' });
  const ip = ipOf(req);
  if (rateLimited(`tts:${ip}`, 120)) return send(res, 429, { error: '요청이 너무 많습니다.' });
  let body: Record<string, unknown>;
  try {
    body = (await readJson(req)) as Record<string, unknown>;
  } catch (e) {
    return send(res, e instanceof LlmError ? e.status : 400, { error: (e as Error).message });
  }
  const text = cleanTtsText(body?.text);
  if (!text) return void res.writeHead(204).end(); // 읽을 글자 없음
  const script = String(body.script ?? 'demo');
  if (!/^[\w-]{1,40}$/.test(script)) return send(res, 400, { error: 'script 이름이 올바르지 않습니다' });
  let chars: ScriptAi['characters'];
  try {
    chars = (await loadScript(script)).characters;
  } catch {
    return send(res, 404, { error: `스크립트를 찾을 수 없습니다: ${script}` });
  }
  const { voice, speed: charSpeed } = voiceFor(chars, String(body.who ?? ''), ttsCfg);
  // 시청자가 고른 음성 속도 배율을 캐릭터 속도에 곱한다
  const speed = ttsSpeed(charSpeed, cleanRate(body.rate ?? 1));

  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abort.abort();
  });
  try {
    const r = await synthesize(ttsCfg, text, voice, speed, abort.signal);
    if (!r.ok) return send(res, 502, { error: `TTS 오류 ${r.status}` });
    const audio = Buffer.from(await r.arrayBuffer());
    res.writeHead(200, {
      'content-type': 'audio/wav',
      'content-length': audio.length,
      'cache-control': 'no-store',
      'x-tts-ms': r.headers.get('x-tts-ms') ?? '',
      'x-tts-cache': r.headers.get('x-tts-cache') ?? '',
    });
    res.end(audio);
  } catch (e) {
    if (!abort.signal.aborted && !res.writableEnded) send(res, 503, { error: `TTS 서버에 연결할 수 없습니다: ${(e as Error).message}` });
  }
}

/* ---------------- 시청자 채팅 중계 ---------------- */
const CHAT_PER_MIN = Number(process.env.CHAT_PER_MIN) || 20;
const chatHub = new ChatHub(Date.now, Number(process.env.CHAT_MAX_CONN) || 1000);

/** 채팅 방은 실제로 있는 방송(스크립트 파일)에만 만든다 */
async function chatRoomOk(room: unknown): Promise<boolean> {
  if (!isRoomName(room)) return false;
  try {
    await loadScript(room);
    return true;
  } catch {
    return false;
  }
}

async function handleChatStream(res: ServerResponse, room: string | null) {
  if (!(await chatRoomOk(room))) return send(res, 404, { error: '방송을 찾을 수 없습니다' });
  const write = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const off = chatHub.subscribe(room as string, (m) => write('msg', m));
  if (!off) return send(res, 503, { error: '접속자가 너무 많습니다' });
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    connection: 'keep-alive',
    'x-accel-buffering': 'no', // nginx 가 모아 두지 않고 바로 보내도록
  });
  res.write('retry: 3000\n\n');
  write('snapshot', chatHub.history(room as string));
  // 프록시의 읽기 시간 제한(60초)에 끊기지 않도록 주기적으로 빈 줄을 보낸다
  const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
  // 응답 스트림이 닫히면(시청자가 나감) 정리
  res.on('close', () => {
    clearInterval(ping);
    off();
  });
}

async function handleChatPost(req: IncomingMessage, res: ServerResponse) {
  if (rateLimited(`chat:${ipOf(req)}`, CHAT_PER_MIN)) return send(res, 429, { error: '채팅을 너무 빨리 보내고 있습니다.' });
  let body: Record<string, unknown>;
  try {
    body = ((await readJson(req)) ?? {}) as Record<string, unknown>;
  } catch (e) {
    return send(res, e instanceof LlmError ? e.status : 400, { error: (e as Error).message });
  }
  if (!(await chatRoomOk(body.script))) return send(res, 404, { error: '방송을 찾을 수 없습니다' });
  const m = chatHub.post(body.script as string, body);
  if (!m) return send(res, 400, { error: '닉네임 또는 채팅 내용이 올바르지 않습니다' });
  send(res, 200, { id: m.id });
}

/* ---------------- HTTP ---------------- */
function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new LlmError('요청이 너무 큽니다', 413);
    chunks.push(c as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new LlmError('JSON 형식이 아닙니다', 400);
  }
}

async function handleReply(req: IncomingMessage, res: ServerResponse) {
  // 모델을 올리는 중에는 오래 기다리게 하지 않고 바로 알린다 (브라우저는 준비된 대사로 대신함)
  if (!warmer.ready) return send(res, 503, { error: warmer.message, warming: true });

  const ip = ipOf(req);
  if (rateLimited(ip)) return send(res, 429, { error: '요청이 너무 많습니다. 잠시 후 다시 시도하세요.' });

  let parsed;
  try {
    parsed = parseRequest(await readJson(req));
  } catch (e) {
    return send(res, e instanceof LlmError ? e.status : 400, { error: (e as Error).message });
  }

  let script: ScriptAi;
  try {
    script = await loadScript(parsed.script);
  } catch {
    return send(res, 404, { error: `스크립트를 찾을 수 없습니다: ${parsed.script}` });
  }
  if (!script.ai?.persona) return send(res, 400, { error: '스크립트에 ai.persona 설정이 없습니다' });

  const who = parsed.who || script.ai.who || Object.keys(script.characters ?? {})[0] || '';
  const hostName = script.characters?.[who]?.name ?? '진행자';

  // 클라이언트가 연결을 끊으면 LLM 호출도 취소
  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abort.abort();
  });

  const t0 = Date.now();
  try {
    const raw = await complete(cfg, buildMessages(script.ai, parsed, hostName), abort.signal);
    const reply = sanitizeReply(raw);
    send(res, 200, { ...reply, ms: Date.now() - t0, model: cfg.model });
  } catch (e) {
    const status = e instanceof LlmError ? e.status : 502;
    console.error(`[reply] ${status} ${(e as Error).message}`);
    if (!res.writableEnded && !abort.signal.aborted) send(res, status, { error: (e as Error).message });
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      const h = await health(cfg);
      const ok = h.reachable && h.modelReady && warmer.ready;
      return send(res, ok ? 200 : 503, {
        ok,
        provider: cfg.provider,
        model: cfg.model,
        warm: warmer.state,
        ...h,
        ...(!ok && !h.error ? { error: warmer.message } : {}),
      });
    }
    if (req.method === 'POST' && url.pathname === '/api/reply') return await handleReply(req, res);
    if (req.method === 'GET' && url.pathname === '/api/chat/stream') return await handleChatStream(res, url.searchParams.get('script'));
    if (req.method === 'POST' && url.pathname === '/api/chat') return await handleChatPost(req, res);
    if (req.method === 'POST' && url.pathname === '/api/tts') return await handleTts(req, res);
    if (req.method === 'GET' && url.pathname === '/api/tts/health') {
      const h = await ttsHealth(ttsCfg);
      return send(res, h.ok ? 200 : 503, { ...h, model: ttsCfg.model });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'internal error' });
  }
});

server.listen(PORT, () => {
  console.log(`[live-talk api] http://localhost:${PORT}  provider=${cfg.provider} model=${cfg.model} base=${cfg.baseUrl}`);
  console.log(`[live-talk api] tts=${ttsCfg.baseUrl || '(꺼짐)'} model=${ttsCfg.model}`);
  void warmer.run();
});

const shutdown = () => {
  warmer.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
