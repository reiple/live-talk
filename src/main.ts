import './styles/base.css';
import './styles/layout.css';
import './styles/stage.css';
import './styles/chat.css';
import './styles/home.css';

import { SoundManager } from './audio/SoundManager';
import { BotChat } from './chat/BotChat';
import { LiveChat } from './chat/LiveChat';
import { isBridgeMessage, openBridge, type BridgeMessage } from './chat/ChatBridge';
import { CHAT_DEFAULTS, ChatPanel, type ChatSettings } from './chat/ChatPanel';
import { DialogueBox, type DialogueSettings } from './dialogue/DialogueBox';
import { ScriptRunner } from './script/ScriptRunner';
import type { ScriptFile, Trigger } from './script/types';
import { CharacterLayer, EXPRESSION_NAMES } from './stage/characters';
import { HOST_PROFILES, hostAppearance, hostProfileId } from './stage/hostProfiles';
import { Stage } from './stage/Stage';
import { AiClient } from './ai/AiClient';
import { VoicePlayer } from './audio/Voice';
import { parseMetaInput } from './meta';
import { FreeTalk } from './ai/FreeTalk';
import { loadBroadcastConfig, loadBroadcasts, pickLive, renderBroadcastNav, renderHome, type Broadcast } from './home';
import { ME, parseVoteText, percent, VotePanel } from './vote/VotePanel';
import { $, Gate, fmtNum, fmtTime, h, nameColor, rand, randInt, reducedMotion, store } from './util';

const params = new URLSearchParams(location.search);
/** 주소로 지정한 방송 (?script=). 선택 기능이 꺼져 있어도 운영·테스트용으로 쓸 수 있다 */
const PARAM_SCRIPT = (params.get('script') ?? '').replace(/[^\w-]/g, '') || null;
/** 지금 틀고 있는 방송 id (boot 에서 정해진다) */
let SCRIPT_NAME = PARAM_SCRIPT ?? 'demo';

/* ---------------- 설정 ---------------- */
interface Settings extends DialogueSettings {
  volume: number;
  muted: boolean;
  subtitles: boolean;
  subSize: number;
  subAlpha: number;
  /** 캐릭터 음성 (TTS) */
  voice: boolean;
  /** 음성 속도 배율 (0.5~2) */
  voiceRate: number;
}
const DEFAULTS: Settings = {
  charMs: 40,
  auto: true,
  autoDelay: 1400,
  volume: 0.6,
  muted: false,
  subtitles: true,
  subSize: 1,
  subAlpha: 0.92,
  voice: true,
  voiceRate: 1.5,
};
const settings: Settings = store.get('lt.settings', DEFAULTS);
const saveSettings = () => store.set('lt.settings', settings);

/** 운영 설정. 가상 시청자 채팅(봇)은 기본으로 꺼져 있다 */
interface AdminSettings {
  bots: boolean;
  mouseFollow: boolean;
}
const ADMIN_KEY = 'lt.admin';
const adminSettings: AdminSettings = store.get(ADMIN_KEY, { bots: false, mouseFollow: false });

