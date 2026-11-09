import { MessageList } from './message-list.js';
const $ = selector => document.querySelector(selector);
const editor = $('#editor');
const composer = $('#composer');
const icons = {
  attach: '<path d="m20 11-8 8a5 5 0 0 1-7-7L15 2a3.5 3.5 0 0 1 5 5L10 17a2 2 0 0 1-3-3l9-9"/>',
  mention: '<circle cx="12" cy="12" r="4"/><path d="M16 8v7c0 4 6 1 6-3a10 10 0 1 0-4 8"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M8 8h.01M16 8h.01"/>',
  send: '<path d="m21 3-6 18-4-8-8-4 18-6ZM11 13 21 3"/>',
  bullets: '<path d="M9 6h12M9 12h12M9 18h12"/><path stroke-width="3" d="M3 6h.01M3 12h.01M3 18h.01"/>',
  numbered: '<path d="M10 6h11M10 12h11M10 18h11M3 3h1v5M3 8h3M3 11c3-2 4 1 1 3l-1 1h3M3 18h2l-1 1c3 0 2 3-1 2"/>',
  quote: '<path d="M3 4h7v7c0 5-2 8-6 9l-1-3c3-1 4-2 4-5H3V4Zm12 0h7v7c0 5-2 8-6 9l-1-3c3-1 4-2 4-5h-4V4Z" fill="currentColor" stroke="none"/>',
  fold: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m6 8 2 2 2-2m3 1h5M6 15h12M6 18h8"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  brush: '<path d="m10 14 9-11 3 3-11 9M10 14c-5-2-3 5-8 6 7 3 12-2 8-6Z"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  color: '<path d="m6 16 6-13 6 13M8 12h8"/><path class="color-indicator" stroke-width="4" d="M4 21h16"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1"/><path d="m3 17 5-5 4 4 3-3 6 6"/>',
  theme: '<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  upload: '<path d="M7 18a5 5 0 0 1-.6-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9M12 12v9M8.5 15.5 12 12l3.5 3.5"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z"/><path d="M14 3v5h5"/>',
  video: '<rect x="2" y="4" width="15" height="16" rx="2"/><path d="m22 7-5 5 5 5V7z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
};
function icon(name) { return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ''}</svg>`; }
document.querySelectorAll('[data-icon]').forEach(button => { button.innerHTML = icon(button.dataset.icon); });

let selection = null;
let quoteBreak = null;
let files = [];
let channel = 'geral';
let members = [{ id: 'ana', name: 'Ana' }, { id: 'bruno', name: 'Bruno' }, { id: 'camila', name: 'Camila' }];
let mentions = new Map();
let sendHandler = null;
let sending = false;
let awaitingNextMessage = false;
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const objectURLs = new Set();
const draftKey = () => `tottem-chat-v1:${channel}`;
function notify(text, error = false) { $('#notice').textContent = text; $('#notice').classList.toggle('error', error); }
function escapeHTML(text) { const node = document.createElement('span'); node.textContent = text; return node.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function safeURL(value) { try { const url = new URL(value); return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : null; } catch { return null; } }

function sanitizeHTML(value, editable = true) {
  const template = document.createElement('template'); template.innerHTML = value;
  const allowed = new Set(['P', 'DIV', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'H2', 'H3', 'A', 'SPAN', 'FONT']);
  function clean(node) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
    const fragment = document.createDocumentFragment();
    if (node.nodeType !== Node.ELEMENT_NODE || ['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'SVG', 'MATH'].includes(node.tagName)) return fragment;
    if (node.matches('section.fold')) {
      const title = node.querySelector(':scope > .fold-head > .fold-title');
      const body = node.querySelector(':scope > .fold-body');
      if (!title || !body) return fragment;
      const fold = makeFold(editable, body.hidden);
      for (const [source, target] of [[title, fold.querySelector('.fold-title')], [body, fold.querySelector('.fold-body')]]) {
        source.childNodes.forEach(child => target.append(clean(child)));
      }
      return fold;
    }
    const target = allowed.has(node.tagName) ? document.createElement(node.tagName === 'FONT' ? 'span' : node.tagName.toLowerCase()) : fragment;
    if (target.nodeType === Node.ELEMENT_NODE) {
      const color = node.style.color || node.getAttribute('color');
      if (node.hasAttribute('data-default-color') && color === 'var(--text)') {
        target.dataset.defaultColor = ''; target.style.color = 'var(--text)';
      } else if (color && CSS.supports('color', color) && !/var\(|url\(/i.test(color)) target.style.color = color;
      if (node.style.textDecorationLine.includes('line-through') || node.style.textDecoration.includes('line-through')) target.style.textDecorationLine = 'line-through';
      if (node.tagName === 'A') {
        const href = safeURL(node.getAttribute('href'));
        if (href) { target.href = href; target.target = '_blank'; target.rel = 'noopener noreferrer'; }
      }
    }
    node.childNodes.forEach(child => target.append(clean(child)));
    return target;
  }
  const output = document.createElement('div'); template.content.childNodes.forEach(node => output.append(clean(node)));
  return output.innerHTML;
}
function remember() {
  const current = getSelection();
  if (current.rangeCount && editor.contains(current.anchorNode) && editor.contains(current.focusNode)) selection = current.getRangeAt(0).cloneRange();
}
function restore() {
  editor.focus();
  const range = selection && editor.contains(selection.startContainer) && editor.contains(selection.endContainer) ? selection : document.createRange();
  if (range !== selection) { range.selectNodeContents(editor); range.collapse(false); }
  const current = getSelection(); current.removeAllRanges(); current.addRange(range);
}
function messageText(root = editor) {
  const blocks = new Set(['P','DIV','SECTION','BLOCKQUOTE','PRE','H2','H3','LI','UL','OL']);
  function read(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent.replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ');
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches('button,script,style,[data-editor-ui]')) return '';
    if (node.tagName === 'BR') return '\n';
    let result = '', previousBlock = false;
    for (const child of node.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE && child.matches('button,[data-editor-ui]')) continue;
      const block = blocks.has(child.nodeName);
      const value = read(child);
      if (result && (block || previousBlock) && !result.endsWith('\n')) result += '\n';
      result += value; previousBlock = block;
    }
    return result;
  }
  return read(root).replace(/\n$/, '');
}
function textValue() { return messageText().trim(); }
const characterSegments = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
function updateCounter() {
  const count = [...characterSegments.segment(messageText())].length;
  const counter = $('#character-count');
  counter.hidden = count < 1000;
  counter.textContent = count >= 1000 ? `${count.toLocaleString('pt-BR')} caracteres` : '';
}
function setButtonState(button, values) {
  const all = values.length > 0 && values.every(Boolean);
  const mixed = values.some(Boolean) && !all;
  button.classList.toggle('active', all);
  button.classList.toggle('mixed', mixed);
  button.setAttribute('aria-pressed', mixed ? 'mixed' : String(all));
}
function selectedElements() {
  const range = selection;
  if (!range || !editor.contains(range.commonAncestorContainer)) return [];
  if (range.collapsed) return [range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement];
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT), found = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.length || !range.intersectsNode(node) || node.parentElement.closest('button,[data-editor-ui]')) continue;
    if (node === range.endContainer && range.endOffset === 0 || node === range.startContainer && range.startOffset === node.length) continue;
    found.push(node.parentElement);
  }
  return found;
}
function formatValue(element, command) {
  const style = getComputedStyle(element);
  if (command === 'bold') return Number(style.fontWeight) >= 600;
  if (command === 'italic') return style.fontStyle === 'italic';
  if (command === 'underline' || command === 'strikeThrough') {
    const decoration = command === 'underline' ? 'underline' : 'line-through';
    while (element && element !== editor) {
      if (getComputedStyle(element).textDecorationLine.includes(decoration)) return true;
      element = element.parentElement;
    }
    return false;
  }
  return Boolean(element.closest(command === 'insertOrderedList' ? 'ol' : 'ul'));
}
function currentElement() {
  const node = selection?.commonAncestorContainer || getSelection().anchorNode;
  return node ? (node.nodeType === 1 ? node : node.parentElement) : null;
}
function rgbToHex(value) {
  const match = value.match(/\d+/g);
  if (!match) return null;
  return '#' + match.slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function explicitColor(element) {
  while (element && element !== editor) {
    if (element.hasAttribute('data-default-color') && element.style.color === 'var(--text)') return null;
    if (element.style?.color || element.getAttribute?.('color')) return element.style?.color || element.getAttribute('color');
    element = element.parentElement;
  }
  return null;
}
function syncTextColor(elements) {
  const button = $('#color');
  const colors = elements.map(element => getComputedStyle(element).color);
  const custom = elements.map(element => Boolean(explicitColor(element)));
  const uniform = colors.length > 0 && colors.every(value => value === colors[0]);
  const mixed = colors.length > 0 && (!uniform || custom.some(Boolean) && !custom.every(Boolean));
  button.classList.toggle('active', custom.some(Boolean) && !mixed);
  button.classList.toggle('mixed', mixed);
  button.setAttribute('aria-pressed', mixed ? 'mixed' : String(custom.some(Boolean)));
  button.style.setProperty('--text-color', uniform ? colors[0] : 'currentColor');
  button.title = mixed ? 'Cor do texto: cores diferentes' : 'Cor do texto';
  document.querySelectorAll('[data-color]').forEach(swatch => setButtonState(swatch, colors.map(color => color === swatch.dataset.rgb)));
}
function syncToolbarAvailability() {
  document.querySelectorAll('.toolbar button,#lists-panel button,#color-panel button').forEach(button => {
    button.disabled = sending || awaitingNextMessage;
  });
}
function syncToolbar() {
  syncToolbarAvailability();
  if (awaitingNextMessage) {
    document.querySelectorAll('.toolbar button,#lists-panel button,#color-panel button').forEach(button => {
      button.classList.remove('active', 'mixed');
      if (button.hasAttribute('aria-pressed')) button.setAttribute('aria-pressed', 'false');
      if (button.hasAttribute('aria-expanded')) button.setAttribute('aria-expanded', 'false');
    });
    $('#color').style.removeProperty('--text-color'); $('#color').title = 'Cor do texto';
    $('#lists').innerHTML = icon('bullets');
    return;
  }
  const elements = selectedElements();
  document.querySelectorAll('[data-command]').forEach(button => {
    const values = elements.map(element => formatValue(element, button.dataset.command));
    if (selection?.collapsed && editor.contains(document.activeElement)) values.fill(document.queryCommandState(button.dataset.command));
    setButtonState(button, values);
  });
  setButtonState($('#quote'), elements.map(element => Boolean(element.closest('blockquote'))));
  const lists = elements.map(element => element.closest('ol,ul')?.tagName || '');
  $('#lists').innerHTML = icon(lists.length && lists.every(value => value === 'OL') ? 'numbered' : 'bullets');
  setButtonState($('#lists'), lists.map(Boolean));
  syncTextColor(elements);
}
function saveDraft() {
  try {
    localStorage.setItem(draftKey(), JSON.stringify({ html: textValue() || hasEditingBlock() ? sanitizeHTML(editor.innerHTML) : '', mentions: [...mentions], awaitingText: awaitingNextMessage }));
    $('#draft-status').textContent = files.length ? 'Texto salvo · anexos nesta sessão' : 'Rascunho salvo neste navegador';
  } catch { $('#draft-status').textContent = 'Rascunho apenas nesta sessão'; }
}
function hasEditingBlock() { return Boolean(editor.querySelector('.fold,blockquote,ul,ol')); }
function update(save = true) {
  if (awaitingNextMessage && textValue()) awaitingNextMessage = false;
  syncToolbarAvailability();
  if (awaitingNextMessage) syncToolbar();
  editor.dataset.empty = String(!textValue() && !hasEditingBlock());
  $('#send').disabled = sending || (!textValue() && !files.length);
  updateCounter();
  if (save) saveDraft();
}
function loadDraft() {
  editor.innerHTML = ''; mentions.clear(); selection = null; awaitingNextMessage = false;
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey()) || 'null');
    if (draft && typeof draft.html === 'string') {
      editor.innerHTML = sanitizeHTML(draft.html); mentions = new Map(Array.isArray(draft.mentions) ? draft.mentions : []);
      awaitingNextMessage = draft.awaitingText === true && !textValue() && !hasEditingBlock();
    }
  } catch {   }
  if (!textValue() && !hasEditingBlock()) editor.innerHTML = '';
  update(false);
}
function command(name, value = null) {
  if (sending || awaitingNextMessage && name !== 'insertText' && name !== 'insertHTML') return;
  quoteBreak = null;
  closePanels(); restore(); document.execCommand(name, false, value); remember(); update(); syncToolbar();
}
function caretAt(node, offset = 0) {
  const range = document.createRange(); range.setStart(node, offset); range.collapse(true);
  getSelection().removeAllRanges(); getSelection().addRange(range); remember();
}
function quoteRange() {
  const current = getSelection(); if (!current.rangeCount) return null;
  const range = current.getRangeAt(0), node = range.startContainer;
  const quote = (node.nodeType === 1 ? node : node.parentElement).closest('blockquote');
  return quote && editor.contains(quote) && quote.contains(range.endContainer) ? { range, quote } : null;
}
function lineHasText(line) { return Boolean(line.textContent.replace(/[\u200b\ufeff]/g, '').trim()); }
function quoteLine(quote, marker) {
  const fragment = document.createDocumentFragment(); let paragraph = null;
  for (const node of [...quote.childNodes]) {
    if (node.nodeType === 1 && node.matches('p,div,ul,ol,li,pre,h1,h2,h3,h4,h5,h6,blockquote')) {
      paragraph = null; fragment.append(node);
    } else {
      if (!paragraph) { paragraph = document.createElement('p'); fragment.append(paragraph); }
      if (node.nodeName === 'BR') {
        if (!lineHasText(paragraph)) paragraph.append(node);
        paragraph = null;
      } else paragraph.append(node);
    }
  }
  quote.replaceChildren(fragment);
  let line = marker; while (line.parentNode !== quote) line = line.parentNode;
  return line;
}
function unquoteLine(quote, line) {
  const fragment = document.createDocumentFragment(), before = quote.cloneNode(false), after = quote.cloneNode(false);
  before.removeAttribute('id'); after.removeAttribute('id');
  while (quote.firstChild && quote.firstChild !== line) before.append(quote.firstChild);
  while (line.nextSibling) after.append(line.nextSibling);
  const plain = document.createElement('p'); while (line.firstChild) plain.append(line.firstChild);
  if (!lineHasText(plain)) plain.replaceChildren(document.createElement('br'));
  if (before.hasChildNodes()) fragment.append(before);
  fragment.append(plain);
  if (after.hasChildNodes()) fragment.append(after);
  quote.replaceWith(fragment);
  const outer = plain.parentElement.closest('blockquote');
  if (outer && editor.contains(outer)) {
    let wrapper = plain; while (wrapper.parentElement !== outer) wrapper = wrapper.parentElement;
    unquoteLine(outer, wrapper); return;
  }
  quoteBreak = null; caretAt(plain); update(); syncToolbar();
}
function quoteLineBreak(event) {
  const context = quoteRange(); if (!context) { quoteBreak = null; return false; }
  event.preventDefault();
  const { quote, range } = context; const previous = quoteBreak;
  range.deleteContents();
  const marker = element('span'); marker.dataset.editorUi = ''; range.insertNode(marker);
  const line = quoteLine(quote, marker);
  if (previous?.quote === quote && previous.line === line) {
    marker.remove(); unquoteLine(quote, line); return true;
  }
  const tailRange = document.createRange(); tailRange.selectNodeContents(line); tailRange.setStartAfter(marker);
  const next = document.createElement('p'); next.append(tailRange.extractContents()); marker.remove();
  if (!lineHasText(line)) line.replaceChildren(document.createElement('br'));
  if (!lineHasText(next)) next.replaceChildren(document.createElement('br'));
  line.after(next); caretAt(next);
  quoteBreak = { quote, line: next }; update(); syncToolbar(); return true;
}
function quoteBackspace(event) {
  const context = quoteRange(); if (!context || !context.range.collapsed) return false;
  const { quote, range } = context;
  const marker = element('span'); marker.dataset.editorUi = ''; range.insertNode(marker);
  const line = quoteLine(quote, marker); const empty = !lineHasText(line);
  const caret = document.createRange(); caret.setStartBefore(marker); caret.collapse(true); marker.remove();
  getSelection().removeAllRanges(); getSelection().addRange(caret); remember();
  if (!empty) return false;
  event.preventDefault(); unquoteLine(quote, line); return true;
}
editor.addEventListener('pointerdown', () => { quoteBreak = null; });
document.addEventListener('selectionchange', () => { if (editor.contains(getSelection().anchorNode)) { remember(); syncToolbar(); } });
composer.addEventListener('pointerdown', event => {
  if (event.target.closest('button')) { remember(); if (editor.contains(document.activeElement)) event.preventDefault(); }
});
document.querySelectorAll('[data-command]').forEach(button => button.addEventListener('click', () => command(button.dataset.command)));
$('#quote').onclick = () => {
  restore();
  if (quoteRange()) command('outdent');
  else command('formatBlock', 'blockquote');
};
editor.addEventListener('input', event => {
  quoteBreak = null;
  if (!textValue() && !hasEditingBlock() && (event.inputType?.startsWith('delete') || event.inputType === 'insertText')) { editor.innerHTML = ''; selection = null; }
  remember(); update(); syncToolbar();
});
editor.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (awaitingNextMessage && (event.ctrlKey || event.metaKey) && ['b','i','u'].includes(event.key.toLowerCase())) {
    event.preventDefault(); return;
  }
  const shiftEnter = event.key === 'Enter' && event.shiftKey;
  if (!shiftEnter && event.key !== 'Shift') quoteBreak = null;
  if (shiftEnter && quoteLineBreak(event)) return;
  if (event.key === 'Backspace' && quoteBackspace(event)) return;
  if (event.target.closest('.fold-title') && event.key === 'Enter') {
    event.preventDefault(); event.target.closest('.fold').querySelector('.fold-body').focus(); return;
  }
  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); }
});
editor.addEventListener('paste', event => {
  event.preventDefault();
  const incoming = [...event.clipboardData.files];
  if (incoming.length) { addFiles(incoming); return; }
  const plainText = event.clipboardData.getData('text/plain') || '';
  const trimmed = plainText.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    try {
      addLinkAttachment(trimmed);
      return;
    } catch {}
  }
  // Insere texto limpo sem duplicar espaçamentos nem importar quebras de parágrafo HTML indesejadas
  command('insertText', plainText);
});
editor.addEventListener('beforeinput', event => {
  if (awaitingNextMessage && event.inputType.startsWith('format')) event.preventDefault();
});

function closePanels(focus = false) {
  const opened = document.querySelector('button[aria-expanded="true"][aria-controls$="-panel"]');
  document.querySelectorAll('.panel').forEach(panel => { panel.hidden = true; });
  ['lists', 'mention', 'color'].forEach(id => $(`#${id}`).setAttribute('aria-expanded', 'false'));
  if (focus) opened?.focus();
}
function togglePanel(id) {
  const panel = $(`#${id}-panel`); const opening = panel.hidden;
  closePanels(); window.colorPicker.close(false);
  if (!opening) return;
  panel.hidden = false; $(`#${id}`).setAttribute('aria-expanded', 'true');
  if (id === 'color') {
    positionColorPanel(); requestAnimationFrame(positionColorPanel);
    syncTextColor(selectedElements());
  }
  panel.querySelector('input,button')?.focus();
}
function positionColorPanel() {
  const panel = $('#color-panel'); if (panel.hidden) return;
  const trigger = $('#color').getBoundingClientRect(), box = composer.getBoundingClientRect();
  panel.style.left = Math.max(0, Math.min(trigger.left - box.left, composer.clientWidth - panel.offsetWidth - 8)) + 'px';
  panel.style.bottom = box.bottom - trigger.top + 8 + 'px';
}
window.addEventListener('resize', positionColorPanel);
['lists', 'mention', 'color'].forEach(id => { $(`#${id}`).onclick = () => { remember(); if (id === 'mention') { $('#member-search').value = ''; renderMembers(); } togglePanel(id); }; });
document.addEventListener('pointerdown', event => { if (!event.target.closest('.panel, .color-picker, #lists, #mention, #color')) closePanels(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closePanels(true); });
document.querySelectorAll('.panel').forEach(panel => panel.addEventListener('keydown', event => {
  if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(event.key) || event.target.tagName === 'INPUT') return;
  const buttons = [...panel.querySelectorAll('button')]; const current = buttons.indexOf(document.activeElement);
  const direction = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
  event.preventDefault(); buttons[(current + direction + buttons.length) % buttons.length]?.focus();
}));
function renderMembers() {
  const list = $('#member-list'); list.replaceChildren();
  const query = $('#member-search').value.toLocaleLowerCase('pt-BR');
  members.filter(member => member.name.toLocaleLowerCase('pt-BR').includes(query)).forEach(member => {
    const button = document.createElement('button'); button.className = 'member-option';
    const avatar = document.createElement('span'); avatar.className = 'member-avatar'; avatar.textContent = member.name.slice(0, 2).toUpperCase();
    button.append(avatar, document.createTextNode(member.name));
    button.onclick = () => { mentions.set(member.id, member.name); command('insertText', `@${member.name} `); closePanels(); };
    list.append(button);
  });
  if (!list.childElementCount) { const empty = document.createElement('p'); empty.className = 'panel-note'; empty.textContent = 'Nenhum membro encontrado.'; list.append(empty); }
}
$('#member-search').addEventListener('input', renderMembers);
const textColors = [['Branco','#FFFFFF'],['Cinza','#9CA3AF'],['Verde','#4CAF78'],['Azul','#529CCA'],['Amarelo','#E5C84B'],['Laranja','#F29D49'],['Vermelho','#E06464'],['Roxo','#7A52FF']];
textColors.forEach(([name, color]) => {
  const swatch = element('button', 'color-swatch'); swatch.type = 'button';
  swatch.setAttribute('aria-label', name); swatch.setAttribute('aria-pressed', 'false'); swatch.title = name;
  swatch.dataset.color = color; swatch.dataset.rgb = 'rgb(' + color.slice(1).match(/../g).map(value => parseInt(value, 16)).join(', ') + ')';
  swatch.style.backgroundColor = color; swatch.onclick = () => command('foreColor', color);
  $('#swatches').append(swatch);
});
$('#custom-color').onclick = () => {
  remember();
  const element = selectedElements()[0] || editor;
  const start = rgbToHex(getComputedStyle(element).color) || '#7A52FF';
  window.colorPicker.open($('#custom-color'), start, color => command('foreColor', color));
};
$('#default-color').onclick = () => {
  if (sending) return;
  closePanels(); restore();
  const range = getSelection().getRangeAt(0);
  if (range.collapsed) {
    const span = element('span'); span.dataset.defaultColor = ''; span.style.color = 'var(--text)'; span.textContent = '\u200b';
    range.insertNode(span); range.setStart(span.firstChild, 1); range.collapse(true);
    getSelection().removeAllRanges(); getSelection().addRange(range);
  } else {
    const styled = document.queryCommandState('styleWithCSS');
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('foreColor', false, 'rgb(1, 2, 3)');
    const recolored = getSelection().getRangeAt(0);
    editor.querySelectorAll('[style],[color]').forEach(node => {
      if (recolored.intersectsNode(node) && (node.style.color === 'rgb(1, 2, 3)' || node.getAttribute('color') === '#010203')) {
        node.removeAttribute('color'); node.dataset.defaultColor = ''; node.style.color = 'var(--text)';
      }
    });
    document.execCommand('styleWithCSS', false, styled);
  }
  remember(); update(); syncToolbar();
};

