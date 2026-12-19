import { h } from '../util';
import type { CharView } from './characters';

/** robot-rig-2의 WebGL 일러스트 리그를 방송의 표정·시선·음성 신호로 구동한다. */
export class IllustrationRigCharacter implements CharView {
  el = h('div', 'char rig2');
  private iframe = h('iframe') as HTMLIFrameElement;
  private canvas = h('canvas') as HTMLCanvasElement;
  private raf = 0;
  private lastDraw = 0;
  private fallback?: CharView;
  private ready = false;
  private dead = false;
  private timeout = 0;
  private talkTimer = 0;
  private talking = false;
  private driven = false;
  private state = { expr: 'normal', x: 0, y: 0, mouth: 0 };

  constructor(src: string, private makeFallback: () => CharView) {
    this.iframe.title = '진행자 2D 리그';
    this.iframe.setAttribute('aria-hidden', 'true');
    this.iframe.setAttribute('allowtransparency', 'true');
    this.iframe.tabIndex = -1;
    this.iframe.src = src;
    this.canvas.width = 900;
    this.canvas.height = 860;
    this.el.append(this.iframe, this.canvas);
    window.addEventListener('message', this.onMessage);
    this.iframe.addEventListener('error', () => this.useFallback());
    this.timeout = window.setTimeout(() => this.useFallback(), 12000);
  }

  private onMessage = (event: MessageEvent) => {
    if (this.dead || event.origin !== location.origin || event.source !== this.iframe.contentWindow) return;
    if (event.data?.type === 'rig2-failed') this.useFallback();
    if (event.data?.type === 'rig2-ready') {
      clearTimeout(this.timeout);
      this.ready = true;
      this.send();
      this.raf = requestAnimationFrame(this.draw);
    }
  };

  private send() {
    if (this.ready && !this.dead) this.iframe.contentWindow?.postMessage({ type: 'rig2-pose', ...this.state }, location.origin);
  }

  /** iframe은 원본 리그만 구동한다. 프레임을 상위 캔버스에 복사해 투명 배경을 합성한다. */
  private draw = (now: number) => {
    if (this.dead || !this.ready) return;
    if (now - this.lastDraw >= 1000 / 30) {
      this.lastDraw = now;
      const source = this.iframe.contentDocument?.querySelector<HTMLCanvasElement>('#cv');
      if (source) {
        const ctx = this.canvas.getContext('2d')!;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.drawImage(source, 0, 0, this.canvas.width, this.canvas.height);
      }
    }
    this.raf = requestAnimationFrame(this.draw);
  };

  private useFallback() {
    if (this.dead || this.fallback) return;
    clearTimeout(this.timeout);
    cancelAnimationFrame(this.raf);
    this.ready = false;
    this.iframe.remove();
    this.canvas.remove();
    this.el.classList.remove('rig2');
    const fb = this.makeFallback();
    this.fallback = fb;
    this.el.append(...Array.from(fb.el.childNodes));
    fb.el = this.el;
    fb.setExpr(this.state.expr);
    fb.lookAt?.(this.state.x, this.state.y);
    fb.setTalking(this.talking, this.driven);
  }

  setExpr(expr: string) {
    this.state.expr = expr;
    this.send();
    this.fallback?.setExpr(expr);
  }

  lookAt(x: number, y: number) {
    this.state.x = Math.max(-1, Math.min(1, x));
    this.state.y = Math.max(-1, Math.min(1, y));
    this.send();
    this.fallback?.lookAt?.(x, y);
  }

  setTalking(on: boolean, driven = false) {
    this.talking = on;
    this.driven = on && driven;
    this.el.classList.toggle('talking', on);
    clearInterval(this.talkTimer);
    if (on && !driven) {
      this.talkTimer = window.setInterval(() => {
        this.state.mouth = 0.25 + Math.random() * 0.65;
        this.send();
      }, 100);
    } else if (!on) {
      this.state.mouth = 0;
      this.send();
    }
    this.fallback?.setTalking(on, driven);
  }

  setMouthLevel(level: number) {
    if (!this.driven) return;
    this.state.mouth = Math.max(0, Math.min(1, level * 3));
    this.send();
    this.fallback?.setMouthLevel?.(level);
  }

  destroy() {
    this.dead = true;
    clearTimeout(this.timeout);
    clearInterval(this.talkTimer);
    cancelAnimationFrame(this.raf);
    window.removeEventListener('message', this.onMessage);
    this.fallback?.destroy();
    this.el.remove();
  }
}