/* ---------------- 부트스트랩 ---------------- */
async function boot() {
  if (params.get('view') === 'chat') return bootChatPopout();
  const cfg = await loadBroadcastConfig();
  // 방송 선택 기능(selectable)이 켜져 있으면 목록을 읽고, ?script= 이 없을 때 선택 화면(홈)을 보여 준다
  const broadcasts = cfg.selectable ? loadBroadcasts(cfg.broadcasts) : null;
  document.body.classList.toggle('can-select', cfg.selectable);
  if (broadcasts && !PARAM_SCRIPT) return bootHome(broadcasts);
  // 꺼져 있으면(기본) 라이브만: 목록 중 하나를 무작위로 튼다
  if (!PARAM_SCRIPT) SCRIPT_NAME = pickLive(cfg.broadcasts);

  const SCRIPT_URL = `${import.meta.env.BASE_URL}scripts/${SCRIPT_NAME}.json`;
  const file: ScriptFile = await fetch(SCRIPT_URL).then((r) => {
    if (!r.ok) throw new Error(`스크립트를 불러오지 못했습니다: ${SCRIPT_URL}`);
    return r.json();
  });
  const hostId = Object.keys(file.characters)[0];
  const host = file.characters[hostId];
  setupHostPicker(file, hostId, SCRIPT_NAME);

  const gate = new Gate();
  const sound = new SoundManager();
  sound.setVolume(settings.volume);
  sound.setMuted(settings.muted);

  const stage = new Stage($('#stage-wrap'));
  stage.setBackground('studio', 'cut');
  const chars = new CharacterLayer($('#char-layer'), file.characters);
  const dialogue = new DialogueBox($('#dialogue'), $('#dlg-live'), sound, gate, () => settings);
  const chat = new ChatPanel($('#chat'));

  const stats = { viewers: randInt(1180, 1460), startedAt: 0 };

  /* ---- 이벤트 트리거 (채팅 키워드 / 후원) ---- */
  const cooldowns = new Map<Trigger, number>();
  const fire = (match: (t: Trigger) => boolean, vars: Record<string, string>) => {
    // 자유 대화 중에는 스크립트 반응 대신 AI 가 직접 대답한다
    if (freetalk.active) return;
    const now = Date.now();
    for (const t of file.triggers ?? []) {
      if (!match(t) || (cooldowns.get(t) ?? 0) > now) continue;
      if (runner.callLabel(t.call, vars)) cooldowns.set(t, now + (t.cooldownMs ?? 8000));
      return;
    }
  };

  /** 후원. 스크립트가 직접 넣은 후원은 이미 감사 대사가 있으므로 트리거하지 않는다. */
  const donate = (user: string, amount: number, text: string, react = true) => {
    chat.add({ user, text, donation: amount });
    stage.alert('donation', user, { amount, text });
    sound.sfx('chime');
    stats.viewers += randInt(3, 12);
    if (react) fire((t) => t.event === 'donation', { user, amount: fmtNum(amount) });
    if (react) freetalk.offer({ user, text, donation: amount });
  };
  const bots = new BotChat(
    (m) => {
      chat.add(m);
      freetalk.offer({ user: m.user, text: m.text });
    },
    donate,
  );

  /* ---- AI 자유 대화 (SCR-06) ---- */
  const aiCfg = file.ai;
  const aiHostId = aiCfg?.who && file.characters[aiCfg.who] ? aiCfg.who : hostId;
  const ai = new AiClient(SCRIPT_NAME);
  const quoteEl = $('#chat-quote');
  const freetalk: FreeTalk = new FreeTalk({
    ai,
    gate,
    hostId: aiHostId,
    hostName: file.characters[aiHostId]?.name ?? '',
    fallback: aiCfg?.fallback ?? [],
    idle: aiCfg?.idle ?? [],
    say: (text, expr) => runner.speak({ cmd: 'say', who: aiHostId, expr, text }),
    setExpr: (expr) => {
      if (!chars.has(aiHostId)) chars.show(aiHostId, 'center');
      chars.setExpr(aiHostId, expr);
    },
    thinking: () => dialogue.showThinking(file.characters[aiHostId]?.name, file.characters[aiHostId]?.nameColor),
    quote: (c) => {
      quoteEl.classList.toggle('on', !!c);
      if (c) {
        $('.quote-user', quoteEl).textContent = c.user;
        $('.quote-text', quoteEl).textContent = c.text;
      }
    },
    context: () => dialogue.history.slice(-3).map((e) => e.text),
    status: (msg) => chat.add({ user: '', system: true, text: msg }),
  });

  /* ---- 시청자 투표 (DLG-14) ---- */
  const vote: VotePanel = new VotePanel($('#stage'), gate, {
    onStart: (q, opts) => {
      sound.sfx('pop');
      chat.add({
        user: '',
        system: true,
        text: `[투표] ${q} — 채팅에 번호를 입력하세요 (${opts.map((o, i) => `${i + 1}. ${o.text}`).join(' / ')})`,
      });
      bots.startVoting(vote.weights, (u, i) => vote.cast(u, i), () => vote.active);
    },
    onEnd: (_q, opts, r) => {
      bots.stopVoting();
      sound.sfx('chime');
      const pct = percent(r.counts[r.index], r.total);
      chat.add({ user: '', system: true, text: `[투표 결과] ${opts[r.index].text} (${r.counts[r.index]}표, ${pct}%)` });
    },
  });

  /* ---- 캐릭터 음성 (SCR-07) ---- */
  const voice = new VoicePlayer(sound, SCRIPT_NAME);
  voice.enabled = settings.voice;
  voice.rate = settings.voiceRate;
  // TTS 서버가 늦게 뜨거나 재시작해도 이어서 쓰도록 주기적으로 확인
  const checkVoice = () => void voice.check();
  checkVoice();
  setInterval(() => {
    if (!voice.available) checkVoice();
  }, 15000);
  // 일시정지하면 음성도 그 자리에서 멈춘다
  gate.onChange((paused) => sound.setSuspended(paused));

  const runner = new ScriptRunner(file, {
    stage,
    chars,
    dialogue,
    sound,
    gate,
    vote,
    freetalk,
    voice,
    chat: (user, text, donation) => (donation ? donate(user, donation, text, false) : chat.add({ user, text })),
    react: (lines) => bots.burst(lines),
    notice: (text) => chat.setNotice(text),
    onEnd: () => {
      bots.stop();
      dialogue.clear();
      stage.showScreen('방송이 종료되었습니다');
      chat.add({ user: '', text: '방송이 종료되었습니다.', system: true });
      document.body.classList.add('ended');
    },
  });

  setupChatBridge(chat);
  chat.setNotice(file.meta.notice);

  /* ---- 실제 시청자 채팅: 같은 방송을 보는 다른 시청자에게도 보인다 ---- */
  // 방송 진행(대사·AI 대답·투표)은 브라우저마다 따로라서, 다른 시청자의 채팅은 보여 주기만 한다
  const live = new LiveChat(SCRIPT_NAME, (m) =>
    chat.add({ user: m.user, text: m.text, ts: m.ts, badges: m.user === live.nick ? ['me'] : [] }),
  );
  live.connect();

  chat.onSend((text) => {
    chat.add({ user: '시청자(나)', text, badges: ['me'] });
    // 투표 중 번호 채팅은 투표로 처리
    const v = vote.active ? parseVoteText(text, vote.optionCount) : null;
    if (v != null) {
      vote.cast(ME, v);
      return;
    }
    live.send(text);
    fire((t) => !!t.keyword && text.includes(t.keyword), { user: '시청자(나)' });
    freetalk.offer({ user: '시청자(나)', text, me: true });
  });

  /* ---- 방송 정보 ---- */
  renderInfo(file, host?.palette?.hair ?? '#45d6b5');
  renderSidebar();
  if (broadcasts) void broadcasts.then((list) => renderBroadcastNav(list, SCRIPT_NAME));

  const elapsedEls = [$('#ctl-elapsed'), $('#ch-elapsed')];
  const viewerEls = [$('#hud-viewers'), $('#ch-viewers')];
  const updateStats = () => {
    if (stats.startedAt && runner.state === 'running') stats.viewers = Math.max(50, stats.viewers + randInt(-6, 8));
    const el = stats.startedAt ? fmtTime((Date.now() - stats.startedAt) / 1000) : '00:00:00';
    elapsedEls[0].textContent = el;
    elapsedEls[1].textContent = stats.startedAt ? `${el} 방송 중` : '방송 준비 중';
    viewerEls[0].textContent = fmtNum(stats.viewers);
    viewerEls[1].textContent = `${fmtNum(stats.viewers)}명 시청 중`;
  };
  updateStats();
  setInterval(updateStats, 1000);

  /* ---- 시작 ---- */
  const startBroadcast = () => {
    sound.unlock();
    document.body.classList.remove('ended');
    document.body.classList.add('started');
    stats.startedAt ||= Date.now();
    chat.add({ user: '', text: `${file.meta.channel} 님의 방송에 오신 것을 환영합니다!`, system: true });
    if (adminSettings.bots) bots.start();
    runner.start();
  };

  stage.showScreen('방송 준비 중…');
  const overlay = $<HTMLButtonElement>('#start-overlay');
  overlay.addEventListener('click', () => {
    $('#start-screen').remove();
    startBroadcast();
  });

  setupPlayer({ gate, sound, dialogue, stage, chars, runner, vote, voice, startBroadcast });
  setupAdmin({ runner, gate, dialogue, chars, stage, chat, vote, ai, voice, freetalk, hostId, file, donate, startBroadcast, bots, stats });
}

