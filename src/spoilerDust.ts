/**
 * Partículas do conteúdo oculto (como no Telegram), desenhadas num único `canvas` por área.
 *
 * A lógica e os números vêm do editor MorseJs_Forum (`src/spoiler.ts`): densidade, velocidade,
 * vida, tamanho, brilho e a cobertura que some aos poucos ao revelar. Na mídia, como no fórum,
 * os pontos são brancos e mais espaçados, e com o mouse em cima ficam 65% deles (a pessoa tem uma
 * ideia do que é, mas continua difícil de ver). O `canvas` fica fora do texto editável (é irmão
 * da área, dentro de `host`), não recebe clique e nunca é gravado.
 *
 * Sem `canvas` ou sem `requestAnimationFrame` (por exemplo, nos testes com jsdom), nada é criado.
 */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
}

interface Dust {
  width: number;
  height: number;
  particles: Particle[];
  /** 1 = coberto; vai a 0 quando o conteúdo é revelado, para as partículas sumirem aos poucos. */
  cover: number;
}

/** Área (px²) por partícula: o texto é coberto mais denso que a imagem. */
const TEXT_DENSITY = 10;
const IMAGE_DENSITY = 90;
/** Cobertura da mídia com o mouse em cima (como no fórum). */
const HOVER_COVER = 0.65;
const MAX_PARTICLES = 2500;

/** Classe do trecho revelado (cursor dentro, no editor; clique, na leitura). Nunca é gravada. */
export const SPOILER_REVEALED_CLASS = 'is-revealed';

/** Texto oculto, no formato gravado. */
export const SPOILER_TEXT_SELECTOR = '[data-spoiler="true"]';

export interface SpoilerDustOptions {
  /** Recebe o `canvas`; precisa de `position: relative` e conter `area`. */
  host: HTMLElement;
  /** A área coberta (pode ter rolagem própria); os conteúdos ocultos ficam dentro dela. */
  area: HTMLElement;
  /** Ao abortar, para a animação e remove o `canvas`. */
  signal: AbortSignal;
  /** Conteúdos ocultos. `<img>` e `<video>` são tratados como imagem. Padrão: o texto oculto. */
  selector?: string;
  /** Todos os alvos são mídia (por exemplo, a moldura de uma miniatura), não só `<img>`/`<video>`. */
  media?: boolean;
  /** Seletor do cartão da mídia (pode ser o próprio alvo); o véu fica dentro dele. */
  card?: string;
  /** Seletor do véu, dentro do cartão: a cor das partículas vem de `--chat-composer-dust` nele. */
  veil?: string;
  /**
   * Passar o mouse: no texto, revela (editor); na mídia, tira um terço das partículas.
   * Na leitura do texto, só a classe revela. Padrão: true.
   */
  hover?: boolean;
  /** Mídia que acabou de ser ocultada: as partículas aparecem aos poucos, junto com o borrão. */
  entering?: string;
  /** Classe do `canvas`. */
  className?: string;
}