function openCodeDialog() {
  remember(); closePanels();
  $('#insert-form').reset(); $('#dialog-error').textContent = '';
  $('#insert-dialog').showModal(); $('#code-text').focus();
}
$('#code').onclick = openCodeDialog;
document.querySelectorAll('[data-close]').forEach(button => {
  button.onclick = () => {
    const dlg = button.closest('dialog');
    if (dlg) dlg.close();
    else $('#insert-dialog').close();
    restore();
  };
});
$('#insert-dialog').addEventListener('cancel', () => { setTimeout(restore, 0); });
$('#insert-form').addEventListener('submit', event => {
  event.preventDefault();
  const html = `<pre><code>${escapeHTML($('#code-text').value)}</code></pre><p><br></p>`;
  $('#insert-dialog').close(); command('insertHTML', html);
});

function makeFold(editable = true, collapsed = false) {
  const fold = element('section', 'fold'); fold.contentEditable = 'false';
  const head = element('div', 'fold-head');
  const toggle = element('button', 'fold-toggle'); toggle.type = 'button';
  syncFoldToggle(toggle, collapsed);
  const title = element('div', 'fold-title'); title.contentEditable = String(editable);
  title.setAttribute('aria-label', 'Título do bloco');
  const body = element('div', 'fold-body'); body.contentEditable = String(editable); body.hidden = collapsed;
  if (editable) {
    title.setAttribute('role', 'textbox'); body.setAttribute('role', 'textbox');
    body.setAttribute('aria-label', 'Texto do bloco'); body.setAttribute('aria-multiline', 'true');
  }
  head.append(toggle, title);
  if (editable) {
    const remove = element('button', 'fold-delete', '×'); remove.type = 'button';
    remove.setAttribute('aria-label', 'Remover bloco retrátil'); head.append(remove);
  }
  fold.append(head, body); return fold;
}
function syncFoldToggle(toggle, collapsed) {
  toggle.innerHTML = icon(collapsed ? 'chevronDown' : 'chevronUp');
  toggle.setAttribute('aria-expanded', String(!collapsed));
  toggle.setAttribute('aria-label', collapsed ? 'Expandir bloco' : 'Recolher bloco');
}
$('#collapse').onclick = () => {
  if (sending) return;
  const fold = makeFold(); const marker = `fold-${crypto.randomUUID()}`; fold.id = marker;
  fold.querySelector('.fold-body').innerHTML = '<p><br></p>';
  command('insertHTML', `${fold.outerHTML}<p><br></p>`);
  const inserted = document.getElementById(marker); inserted?.removeAttribute('id');
  inserted?.querySelector('.fold-title').focus(); remember(); update();
};
document.addEventListener('click', event => {
  const target = event.target.closest('.fold-toggle,.fold-delete');
  if (!target || !target.closest('#editor,#messages')) return;
  const fold = target.closest('.fold'); const editable = editor.contains(fold);
  if (editable && sending) return;
  if (target.classList.contains('fold-delete')) fold.remove();
  else {
    const body = fold.querySelector(':scope > .fold-body'); body.hidden = !body.hidden;
    syncFoldToggle(target, body.hidden);
  }
  if (editable) { selection = null; update(); syncToolbar(); }
});