/** 방송 시작 전 진행자 외형을 선택하고 방송별로 저장한다. */
function setupHostPicker(file: ScriptFile, hostId: string, scriptName: string) {
  const host = file.characters[hostId];
  const root = $('#host-options');
  if (!host) {
    $('#host-picker').hidden = true;
    return;
  }
  const key = `lt.host.${scriptName}`;
  const selected = hostProfileId(store.get(key, { id: 'original' }).id);
  for (const profile of HOST_PROFILES) {
    const label = h('label', 'host-option');
    const radio = h('input') as HTMLInputElement;
    radio.type = 'radio';
    radio.name = 'host-profile';
    radio.value = profile.id;
    radio.checked = selected === profile.id;
    if (profile.preview.endsWith('.webp')) {
      const img = h('img') as HTMLImageElement;
      img.src = profile.preview;
      img.alt = '';
      label.append(radio, img);
    } else label.append(radio, h('span', 'host-icon', profile.id === 'original' ? '🤖' : '◉'));
    label.append(h('span', '', profile.label));
    radio.addEventListener('change', () => {
      file.characters[hostId] = hostAppearance(host, profile.id);
      store.set(key, { id: profile.id });
    });
    root.append(label);
  }
  file.characters[hostId] = hostAppearance(host, selected);
}

