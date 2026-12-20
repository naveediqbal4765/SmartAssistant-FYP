// Module: Adaptive Assistance | Multi-modal screen reading engine
// Audio (speech) + visual (highlight & captions) + haptic (vibration) output.
import { cancelSpeech, speak, vibrate } from '../core/speech';

const READABLE_SELECTOR = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'li', 'label', 'th', 'td', 'figcaption', 'blockquote', 'dt', 'dd',
  'button', 'a[href]', '[role="button"]', '[role="heading"]', '[role="alert"]',
  'img[alt]', '[data-read]'
].join(',');

const IGNORE_SELECTOR = '[data-reader-ignore], [aria-hidden="true"], script, style, noscript';
const MAX_BLOCK_CHARS = 450;

let options = {
  rate: 0.95,
  pitch: 1,
  voiceURI: '',
  lang: 'en-US',
  highlight: true,
  haptics: true,
  reduceMotion: false
};

let queue = [];
let index = -1;
let runId = 0;
let currentEl = null;
let onBlockRead = null;

let state = { status: 'idle', caption: '', index: -1, total: 0, source: '' };
const listeners = new Set();

const setState = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};

export const readerStore = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot() {
    return state;
  }
};

export const configureReader = (next = {}) => {
  options = { ...options, ...next };
};

export const setReaderBlockListener = (fn) => {
  onBlockRead = fn;
};

const isVisible = (el) => {
  if (!el.getClientRects().length) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) !== 0;
};

const describeElement = (el) => {
  const tag = el.tagName.toLowerCase();
  const role = el.getAttribute('role');
  const aria = el.getAttribute('aria-label');
  const raw = tag === 'img'
    ? el.getAttribute('alt')
    : (el.getAttribute('data-read') || aria || el.innerText || el.textContent || '');
  const text = String(raw).replace(/\s+/g, ' ').trim().slice(0, MAX_BLOCK_CHARS);
  if (!text) return '';

  if (tag === 'button' || role === 'button') {
    const state = el.disabled ? ', unavailable' : '';
    return `Button: ${text}${state}`;
  }
  if (tag === 'a') return `Link: ${text}`;
  if (/^h[1-6]$/.test(tag) || role === 'heading') return `Heading: ${text}`;
  if (tag === 'img') return `Image: ${text}`;
  if (role === 'alert') return `Alert: ${text}`;
  return text;
};

export const describeForReading = describeElement;

export const collectReadableBlocks = (root) => {
  const scope = root || document.querySelector('main') || document.body;
  const accepted = [];

  scope.querySelectorAll(READABLE_SELECTOR).forEach((el) => {
    if (el.closest(IGNORE_SELECTOR)) return;
    if (accepted.some((parent) => parent.contains(el))) return;
    if (!isVisible(el)) return;
    const text = describeElement(el);
    if (!text) return;
    accepted.push(el);
  });

  return accepted.map((el) => ({ el, text: describeElement(el) }));
};

const clearHighlight = () => {
  if (currentEl) currentEl.classList.remove('aa-reading-highlight');
  currentEl = null;
};

const highlight = (el) => {
  clearHighlight();
  if (!el || !options.highlight) return;
  currentEl = el;
  el.classList.add('aa-reading-highlight');
  const rect = el.getBoundingClientRect();
  const outOfView = rect.top < 90 || rect.bottom > window.innerHeight - 40;
  if (outOfView) {
    el.scrollIntoView({ block: 'center', behavior: options.reduceMotion ? 'auto' : 'smooth' });
  }
};

const playFrom = async (startIndex) => {
  const myRun = ++runId;
  for (let i = startIndex; i < queue.length; i += 1) {
    if (myRun !== runId) return;
    index = i;
    const block = queue[i];
    highlight(block.el);
    setState({ status: 'reading', caption: block.text, index: i, total: queue.length });
    if (options.haptics) vibrate(25);
    onBlockRead?.(block);
    await speak(block.text, {
      rate: options.rate,
      pitch: options.pitch,
      voiceURI: options.voiceURI,
      lang: options.lang
    });
  }

  if (myRun === runId) {
    clearHighlight();
    setState({ status: 'idle', caption: '', index: -1, total: 0, source: '' });
  }
};

export const readBlocks = (blocks, source = 'page') => {
  queue = blocks.filter((block) => block?.text);
  if (!queue.length) {
    setState({ status: 'idle', caption: 'Nothing to read here.', index: -1, total: 0, source });
    speak('There is nothing to read here.', options);
    return 0;
  }
  setState({ source });
  playFrom(0);
  return queue.length;
};

export const readPage = (root) => readBlocks(collectReadableBlocks(root), 'page');

export const readElement = (el) => {
  if (!el) return 0;
  const text = describeElement(el);
  return readBlocks([{ el, text }], 'element');
};

export const readText = (text) => readBlocks([{ el: null, text: String(text || '') }], 'text');

export const readSelection = () => {
  const text = window.getSelection?.()?.toString().trim();
  if (!text) return 0;
  return readText(text);
};

export const pauseReading = () => {
  if (state.status !== 'reading') return;
  runId += 1;
  cancelSpeech();
  setState({ status: 'paused' });
};

export const resumeReading = () => {
  if (state.status !== 'paused' || index < 0) return;
  playFrom(index);
};

export const nextBlock = () => {
  if (!queue.length) return;
  cancelSpeech();
  playFrom(Math.min(index + 1, queue.length - 1));
};

export const previousBlock = () => {
  if (!queue.length) return;
  cancelSpeech();
  playFrom(Math.max(index - 1, 0));
};

export const stopReading = () => {
  runId += 1;
  cancelSpeech();
  clearHighlight();
  queue = [];
  index = -1;
  setState({ status: 'idle', caption: '', index: -1, total: 0, source: '' });
};