function newObjectURL(file) { const url = URL.createObjectURL(file); objectURLs.add(url); return url; }
function revoke(url) { URL.revokeObjectURL(url); objectURLs.delete(url); }
function sizeLabel(size) { return size < 1024 * 1024 ? `${Math.max(1, Math.ceil(size / 1024))} KB` : `${(size / (1024 * 1024)).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`; }
const maxFiles = 5;
function extensionLabel(file) {
  const parts = file.name.split('.');
  return parts.length > 1 && parts.at(-1) ? parts.at(-1).slice(0, 4).toUpperCase() : 'ARQ';
}
function isImage(file) { return imageTypes.has(file.type); }
function isText(file) { return file.size <= 1024 * 1024 && (file.type.startsWith('text/') || /\.(txt|md|json|csv|log|js|ts|css|html|xml|yml|yaml)$/i.test(file.name)); }
function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
function toolButton(name, label, className) { const button = element('button', `attachment-tool ${className}`); button.type = 'button'; button.innerHTML = icon(name); button.setAttribute('aria-label', label); button.title = label; return button; }
function typeIcon(file) {
  if (file && file.embed) {
    const badge = element('span', file.embed.kind === 'video' ? 'type-icon is-video' : 'type-icon is-site');
    badge.innerHTML = icon(file.embed.kind === 'video' ? 'video' : 'link');
    return badge;
  }
  const badge = element('span', isImage(file) ? 'type-icon is-image' : 'type-icon');
  badge.innerHTML = icon(isImage(file) ? 'image' : 'file');
  if (!isImage(file)) badge.append(element('b', '', extensionLabel(file)));
  return badge;
}
function filePreview(item) {
  const thumbSrc = item.previewUrl || (item.file && item.file.embed && item.file.embed.thumbnail) || (isImage(item.file) ? item.url : null);
  if (thumbSrc) {
    const image = element('img', 'attachment-thumb');
    image.src = thumbSrc;
    image.alt = (item.file && item.file.name) || '';
    image.onerror = () => {
      // Se falhar o carregamento da imagem remota, substitui por ícone vetorial limpo
      const fallback = element('span', 'file-preview');
      fallback.innerHTML = icon(item.file && item.file.embed && item.file.embed.kind === 'video' ? 'video' : 'link');
      if (image.parentElement) image.replaceWith(fallback);
    };
    return image;
  }
  const preview = element('span', 'file-preview'); preview.innerHTML = icon('file');
  preview.append(element('span', 'file-badge', extensionLabel(item.file)));
  return preview;
}
async function openPreview(item) {
  if (isImage(item.file)) {
    if (!sending && window.chatImageEditor) await window.chatImageEditor.open({
      src: item.originalURL || item.url, name: item.file.name, annotations: item.annotations,
      onSave: result => saveEditedImage(item, result),
    });
    return;
  }
  const body = $('#preview-body'); body.replaceChildren();
  $('#preview-title').textContent = item.file.name; $('#preview-size').textContent = sizeLabel(item.file.size);
  $('#preview-download').href = item.url; $('#preview-download').download = item.file.name;
  const { file } = item;
  if (file.type === 'application/pdf') { const frame = element('iframe'); frame.src = item.url; frame.title = file.name; body.append(frame); }
  else if (file.type.startsWith('video/')) { const video = element('video'); video.src = item.url; video.controls = true; body.append(video); }
  else if (file.type.startsWith('audio/')) { const audio = element('audio'); audio.src = item.url; audio.controls = true; body.append(audio); }
  else if (isText(file)) { const pre = element('pre', 'preview-text', 'Carregando…'); body.append(pre); file.text().then(text => { pre.textContent = text; }).catch(() => { pre.textContent = 'Não foi possível ler este arquivo.'; }); }
  else {
    const empty = element('div', 'preview-empty'); empty.append(filePreview(item), element('p', '', 'A prévia não está disponível para este tipo de arquivo.'));
    body.append(empty);
  }
  $('#preview-dialog').showModal();
}
function closePreview() { const dialog = $('#preview-dialog'); dialog.close(); $('#preview-body').replaceChildren(); }
$('#preview-close').onclick = closePreview;
$('#preview-dialog').addEventListener('click', event => { if (event.target === $('#preview-dialog')) closePreview(); });
$('#preview-dialog').addEventListener('close', () => { $('#preview-body').replaceChildren(); });
function saveEditedImage(item, { blob, annotations }) {
  if (blob.size > 10 * 1024 * 1024) throw new Error('A imagem editada excede o limite de 10 MB. Reduza as marcações ou use uma imagem menor.');
  const previousURL = item.url;
  item.originalURL ||= item.url;
  const name = item.file.name.replace(/\.[^.]+$/, '') + '.png';
  item.file = new File([blob], name, { type: 'image/png', lastModified: Date.now() });
  item.url = newObjectURL(item.file); item.annotations = annotations;
  document.querySelectorAll('.message-files img').forEach(image => {
    if (image.src === previousURL) { image.src = item.url; image.alt = name; image.closest('a').href = item.url; }
  });
  if (previousURL !== item.originalURL) revoke(previousURL);
  renderAttachments(); update(); notify('Marcações salvas na imagem.');
}
document.addEventListener('chat:image-error', () => notify('Não foi possível abrir esta imagem. Verifique o arquivo e tente novamente.', true));
function releaseItem(item) { revoke(item.url); if (item.originalURL && item.originalURL !== item.url) revoke(item.originalURL); }
function renderAttachments() {
  const list = $('#attachments'); list.replaceChildren(); list.hidden = !files.length;
  if (!files.length) return;
  const add = element('button', 'attachment-drop'); add.type = 'button'; add.disabled = files.length >= maxFiles;
  add.innerHTML = icon('upload');
  add.append(element('strong', '', files.length >= maxFiles ? 'Limite atingido' : 'Adicionar link'), element('small', '', files.length >= maxFiles ? `Até ${maxFiles} arquivos por mensagem` : 'Inserir link HTTP/HTTPS'));
  add.onclick = () => openAttachDialog();
  list.append(add);
  files.forEach((item, index) => {
    const card = element('div', 'attachment-card'); card.setAttribute('role', 'group'); card.setAttribute('aria-label', item.file.name);
    if (item.spoiler) card.classList.add('is-spoiler');
    const top = element('div', 'attachment-top');
    const spoiler = toolButton('eye', 'Marcar spoiler', 'spoiler');
    if (item.spoiler) spoiler.classList.add('spoiler-active');
    spoiler.setAttribute('aria-pressed', String(Boolean(item.spoiler)));
    spoiler.onclick = () => {
      item.spoiler = !item.spoiler;
      spoiler.classList.toggle('spoiler-active', item.spoiler);
      spoiler.setAttribute('aria-pressed', String(item.spoiler));
      card.classList.toggle('is-spoiler', item.spoiler);
      update();
    };
    const remove = toolButton('trash', `Remover ${item.file.name}`, 'remove');
    remove.onclick = () => {
      releaseItem(item); files = files.filter(file => file !== item); renderAttachments(); update();
      const next = $('#attachments').querySelectorAll('.attachment-tool.remove')[Math.min(index, files.length - 1)];
      (next || $('#attach')).focus();
    };
    let preview = filePreview(item);
    if (isImage(item.file)) {
      const open = element('button', 'attachment-image'); open.type = 'button';
      open.setAttribute('aria-label', `Editar imagem ${item.file.name}`); open.append(preview);
      open.onclick = () => openPreview(item); preview = open;
    } else {
      const wrap = element('div', 'attachment-image-static');
      wrap.append(preview);
      preview = wrap;
    }
    top.append(spoiler, preview, remove);
    const info = element('div', 'attachment-info'); const text = element('span', 'attachment-text');
    const label = item.file && item.file.embed ? (item.file.embed.kind === 'video' ? 'Vídeo' : 'Site') : (isImage(item.file) ? 'Imagem' : sizeLabel(item.file.size));
    text.append(element('span', 'attachment-name', item.file.name), element('small', '', label));
    info.append(typeIcon(item.file), text);
    card.append(top, info); list.append(card);
  });
}
function addFiles(incoming) {
  if (sending) return;
  const rejected = [];
  for (const file of incoming) {
    if (files.length >= 5 || file.size > 10 * 1024 * 1024) { rejected.push(file.name); continue; }
    files.push({ file, url: newObjectURL(file) });
  }
  renderAttachments(); update();
  notify(rejected.length ? `Não foi possível anexar: ${rejected.join(', ')}. Limite de 5 arquivos, com até 10 MB cada.` : 'Anexos adicionados. Eles ficam disponíveis durante esta sessão.', rejected.length > 0);
}