/* ================================================================== */
/* 플레이어 컨트롤                                                      */
/* ================================================================== */
function setupPlayer(x: {
  gate: Gate;
  sound: SoundManager;
  dialogue: DialogueBox;
  stage: Stage;
  chars: CharacterLayer;
  runner: ScriptRunner;
  vote: VotePanel;
  voice: VoicePlayer;
  startBroadcast: () => void;
}) {
  const { gate, sound, dialogue, runner } = x;
  const player = $('#player');
  const wrap = $('#stage-wrap');
  const stageEl = $('#stage');

  // 자막 스타일
  const applySub = () => {
    stageEl.style.setProperty('--dlg-scale', String(settings.subSize));
    stageEl.style.setProperty('--dlg-alpha', String(settings.subAlpha));
    stageEl.classList.toggle('no-subs', !settings.subtitles);
    $('#btn-cc').setAttribute('aria-pressed', String(settings.subtitles));
  };
  applySub();

  // 재생/일시정지
  const playBtn = $('#btn-play');
  const syncPlay = (p: boolean) => {
    playBtn.querySelector('use')!.setAttribute('href', p ? '#i-play' : '#i-pause');
    playBtn.setAttribute('aria-label', p ? '재생' : '일시정지');
    $('#adm-play').textContent = p ? '재생' : '일시정지';
    player.classList.toggle('paused', p);
  };
  gate.onChange(syncPlay);
  playBtn.addEventListener('click', () => gate.toggle());
  $('#btn-next').addEventListener('click', () => dialogue.advance());

  // 볼륨
  const muteBtn = $('#btn-mute');
  const vol = $<HTMLInputElement>('#vol');
  vol.value = String(settings.volume);
  const syncVol = () => {
    muteBtn.querySelector('use')!.setAttribute('href', settings.muted || settings.volume === 0 ? '#i-mute' : '#i-vol');
    vol.style.setProperty('--p', `${(settings.muted ? 0 : settings.volume) * 100}%`);
  };
  syncVol();
  muteBtn.addEventListener('click', () => {
    settings.muted = !settings.muted;
    sound.setMuted(settings.muted);
    syncVol();
    saveSettings();
  });
  vol.addEventListener('input', () => {
    settings.volume = Number(vol.value);
    settings.muted = false;
    sound.setVolume(settings.volume);
    sound.setMuted(false);
    syncVol();
    saveSettings();
  });

  // 자막 토글
  $('#btn-cc').addEventListener('click', () => {
    settings.subtitles = !settings.subtitles;
    applySub();
    saveSettings();
  });

  // 설정 팝업
  const pop = $('#settings-pop');
  const setBtn = $('#btn-settings');
  const speed = $<HTMLSelectElement>('#set-speed');
  const auto = $<HTMLInputElement>('#set-auto');
  const voiceIn = $<HTMLInputElement>('#set-voice');
  voiceIn.checked = settings.voice;
  voiceIn.addEventListener('change', () => {
    settings.voice = voiceIn.checked;
    x.voice.enabled = settings.voice;
    saveSettings();
  });
  const rateIn = $<HTMLSelectElement>('#set-rate');
  rateIn.value = String(settings.voiceRate);
  rateIn.addEventListener('change', () => {
    settings.voiceRate = Number(rateIn.value);
    x.voice.rate = settings.voiceRate;
    saveSettings();
  });
  const delay = $<HTMLInputElement>('#set-delay');
  const delayOut = $('#set-delay-out');
  const size = $<HTMLSelectElement>('#set-size');
  const alpha = $<HTMLInputElement>('#set-alpha');
  speed.value = String(settings.charMs);
  auto.checked = settings.auto;
  delay.value = String(settings.autoDelay);
  size.value = String(settings.subSize);
  alpha.value = String(settings.subAlpha);
  const syncDelay = () => (delayOut.textContent = `${(settings.autoDelay / 1000).toFixed(1)}초`);
  syncDelay();
  speed.addEventListener('change', () => ((settings.charMs = Number(speed.value)), saveSettings()));
  auto.addEventListener('change', () => ((settings.auto = auto.checked), saveSettings()));
  delay.addEventListener('input', () => ((settings.autoDelay = Number(delay.value)), syncDelay(), saveSettings()));
  size.addEventListener('change', () => ((settings.subSize = Number(size.value)), applySub(), saveSettings()));
  alpha.addEventListener('input', () => ((settings.subAlpha = Number(alpha.value)), applySub(), saveSettings()));

  const backlog = $('#backlog');
  const closePops = () => {
    pop.hidden = true;
    backlog.hidden = true;
    setBtn.setAttribute('aria-expanded', 'false');
  };
  setBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = pop.hidden;
    closePops();
    pop.hidden = !open;
    setBtn.setAttribute('aria-expanded', String(open));
  });

  // 대사 로그
  const list = $('#backlog-list');
  const renderLog = () => {
    list.textContent = '';
    for (const e of dialogue.history) {
      const li = h('li');
      if (e.name) li.append(h('b', '', e.name));
      li.append(h('span', '', e.text));
      list.append(li);
    }
    list.scrollTop = list.scrollHeight;
  };
  dialogue.onLine = () => {
    if (!backlog.hidden) renderLog();
  };
  $('#btn-log').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = backlog.hidden;
    closePops();
    backlog.hidden = !open;
    if (open) renderLog();
  });
  $('#backlog-close').addEventListener('click', closePops);
  document.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (!t.closest('.pop')) closePops();
  });

  // 넓은 화면 / 전체화면
  $('#btn-wide').addEventListener('click', () => document.body.classList.toggle('wide'));
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void player.requestFullscreen?.().catch(() => undefined);
  };
  $('#btn-full').addEventListener('click', toggleFull);
  document.addEventListener('fullscreenchange', () => {
    player.classList.toggle('is-full', !!document.fullscreenElement);
    x.stage.fit();
  });

  // 스테이지 클릭 → 대사 진행
  wrap.addEventListener('click', () => {
    if (runner.state === 'running') dialogue.advance();
  });

  // 컨트롤 자동 숨김 (3초)
  let idleT = 0;
  const wake = () => {
    player.classList.remove('idle');
    clearTimeout(idleT);
    idleT = window.setTimeout(() => {
      if (pop.hidden && backlog.hidden) player.classList.add('idle');
    }, 3000);
  };
  player.addEventListener('pointermove', wake);
  player.addEventListener('pointerleave', () => player.classList.add('idle'));
  wake();

  // 컨트롤 바가 보일 때 대사창을 그만큼 올려서 자막이 가려지지 않게 한다
  const controls = $('#controls');
  const updateLift = () => {
    const s = x.stage.scale || 1;
    // 컨트롤 바 위쪽의 투명 그라디언트 일부는 겹쳐도 되므로 20px 제외, 대사창 아래 여백(40) 제외
    const lift = Math.max(0, (controls.offsetHeight - 20) / s - 40);
    stageEl.style.setProperty('--ctl-lift', `${lift.toFixed(1)}px`);
  };
  x.stage.onFit = updateLift;
  updateLift();

  // 운영 패널에서 켜야 캐릭터 시선이 마우스를 따라온다 (CHR-07)
  let gazeRaf = 0;
  let gazeInside = false;
  wrap.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !adminSettings.mouseFollow) return;
    gazeInside = true;
    const r = wrap.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    // 눈 높이(화면 위쪽 약 1/3)를 기준점으로
    const ny = ((e.clientY - r.top) / r.height) * 2 - 1 + 0.3;
    cancelAnimationFrame(gazeRaf);
    gazeRaf = requestAnimationFrame(() => {
      if (adminSettings.mouseFollow) x.chars.lookAt(nx, ny);
    });
  });
  wrap.addEventListener('pointerleave', () => {
    gazeInside = false;
    if (adminSettings.mouseFollow) x.chars.lookAt(0, 0);
  });
  // 마우스가 없을 때는 가끔 두리번거린다
  setInterval(() => {
    if ((gazeInside && adminSettings.mouseFollow) || document.hidden || reducedMotion()) return;
    if (Math.random() < 0.5) x.chars.lookAt(0, 0);
    else x.chars.lookAt(rand(-0.6, 0.6), rand(-0.4, 0.3));
  }, 3000);

  // 키보드 단축키
  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === ' ' || k === 'enter') {
      if (t.closest('button')) return;
      e.preventDefault();
      const ov = document.getElementById('start-overlay');
      if (ov) ov.click();
      else dialogue.advance();
    } else if (k === 'm') muteBtn.click();
    else if (k === 'f') toggleFull();
    else if (k === 'c') $('#btn-cc').click();
    else if (k === 'p' || k === 'k') gate.toggle();
    else if (k === '`') toggleAdmin();
    else if (k === 'escape') closePops();
    else if (/^[1-4]$/.test(k) && x.vote.active) x.vote.cast(ME, Number(k) - 1);
  });

  // 레이아웃 토글
  $('#menu-btn').addEventListener('click', () => document.body.classList.toggle('nav-open'));
  $('#chat-close').addEventListener('click', () => setChatVisible(false));
  $('#chat-open').addEventListener('click', () => setChatVisible(true));
}

