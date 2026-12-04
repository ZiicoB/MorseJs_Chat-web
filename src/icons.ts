/** Ícones de traço (24×24), montados com createElementNS: nada de innerHTML. */

type Shape = readonly [tag: 'path' | 'circle' | 'rect' | 'ellipse', attributes: Readonly<Record<string, string>>];

const SVG_NS = 'http://www.w3.org/2000/svg';

const path = (d: string, extra: Record<string, string> = {}): Shape => ['path', { d, ...extra }];

export const ICONS = {
  attach: [path('m20 11-8 8a5 5 0 0 1-7-7L15 2a3.5 3.5 0 0 1 5 5L10 17a2 2 0 0 1-3-3l9-9')],
  mention: [['circle', { cx: '12', cy: '12', r: '4' }], path('M16 8v7c0 4 6 1 6-3a10 10 0 1 0-4 8')],
  smile: [['circle', { cx: '12', cy: '12', r: '9' }], path('M8 14a4 4 0 0 0 8 0M8 8h.01M16 8h.01')],
  send: [path('m21 3-6 18-4-8-8-4 18-6ZM11 13 21 3')],
  bullets: [path('M9 6h12M9 12h12M9 18h12'), path('M3 6h.01M3 12h.01M3 18h.01', { 'stroke-width': '3' })],
  numbered: [path('M10 6h11M10 12h11M10 18h11M3 3h1v5M3 8h3M3 11c3-2 4 1 1 3l-1 1h3M3 18h2l-1 1c3 0 2 3-1 2')],
  quote: [path('M3 4h7v7c0 5-2 8-6 9l-1-3c3-1 4-2 4-5H3V4Zm12 0h7v7c0 5-2 8-6 9l-1-3c3-1 4-2 4-5h-4V4Z', { fill: 'currentColor', stroke: 'none' })],
  fold: [['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2' }], path('m6 8 2 2 2-2m3 1h5M6 15h12M6 18h8')],
  chevronUp: [path('m6 15 6-6 6 6')],
  chevronDown: [path('m6 9 6 6 6-6')],
  brush: [path('m10 14 9-11 3 3-11 9M10 14c-5-2-3 5-8 6 7 3 12-2 8-6Z')],
  code: [path('m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18')],
  color: [path('m6 16 6-13 6 13M8 12h8'), path('M4 21h16', { 'stroke-width': '4', class: 'chat-composer__color-indicator' })],
  image: [['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2' }], ['circle', { cx: '8', cy: '8', r: '1' }], path('m3 17 5-5 4 4 3-3 6 6')],
  close: [path('m6 6 12 12M6 18 18 6')],
  eye: [path('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z'), ['circle', { cx: '12', cy: '12', r: '3' }]],
  eyeOff: [path('M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2')],
  trash: [path('M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3')],
  upload: [path('M7 18a5 5 0 0 1-.6-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9M12 12v9M8.5 15.5 12 12l3.5 3.5')],
  file: [path('M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z'), path('M14 3v5h5')],
  link: [path('M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71'), path('M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71')],
  poll: [path('M4 20V10M10 20V4M16 20v-7M22 20H2')],
  gif: [['rect', { x: '2', y: '5', width: '20', height: '14', rx: '3' }], path('M10 10H8a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h2v-2H9M12.5 10v4M15.5 14v-4H18M15.5 12h2')],
  reply: [path('M9 14 4 9l5-5'), path('M4 9h10a6 6 0 0 1 6 6v4')],
  pencil: [path('M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z'), path('m13.5 6.5 4 4')],
  select: [path('m4 3 15 9-7 1-3 7Z')],
  pen: [path('M3 17c4-12 8-13 7-7s-5 12-1 10 10-13 10-10-5 9 2 8')],
  text: [path('M4 5h16M12 5v15M8 20h8')],
  shapes: [['rect', { x: '3', y: '3', width: '12', height: '12', rx: '2' }], ['circle', { cx: '16', cy: '16', r: '6' }]],
  rect: [['rect', { x: '3', y: '5', width: '18', height: '14', rx: '1' }]],
  ellipse: [['ellipse', { cx: '12', cy: '12', rx: '9', ry: '7' }]],
  line: [path('m4 20 16-16')],
  arrow: [path('m4 20 16-16M9 4h11v11')],
  erase: [path('m3 14 9-10a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-7 8H9Zm4-4 10 10M14 21h8')],
  undo: [path('M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12')],
  redo: [path('m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12')],
  plus: [path('M5 12h14M12 5v14')],
  minus: [path('M5 12h14')],
  fit: [path('M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5')],
  eyedropper: [path('m14 3 7 7m-6-6L4 15v5h5L20 9M3 21l2-2m6-11 5 5')],
} as const satisfies Record<string, readonly Shape[]>;

export type IconName = keyof typeof ICONS;

export function createIcon(doc: Document, name: IconName): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'chat-composer__icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const [tag, attributes] of ICONS[name] as readonly Shape[]) {
    const shape = doc.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    svg.append(shape);
  }
  return svg;
}

/** Troca o ícone de um botão sem recriar o botão. */
export function setIcon(element: Element, name: IconName): void {
  const doc = element.ownerDocument;
  const current = element.querySelector(':scope > svg.chat-composer__icon');
  const next = createIcon(doc, name);
  if (current) current.replaceWith(next);
  else element.prepend(next);
  if (element instanceof HTMLElement) element.dataset.icon = name;
}