function parseLinkEmbed(urlStr) {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
      let videoId = '';
      if (host === 'youtu.be') videoId = u.pathname.slice(1).split(/[?#&]/)[0];
      else if (u.pathname === '/watch') videoId = u.searchParams.get('v') || '';
      else if (u.pathname.startsWith('/embed/') || u.pathname.startsWith('/shorts/')) videoId = u.pathname.split('/')[2] || '';
      return {
        kind: 'video',
        siteName: 'YouTube',
        title: videoId ? ('Vídeo do YouTube (' + videoId + ')') : 'Vídeo do YouTube',
        description: 'Assista no YouTube.',
        thumbnail: videoId ? ('https://img.youtube.com/vi/' + videoId + '/hqdefault.jpg') : '',
        url: u.href,
        className: 'link-preview-card--youtube'
      };
    }
    if (host === 'github.com') {
      const parts = u.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
      let title = 'GitHub';
      let description = 'Explore projetos e código aberto no GitHub.';
      let image = '';
      if (parts.length >= 2) {
        const repo = parts[0] + '/' + parts[1];
        title = repo + (parts.length > 2 ? (' · ' + parts.slice(2).join('/')) : '');
        description = 'Repositório ' + repo + ' no GitHub. Código-fonte, commits e colaboração.';
        image = 'https://opengraph.githubassets.com/1/' + repo;
      } else if (parts.length === 1) {
        title = parts[0] + ' · GitHub';
        description = 'Perfil de ' + parts[0] + ' no GitHub.';
        image = 'https://github.com/' + parts[0] + '.png';
      }
      return {
        kind: 'site',
        siteName: 'GitHub',
        title,
        description,
        thumbnail: image,
        url: u.href,
        className: 'link-preview-card--github'
      };
    }
    const cleanPath = u.pathname !== '/' ? u.pathname.replace(/\/+$/, '') : '';
    const namePart = cleanPath ? cleanPath.split('/').pop().replace(/[-_]/g, ' ') : host;
    const title = namePart ? (namePart.charAt(0).toUpperCase() + namePart.slice(1) + ' — ' + host) : host;
    return {
      kind: 'site',
      siteName: host,
      title,
      description: 'Acesse ' + host + ' para conferir o conteúdo completo.',
      thumbnail: '',
      url: u.href,
      className: 'link-preview-card--web'
    };
  } catch {
    return null;
  }
}