function setChatVisible(on: boolean) {
  document.body.classList.toggle('chat-off', !on);
  $('#chat-open').hidden = on;
}

/* ================================================================== */
/* 채팅 설정 (CHT-08)                                                   */
/* ================================================================== */
const CHAT_KEY = 'lt.chat';

function setupChatSettings(chat: ChatPanel, onPopout?: () => void) {
  let s: ChatSettings = store.get(CHAT_KEY, CHAT_DEFAULTS);
  const btn = $('#chat-settings-btn');
  const pop = $('#chat-settings');
  const fontBtns = Array.from(pop.querySelectorAll<HTMLButtonElement>('[data-font]'));
  const time = $<HTMLInputElement>('#chat-time');
  const apply = () => {
    chat.applySettings(s);
    fontBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.font === s.fontSize)));
    time.checked = s.showTime;
  };
  const save = () => {
    store.set(CHAT_KEY, s);
    apply();
  };
  apply();

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    pop.hidden = !pop.hidden;
    btn.setAttribute('aria-expanded', String(!pop.hidden));
  });
  document.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('#chat-settings, #chat-settings-btn')) {
      pop.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  });
  fontBtns.forEach((b) =>
    b.addEventListener('click', () => {
      s = { ...s, fontSize: b.dataset.font as ChatSettings['fontSize'] };
      save();
    }),
  );
  time.addEventListener('change', () => {
    s = { ...s, showTime: time.checked };
    save();
  });
  // 다른 창(방송 창 ↔ 새 창 채팅)에서 바꾼 설정도 반영
  window.addEventListener('storage', (e) => {
    if (e.key !== CHAT_KEY) return;
    s = store.get(CHAT_KEY, CHAT_DEFAULTS);
    apply();
  });

  const popBtn = $('#chat-popout');
  if (onPopout) {
    popBtn.addEventListener('click', () => {
      pop.hidden = true;
      onPopout();
    });
  } else popBtn.hidden = true;
}