/** Liga as partículas numa área. Devolve false quando o navegador não tem `canvas`. */
export function setupSpoilerDust(options: SpoilerDustOptions): boolean {
  const { host, area, signal } = options;
  const selector = options.selector ?? SPOILER_TEXT_SELECTOR;
  const hover = options.hover ?? true;
  const doc = area.ownerDocument;
  const view = doc.defaultView;
  if (!view || typeof view.requestAnimationFrame !== 'function' || signal.aborted) return false;
  const canvas = doc.createElement('canvas');
  canvas.className = options.className ?? 'chat-composer__dust';
  canvas.setAttribute('aria-hidden', 'true');
  let found: CanvasRenderingContext2D | null;
  try { found = canvas.getContext('2d'); } catch { found = null; }
  if (!found) return false;
  const context: CanvasRenderingContext2D = found;
  host.append(canvas);

  const reduced = typeof view.matchMedia === 'function' ? view.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const dust = new WeakMap<Element, Dust>();
  let frame = 0;
  let last = 0;

  function spawn(item: Particle, width: number, height: number, fresh: boolean): void {
    const speed = 4 + Math.random() * 10;
    const angle = Math.random() * Math.PI * 2;
    item.x = Math.random() * width;
    item.y = Math.random() * height;
    item.vx = Math.cos(angle) * speed;
    item.vy = Math.sin(angle) * speed;
    item.life = 0.8 + Math.random() * 2.2;
    item.age = fresh ? Math.random() * item.life : 0;
    item.size = 0.6 + Math.random() * 0.8;
  }

  function dustOf(element: Element, width: number, height: number, image: boolean): Dust {
    const current = dust.get(element);
    if (current && Math.abs(current.width - width) < 1 && Math.abs(current.height - height) < 1) return current;
    const count = Math.min(MAX_PARTICLES, Math.round((width * height) / (image ? IMAGE_DENSITY : TEXT_DENSITY)));
    const particles = Array.from({ length: count }, () => {
      const item: Particle = { x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1 };
      spawn(item, width, height, true);
      return item;
    });
    const entering = image && options.entering !== undefined && element.closest(options.entering) !== null;
    const next: Dust = { width, height, particles, cover: current?.cover ?? (entering ? 0 : 1) };
    dust.set(element, next);
    return next;
  }

  /**
   * Quanto das partículas fica: 0 no conteúdo revelado (texto com o mouse em cima, com o cursor
   * dentro ou clicado; mídia pela classe), 0,65 na mídia com o mouse em cima e 1 no resto.
   */
  function coverGoal(element: Element, image: boolean): number {
    if (image) {
      if (element.closest(`.${SPOILER_REVEALED_CLASS}`)) return 0;
      const card = (options.card ? element.closest(options.card) : null) ?? element;
      return hover && card.matches(':hover') ? HOVER_COVER : 1;
    }
    return (hover && element.matches(':hover')) || element.classList.contains(SPOILER_REVEALED_CLASS) ? 0 : 1;
  }

  function draw(now: number): void {
    frame = 0;
    if (signal.aborted) return;
    const targets = Array.from(area.querySelectorAll(selector));
    const still = reduced?.matches ?? false;
    const elapsed = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;

    const box = area.getBoundingClientRect();
    const left = box.left + area.clientLeft;
    const top = box.top + area.clientTop;
    const width = area.clientWidth;
    const height = area.clientHeight;
    const ratio = view?.devicePixelRatio ?? 1;
    // Posição relativa ao host (que pode não ser o offsetParent da área).
    const frameBox = host.getBoundingClientRect();
    Object.assign(canvas.style, {
      left: `${left - frameBox.left - host.clientLeft}px`,
      top: `${top - frameBox.top - host.clientTop}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    for (const element of targets) {
      const image = options.media === true || element instanceof HTMLImageElement || element instanceof HTMLVideoElement;
      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) continue;
      if (bounds.bottom < top || bounds.top > top + height) continue;
      const state = dustOf(element, bounds.width, bounds.height, image);
      // Some aos poucos ao revelar e volta aos poucos ao esconder de novo.
      const goal = coverGoal(element, image);
      state.cover += (goal - state.cover) * (still ? 1 : Math.min(1, elapsed * 8));
      if (state.cover < 0.02) continue;

      // Na imagem, a cor vem do véu (--chat-composer-dust no CSS); no texto, é a cor do texto.
      const veil = image && options.card && options.veil ? element.closest(options.card)?.querySelector(options.veil) : null;
      const style = getComputedStyle(veil ?? element);
      const color = (veil && style.getPropertyValue('--chat-composer-dust').trim()) || style.color;
      context.fillStyle = color;
      // Texto em várias linhas: só as partes de cada linha.
      const rects = image ? [bounds] : Array.from(element.getClientRects());
      context.save();
      context.beginPath();
      for (const rect of rects) context.rect(rect.left - left, rect.top - top, rect.width, rect.height);
      context.clip();
      for (const item of state.particles) {
        if (!still) {
          item.age += elapsed;
          item.x += item.vx * elapsed;
          item.y += item.vy * elapsed;
          if (item.age >= item.life || item.x < 0 || item.y < 0 || item.x > state.width || item.y > state.height)
            spawn(item, state.width, state.height, false);
        }
        // Acende e apaga ao longo da vida de cada ponto.
        const glow = still ? 0.8 : Math.sin((item.age / item.life) * Math.PI);
        context.globalAlpha = glow * state.cover;
        context.fillRect(bounds.left - left + item.x, bounds.top - top + item.y, item.size, item.size);
      }
      context.restore();
    }
    context.globalAlpha = 1;
    if (targets.length) schedule(still ? 250 : 0);
    else last = 0;
  }

  let timer = 0;
  function schedule(delay = 0): void {
    if (frame || timer || signal.aborted || !view) return;
    if (delay) {
      timer = view.setTimeout(() => {
        timer = 0;
        schedule();
      }, delay);
      return;
    }
    frame = view.requestAnimationFrame(draw);
  }

  // Volta a animar quando aparece um conteúdo oculto novo.
  const watcher = new MutationObserver(() => { schedule(); });
  watcher.observe(area, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-spoiler'] });
  area.addEventListener('scroll', () => { schedule(); }, { signal, passive: true });
  reduced?.addEventListener('change', () => { schedule(); }, { signal });
  signal.addEventListener('abort', () => {
    watcher.disconnect();
    view.cancelAnimationFrame(frame);
    view.clearTimeout(timer);
    canvas.remove();
  });
  schedule();
  return true;
}