function addLinkAttachment(rawUrl) {
  if (sending || files.length >= maxFiles) return;
  const trimmed = (rawUrl || '').trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    throw new Error('Por enquanto só aceitamos links HTTP/HTTPS.');
  }
  const safe = safeURL(trimmed);
  if (!safe || (!safe.startsWith('http://') && !safe.startsWith('https://'))) {
    throw new Error('Por enquanto só aceitamos links HTTP/HTTPS.');
  }
  const isImg = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)($|\?)/i.test(safe);
  const embed = isImg ? null : parseLinkEmbed(safe);
  const pathname = new URL(safe).pathname.replace(/\/+$/, '');
  const filename = pathname.split('/').pop()?.split('?')[0] || (isImg ? 'imagem.png' : new URL(safe).hostname);
  const fileObj = {
    name: isImg ? filename : ((embed && embed.title) || filename),
    size: 0,
    type: isImg ? 'image/png' : (embed && embed.kind === 'video' ? 'video/mp4' : 'text/html'),
    embed,
    isLink: true
  };
  files.push({
    file: fileObj,
    url: safe,
    spoiler: false,
    isLink: true
  });
  renderAttachments();
  update();
  notify('Link adicionado aos anexos.');
}

function openAttachDialog() {
  closePanels();
  $('#attach-url').value = '';
  $('#attach-dialog-error').textContent = '';
  $('#attach-dialog').showModal();
  $('#attach-url').focus();
}