/** 방송 창: 새 창 채팅과 메시지를 주고받는다 */
function setupChatBridge(chat: ChatPanel) {
  const bridge = openBridge();
  const openPopout = () => {
    const url = `${location.pathname}?view=chat&script=${encodeURIComponent(SCRIPT_NAME)}`;
    const w = window.open(url, 'live-talk-chat', 'popup,width=400,height=760');
    if (!w) chat.add({ user: '', system: true, text: '팝업이 차단되어 새 창을 열 수 없습니다.' });
  };
  setupChatSettings(chat, bridge ? openPopout : undefined);
  if (!bridge) return;
  chat.onAdd = (m) => bridge.postMessage({ type: 'msg', m } satisfies BridgeMessage);
  chat.onNotice = (text) => bridge.postMessage({ type: 'notice', text } satisfies BridgeMessage);
  bridge.onmessage = (e: MessageEvent) => {
    const d = e.data;
    if (!isBridgeMessage(d)) return;
    if (d.type === 'hello') {
      bridge.postMessage({ type: 'snapshot', log: chat.log, notice: chat.noticeSource } satisfies BridgeMessage);
      setChatVisible(false); // 새 창에서 보는 동안 방송 창의 채팅은 접는다
    } else if (d.type === 'send') chat.submit(d.text);
    else if (d.type === 'bye') setChatVisible(true);
  };
  window.addEventListener('pagehide', () => bridge.postMessage({ type: 'main-bye' } satisfies BridgeMessage));
}

/** 홈: 방송(시나리오) 선택 화면 */
async function bootHome(broadcasts: Promise<Broadcast[]>) {
  document.body.classList.add('home');
  document.title = 'Live Talk';
  renderSidebar();
  const list = await broadcasts;
  const root = $('#home');
  root.hidden = false;
  renderHome(root, list);
  renderBroadcastNav(list);
  $('#menu-btn').addEventListener('click', () => document.body.classList.toggle('nav-open'));
}

/** ?view=chat : 채팅만 보여 주는 새 창 */
function bootChatPopout() {
  document.body.classList.add('popout');
  document.title = '채팅 | Live Talk';
  const chat = new ChatPanel($('#chat'));
  setupChatSettings(chat);
  const bridge = openBridge();
  if (!bridge) {
    chat.add({ user: '', system: true, text: '이 브라우저는 새 창 채팅을 지원하지 않습니다.' });
    return;
  }
  chat.onSend((text) => bridge.postMessage({ type: 'send', text } satisfies BridgeMessage));
  bridge.onmessage = (e: MessageEvent) => {
    const d = e.data;
    if (!isBridgeMessage(d)) return;
    if (d.type === 'snapshot') {
      chat.reset();
      d.log.forEach((m) => chat.add(m));
      chat.setNotice(d.notice);
    } else if (d.type === 'msg') chat.add(d.m);
    else if (d.type === 'notice') chat.setNotice(d.text);
    else if (d.type === 'main-bye') chat.add({ user: '', system: true, text: '방송 창이 닫혔습니다.' });
  };
  bridge.postMessage({ type: 'hello' } satisfies BridgeMessage);
  window.addEventListener('pagehide', () => bridge.postMessage({ type: 'bye' } satisfies BridgeMessage));
}

