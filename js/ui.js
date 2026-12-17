// Décote: small UI helpers (element builder, icons, bottom sheet, toast, money fields).
export const $ = (id) => document.getElementById(id);

/** Tiny element builder: h('div', { class: 'x', onclick }, kids…). */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') el.style.cssText = v; // the CSP blocks style attributes, not the CSSOM
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
export function icon(name, cls = 'i') {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(NS, 'use'); use.setAttribute('href', '#i-' + name); svg.append(use);
  return svg;
}
export const glyph = (name) => h('span', { class: 'glyph' }, icon(name));

// ---------- bottom sheet (back button closes it) ----------
let sheetOpen = false; let lastFocus = null; let ignorePop = 0; let onClose = null;
export function openSheet(title, content, opts = {}) {
  $('sheet-title').textContent = title;
  const body = $('sheet-body'); body.textContent = ''; body.scrollTop = 0;
  body.append(...[content].flat(Infinity).filter(Boolean));
  onClose = opts.onClose || null;
  if (!sheetOpen) {
    lastFocus = document.activeElement;
    $('scrim').hidden = false; $('sheet').hidden = false; sheetOpen = true;
    document.body.style.overflow = 'hidden';
    try { history.pushState({ decoteSheet: true }, ''); } catch { /* ignore */ }
  }
  if (!opts.keepFocus) $('sheet-close').focus({ preventScroll: true });
}
export function closeSheet(fromPop = false) {
  if (!sheetOpen) return;
  $('scrim').hidden = true; $('sheet').hidden = true; sheetOpen = false;
  document.body.style.overflow = '';
  // Step back over our own history entry only, never out of the app.
  if (!fromPop && history.state && history.state.decoteSheet) { ignorePop++; history.back(); }
  const cb = onClose; onClose = null; if (cb) cb();
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}
export const isSheetOpen = () => sheetOpen;
$('sheet-close').addEventListener('click', () => closeSheet());
$('scrim').addEventListener('click', () => closeSheet());
window.addEventListener('popstate', () => { if (ignorePop) { ignorePop--; return; } closeSheet(true); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetOpen) closeSheet(); });

// ---------- toast with optional Undo ----------
let toastTimer = 0; let toastUndo = null;
export function toast(text, undo = null) {
  const t = $('toast'); $('toast-text').textContent = text; t.hidden = false;
  toastUndo = undo; $('toast-btn').hidden = !undo;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; toastUndo = null; }, undo ? 6000 : 2600);
}
$('toast-btn').addEventListener('click', () => { const u = toastUndo; toastUndo = null; $('toast').hidden = true; if (u) u(); });

// ---------- numbers ----------
const NBSP = '\u00a0';
export const group = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
/** Parses what he typed: spaces and dots as thousands, comma or dot as decimals. */
export function parseAmount(s, { decimals = false, signed = false } = {}) {
  let t = String(s ?? '').trim().replace(/[\s\u00a0\u202f€]/g, '');
  if (!t) return null;
  const neg = signed && /^[-−]/.test(t);
  t = t.replace(/^[-−+]/, '');
  let n;
  if (decimals) n = Number(t.replace(',', '.'));
  else {
    // "1 234,56" or "1234.5": a separator followed by 1–2 digits at the end is the decimal mark;
    // any other dot or comma is a thousands separator ("1.234").
    const m = t.match(/^(.*)[.,](\d{1,2})$/);
    const whole = (m ? m[1] : t).replace(/[.,]/g, '');
    if (!/^\d*$/.test(whole) || (!whole && !m)) return null;
    n = Math.round(Number(whole || 0) + (m ? Number('0.' + m[2]) : 0));
  }
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}
export const showAmount = (n) => (n == null || n === '' ? '' : (n < 0 ? '−' : '') + group(Math.abs(Math.round(n))));