$('#attach').onclick = () => openAttachDialog();
$('#attach-dialog')?.addEventListener('click', event => {
  if (event.target === $('#attach-dialog')) $('#attach-dialog').close();
});
$('#attach-form')?.addEventListener('submit', event => {
  event.preventDefault();
  try {
    addLinkAttachment($('#attach-url').value);
    $('#attach-dialog').close();
  } catch (err) {
    $('#attach-dialog-error').textContent = err.message;
  }
});

$('#file-input').onchange = event => {
  const incoming = [...event.target.files];
  addFiles(incoming);
  event.target.value = '';
};
composer.addEventListener('dragover', event => { event.preventDefault(); if ([...event.dataTransfer.types].includes('Files')) composer.classList.add('dragging'); });
composer.addEventListener('dragleave', event => { if (!composer.contains(event.relatedTarget)) composer.classList.remove('dragging'); });
composer.addEventListener('drop', event => { event.preventDefault(); composer.classList.remove('dragging'); if (event.dataTransfer.files.length) addFiles([...event.dataTransfer.files]); });

function renderMessageAttachments(attachments) {
  if (attachments.length) {
    const group = document.createElement('div'); group.className = 'message-files';
    attachments.forEach(item => {
      if (item.file && item.file.embed) return;
      const isImg = imageTypes.has(item.file ? item.file.type : '') || (item.file && /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)($|\?)/i.test(item.file.name || ''));
      if (isImg) {
        const link = document.createElement('a'); link.href = item.url;
        link.className = 'attachment attachment-image-link';
        const image = document.createElement('img'); image.className = 'chat-image'; image.src = item.url; image.alt = (item.file && item.file.name) || '';
        link.append(image);
        link.setAttribute('aria-label', 'Imagem ' + ((item.file && item.file.name) || ''));
        link.onclick = event => {
          event.preventDefault();
          if (window.chatImageEditor) {
            window.chatImageEditor.open({
              src: item.url,
              name: (item.file && item.file.name) || 'Imagem',
              readOnly: true
            });
          }
        };
        group.append(link);
      } else {
        const link = document.createElement('a'); link.href = item.url; link.className = 'attachment attachment-file';
        link.target = '_blank'; link.rel = 'noopener noreferrer';
        if (!item.isLink && item.file && item.file.name) link.download = item.file.name;
        link.textContent = ((item.file && item.file.name) || 'Link') + (item.file && item.file.size ? ' · ' + sizeLabel(item.file.size) : '');
        group.append(link);
      }
    });
    return group.hasChildNodes() ? group : null;
  }
  return null;
}