/* ================================================================== */
/* 운영 패널                                                            */
/* ================================================================== */
let toggleAdmin = () => {};

function setupAdmin(x: {
  runner: ScriptRunner;
  gate: Gate;
  dialogue: DialogueBox;
  chars: CharacterLayer;
  stage: Stage;
  chat: ChatPanel;
  vote: VotePanel;
  ai: AiClient;
  voice: VoicePlayer;
  freetalk: FreeTalk;
  hostId: string;
  file: ScriptFile;
  donate: (u: string, a: number, t: string) => void;
  startBroadcast: () => void;
  bots: BotChat;
  stats: { startedAt: number };
}) {
  const panel = $('#admin');
  toggleAdmin = () => (panel.hidden = !panel.hidden);
  $('#admin-btn').addEventListener('click', toggleAdmin);
  $('#admin-close').addEventListener('click', () => (panel.hidden = true));
  if (params.has('admin')) panel.hidden = false;

  const ensureStarted = () => {
    const ov = document.getElementById('start-overlay');
    if (ov) ov.click();
  };

  $('#adm-play').addEventListener('click', () => x.gate.toggle());
  $('#adm-next').addEventListener('click', () => x.dialogue.advance());
  $('#adm-restart').addEventListener('click', () => {
    ensureStarted();
    if (x.runner.state === 'ended') x.startBroadcast();
    else x.runner.start();
  });

  const exprBox = $('#adm-exprs');
  const exprSel = $<HTMLSelectElement>('#adm-expr');
  exprSel.append(new Option('(표정 유지)', ''));
  for (const e of EXPRESSION_NAMES) {
    const b = h('button', 'btn ghost', e);
    b.addEventListener('click', () => {
      if (!x.chars.has(x.hostId)) x.chars.show(x.hostId, 'center');
      x.chars.setExpr(x.hostId, e);
    });
    exprBox.append(b);
    exprSel.append(new Option(e, e));
  }

  panel.querySelectorAll<HTMLButtonElement>('[data-fx]').forEach((b) =>
    b.addEventListener('click', () => x.stage.effect(b.dataset.fx as 'shake' | 'flash' | 'cutin', '잠깐!')),
  );
  const mouseFollowBtn = $('#adm-mouse-follow');
  const syncMouseFollow = () => {
    mouseFollowBtn.textContent = `마우스 따라 움직이기: ${adminSettings.mouseFollow ? '켬' : '끔'}`;
    mouseFollowBtn.setAttribute('aria-pressed', String(adminSettings.mouseFollow));
  };
  syncMouseFollow();
  mouseFollowBtn.addEventListener('click', () => {
    adminSettings.mouseFollow = !adminSettings.mouseFollow;
    store.set(ADMIN_KEY, adminSettings);
    if (!adminSettings.mouseFollow) x.chars.lookAt(0, 0);
    syncMouseFollow();
  });
  // 가상 시청자 채팅 켜기/끄기 (기본 꺼짐). 실제 시청자 채팅은 이 설정과 관계없이 항상 보인다
  const botsIn = $<HTMLInputElement>('#adm-bots');
  botsIn.checked = adminSettings.bots;
  botsIn.addEventListener('change', () => {
    adminSettings.bots = botsIn.checked;
    store.set(ADMIN_KEY, adminSettings);
    if (!adminSettings.bots) x.bots.stop();
    else if (x.stats.startedAt && x.runner.state !== 'ended') x.bots.start();
    x.chat.add({ user: '', system: true, text: `가상 시청자 채팅을 ${adminSettings.bots ? '켰' : '껐'}습니다.` });
  });
  $('#adm-donate').addEventListener('click', () => x.donate('테스트후원자', 3000, '운영 패널 후원 테스트!'));
  $('#adm-vote-close').addEventListener('click', () => x.vote.close());

  // 방송 정보 편집 (ADM-04)
  const metaForm = $<HTMLFormElement>('#adm-meta');
  const titleIn = $<HTMLInputElement>('#adm-meta-title');
  const catIn = $<HTMLInputElement>('#adm-meta-cat');
  const tagsIn = $<HTMLInputElement>('#adm-meta-tags');
  const fillMeta = () => {
    titleIn.value = x.file.meta.title;
    catIn.value = x.file.meta.category ?? '';
    tagsIn.value = (x.file.meta.tags ?? []).join(', ');
  };
  fillMeta();
  metaForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const next = parseMetaInput(titleIn.value, catIn.value, tagsIn.value);
    if (!next) {
      titleIn.focus();
      return;
    }
    const changed = next.title !== x.file.meta.title;
    Object.assign(x.file.meta, next); // 배너, 스크립트 banner 명령도 새 값을 쓴다
    renderMeta(x.file.meta);
    fillMeta();
    if (changed) x.chat.add({ user: '', system: true, text: `방송 제목이 변경되었습니다: ${next.title}` });
  });

  // AI 자유 대화
  const aiStatus = $('#adm-ai-status');
  const ttsStatus = $('#adm-tts-status');
  const refreshAi = async () => {
    aiStatus.textContent = '확인 중…';
    const h = await x.ai.health();
    aiStatus.textContent = h.ok ? `연결됨 · ${h.provider} · ${h.model}` : `연결 안 됨${h.error ? ` (${h.error})` : ''}`;
    aiStatus.classList.toggle('ok', h.ok);
    const t = await x.voice.check();
    ttsStatus.textContent = t.ok ? `연결됨 · ${x.voice.model}` : `연결 안 됨${t.error ? ` (${t.error})` : ''}`;
    ttsStatus.classList.toggle('ok', t.ok);
  };
  $('#admin-btn').addEventListener('click', () => {
    if (!panel.hidden) void refreshAi();
  });
  $('#adm-ai-start').addEventListener('click', () => {
    ensureStarted();
    if (x.freetalk.active) return;
    if (x.runner.state !== 'running') x.stage.showScreen(null);
    x.runner.inject({ cmd: 'freetalk', seconds: 60 });
  });
  $('#adm-ai-stop').addEventListener('click', () => x.freetalk.stop());
  $('#adm-banner').addEventListener('click', () => x.stage.banner(x.file.meta.title, x.file.meta.channel));

  // 채팅 고정 공지 (CHT-07)
  const noticeInput = $<HTMLInputElement>('#adm-notice-text');
  noticeInput.value = x.file.meta.notice ?? '';
  $<HTMLFormElement>('#adm-notice').addEventListener('submit', (e) => {
    e.preventDefault();
    x.chat.setNotice(noticeInput.value);
  });
  $('#adm-notice-clear').addEventListener('click', () => x.chat.setNotice());

  $<HTMLFormElement>('#adm-say').addEventListener('submit', (e) => {
    e.preventDefault();
    const ta = $<HTMLTextAreaElement>('#adm-text');
    const text = ta.value.trim();
    if (!text) return;
    ensureStarted();
    // 방송 종료 후에도 즉석 대사는 출력할 수 있도록 종료 화면을 걷는다
    if (x.runner.state !== 'running') x.stage.showScreen(null);
    x.runner.inject({ cmd: 'say', who: x.hostId, text, ...(exprSel.value ? { expr: exprSel.value } : {}) });
    ta.value = '';
  });
}