function formatMentionsInHTML(html) {
  if (!html) return '';
  return html.replace(/@([A-Za-z0-9_À-ÿ-]+)/gu, (match, username) => {
    return '<span class="mention-tag" data-mention="' + username + '">@' + username + '</span>';
  });
}

const messageHistory = new MessageList($('#messages'), {
  renderContent(message) {
    const content = element('div', 'rich-text');
    const raw = message.html ? sanitizeHTML(message.html, false) : escapeHTML(message.text || '');
    content.innerHTML = formatMentionsInHTML(raw);
    return content;
  },
  renderAttachments(message) { return renderMessageAttachments(message.attachments || []); },
});
function renderMessage(payload, attachments) {
  messageHistory.append([{ ...payload, author: { id: 'local-user', name: 'Você', initials: 'VC' }, attachments }], { scrollToBottom: true });
}
function setSending(value) {
  sending = value; editor.contentEditable = String(!value); composer.setAttribute('aria-busy', String(value));
  composer.querySelectorAll('button').forEach(button => { button.disabled = value; });
  $('#emoji').disabled = true;
  editor.querySelectorAll('.fold-title,.fold-body').forEach(field => { field.contentEditable = String(!value); });
  if (!value) renderAttachments();
  update(false);
}
function resetSentMessageFormatting() {
  quoteBreak = null; selection = null;
  const paragraph = document.createElement('p'); paragraph.append(document.createElement('br'));
  editor.replaceChildren(paragraph); editor.focus(); caretAt(paragraph);
  document.execCommand('removeFormat', false, null);
  editor.replaceChildren(); caretAt(editor); selection = null;
  syncToolbar(); update(false);
}
async function send() {
  if (sending || (!textValue() && !files.length)) return;
  closePanels(); window.colorPicker.close(false);
  const payload = { id: crypto.randomUUID(), channel, html: sanitizeHTML(editor.innerHTML, false), text: messageText().trim(), files: files.map(item => item.file), mentions: [...mentions].filter(([, name]) => editor.textContent.includes(`@${name}`)).map(([id, name]) => ({ id, name })), createdAt: new Date().toISOString() };
  setSending(true);
  let sent = false;
  try {
    if (sendHandler) await sendHandler(payload);
    else renderMessage(payload, files);
    if (sendHandler) files.forEach(releaseItem);
    awaitingNextMessage = true; sent = true;
    editor.innerHTML = ''; selection = null; files = []; mentions.clear(); renderAttachments(); saveDraft();
    document.dispatchEvent(new CustomEvent('chat:send', { detail: payload }));
    notify(sendHandler ? 'Mensagem enviada.' : 'Mensagem adicionada à prévia local.');
  } catch { notify('Não foi possível enviar. Sua mensagem e seus anexos foram mantidos. Tente novamente.', true); }
  finally { setSending(false); if (sent) resetSentMessageFormatting(); else editor.focus(); }
}
$('#send').onclick = send;
$('#theme').onclick = () => {
  const light = document.body.classList.toggle('light');
  $('#theme').setAttribute('aria-label', light ? 'Ativar tema escuro' : 'Ativar tema claro');
  try { localStorage.setItem('tottem-chat-theme', light ? 'light' : 'dark'); } catch {   }
  syncToolbar();
};
try { if (localStorage.getItem('tottem-chat-theme') === 'light') document.body.classList.add('light'); } catch {   }
window.addEventListener('beforeunload', event => { if (files.length || sending) { event.preventDefault(); event.returnValue = ''; } });
window.addEventListener('pagehide', event => { if (!event.persisted) objectURLs.forEach(url => URL.revokeObjectURL(url)); });
window.chatComposer = Object.freeze({
  setMessages(messages, options) { messageHistory.replace(messages, options); },
  prependMessages(messages, options) { messageHistory.prepend(messages, options); },
  appendMessage(message) { messageHistory.append([message]); },
  setSendHandler(handler) { if (handler !== null && typeof handler !== 'function') throw new TypeError('O envio deve ser uma função ou null.'); sendHandler = handler; },
  setMembers(value) { members = value.filter(member => typeof member.id === 'string' && typeof member.name === 'string'); $('#mention-panel .panel-note').hidden = true; renderMembers(); },
  setChannel(value) {
    if (sending || files.length) throw new Error('Envie ou remova os anexos antes de trocar de canal.');
    const next = String(value).trim().replace(/^#/, ''); if (!next) throw new Error('Informe um canal.');
    saveDraft(); channel = next; messageHistory.clear();
    $('.channel-heading h1').textContent = channel; editor.dataset.placeholder = `Conversar em #${channel}`; editor.setAttribute('aria-label', `Mensagem em ${channel}`); loadDraft();
  },
  focus() { editor.focus(); },
});
loadDraft();


// Delegação de clique para imagens no chat (tanto anexos quanto cards/conteúdo)
document.addEventListener('click', event => {
  const target = event.target;
  // Se for imagem dentro do histórico de mensagens (#messages), ignorando cards de links e vídeos
  if (target && target.tagName === 'IMG' && target.closest('#messages') && !target.closest('.link-preview-card, .link-previews')) {
    const src = target.currentSrc || target.src;
    if (src) {
      event.preventDefault();
      event.stopPropagation();
      if (window.chatImageEditor) {
        window.chatImageEditor.open({
          src,
          name: target.alt || 'Visualização da imagem',
          readOnly: true
        });
      }
    }
  }
}, true);