/* ================================================================== */
/* 방송 정보 / 사이드바 (더미 데이터)                                    */
/* ================================================================== */
/** 방송 제목/카테고리/태그 표시 (운영 패널에서 바꾸면 다시 호출) */
function renderMeta(m: ScriptFile['meta']) {
  document.title = `${m.channel} - ${m.title} | Live Talk`;
  $('#stream-title').textContent = m.title;
  // 제목은 한 줄로 줄여 보여 주므로 전체 제목은 툴팁으로
  $('#stream-title').title = m.title;
  $('#ch-cat').textContent = m.category ?? '';
  const tags = $('#ch-tags');
  tags.textContent = '';
  for (const t of m.tags ?? []) tags.append(h('span', 'tag', t));
}

function renderInfo(file: ScriptFile, color: string) {
  const m = file.meta;
  renderMeta(m);
  $('#ch-name').textContent = m.channel;
  const av = $('#ch-avatar');
  av.textContent = m.channel.slice(0, 1);
  av.style.background = color;
}

function renderSidebar() {
  const rec = [
    ['노광장비연구소', '포토', 873],
    ['식각챔버노트', '식각', 2210],
    ['CVD증착일지', '증착', 640],
    ['클린룸브이로그', '클린룸 일상', 3105],
    ['FDC데이터랩', '설비 데이터', 288],
  ] as const;
  const item = (name: string, cat: string, viewers: number, live: boolean) => {
    const li = h('li', live ? 'live' : 'off');
    const av = h('span', 'avatar', name.slice(0, 1));
    av.style.background = nameColor(name);
    const meta = h('div', 'sb-meta');
    meta.append(h('b', '', name), h('small', '', live ? cat : '오프라인'));
    li.append(av, meta);
    if (live) li.append(h('span', 'sb-v', fmtNum(viewers)));
    return li;
  };
  rec.forEach(([n, c, v]) => $('#rec-list').append(item(n, c, v, true)));
}

boot().catch((e) => {
  console.error(e);
  document.body.append(h('div', 'fatal', String(e instanceof Error ? e.message : e)));
});

