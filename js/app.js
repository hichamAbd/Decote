// Décote: screens (Saisie, Calcul, Mon avis, Et si…), sheets, settings, first launch, install and updates.
import { YEAR_LIST, rulesFor, SOURCES } from './rules.js';
import { compute, E } from './engine.js';
import { blankDossier, cleanDossier, sampleDossier, SITUATIONS } from './model.js';
import { $, h, icon, glyph, openSheet, closeSheet, isSheetOpen, toast, parseAmount, showAmount } from './ui.js';

const APP_VERSION = 2; // also in version.json and the cache name in sw.js: bump all three together
const KEY = 'decote.data'; // every key starts with "decote": all his apps share one web address
const root = document.documentElement;

// ---------- data ----------
function freshData() {
  // One file per income year in YEAR_LIST, so a year added to js/rules.js needs no change here.
  const per = (f) => Object.fromEntries(YEAR_LIST.map((y) => [y, f(y)]));
  const finals = YEAR_LIST.filter((y) => rulesFor(y).status === 'final');
  return {
    v: 1, year: finals.length ? finals[finals.length - 1] : YEAR_LIST[0], setup: false,
    dossiers: per((y) => blankDossier(y)), sample: per(() => false), scen: per(() => []),
    checks: per(() => ({})), avis: per(() => ({})), wiz: per(() => 0),
  };
}
function cleanData(raw) {
  const d = freshData();
  d.setup = raw.setup === true;
  if (YEAR_LIST.includes(raw.year)) d.year = raw.year;
  for (const y of YEAR_LIST) {
    d.dossiers[y] = cleanDossier(raw.dossiers?.[y], y);
    d.sample[y] = raw.sample?.[y] === true;
    d.scen[y] = Array.isArray(raw.scen?.[y]) ? raw.scen[y].filter((s) => s && s.id).map((s) => ({ id: String(s.id), name: String(s.name || 'Scénario'), what: String(s.what || ''), kind: String(s.kind || ''), d: cleanDossier(s.d, y) })) : [];
    d.checks[y] = raw.checks?.[y] && typeof raw.checks[y] === 'object' ? { ...raw.checks[y] } : {};
    d.avis[y] = raw.avis?.[y] && typeof raw.avis[y] === 'object' ? { ...raw.avis[y] } : {};
    d.wiz[y] = Math.max(0, Math.min(4, Number(raw.wiz?.[y]) || 0));
  }
  return d;
}
let D = freshData();
function load() {
  try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw) D = cleanData(raw); } catch { /* private mode or broken data */ }
}
let saveTimer = 0;
function save(now = false) {
  clearTimeout(saveTimer);
  const go = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { /* storage full or blocked */ } };
  if (now) go(); else saveTimer = setTimeout(go, 250);
}
window.addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });

const Y = () => D.year;
const R = () => rulesFor(D.year);
let tab = 'saisie';
let editing = null; // id of the scenario shown in Saisie and Calcul, or null for his own file
const scenById = (id) => D.scen[Y()].find((s) => s.id === id);
function target() {
  if (editing) { const s = scenById(editing); if (s) return s.d; editing = null; }
  return D.dossiers[Y()];
}
const calc = (d = target()) => compute(d, R());
const getv = (d, path) => path.split('.').reduce((o, k) => o[k], d);
const setv = (d, path, v) => { const ks = path.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], d)[last] = v; };
const isEmpty = (d) => {
  const b = blankDossier(d.year);
  return ['foyer', 'revenus', 'charges', 'reductions', 'credits', 'pas'].every((s) => Object.keys(b[s]).every((k) => d[s][k] === b[s][k]));
};

/** Called after every change to the figures. Soft: only the live strip is refreshed (keeps the keyboard). */
function changed({ soft = false } = {}) {
  if (!editing && D.sample[Y()]) { D.sample[Y()] = false; renderBanner(); }
  save();
  if (soft) updateStrip(); else renderPage();
}

// ---------- shared bits ----------
const paras = (list) => [list].flat().map((t) => h('p', { text: t }));
const srcLink = (s) => h('a', { class: 'src', href: s.url, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), h('span', { text: s.label }));
const caseChip = (c) => (c ? h('span', { class: 'case', text: c }) : null);
function helpBtn(title, text, source) {
  return h('button', { class: 'help', type: 'button', 'aria-label': `Aide : ${title}`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); openSheet(title, [paras(text), source ? srcLink(source) : null]); } }, icon('why'));
}
function label(text, o = {}) {
  // The case chip and the help button stay together, on the last line of the label.
  const tail = o.cs || o.help ? h('span', { class: 'fr-tail' }, caseChip(o.cs), o.help ? helpBtn(text, o.help, o.source) : null) : null;
  return h('span', { class: 'fr-label' }, text, tail ? '\u00a0' : null, tail);
}
const sub = (t) => (t ? h('span', { class: 'fr-sub', text: t }) : null);
const pct = (r) => `${Math.round(r * 1000) / 10} %`.replace('.', ',');

/** A money field bound to a path of the file shown. */
function money(path, aria, { signed = false, decimals = false, onSet, value, cls = '' } = {}) {
  const get = () => (value ? value() : getv(target(), path));
  const show = () => { const v = get(); return v == null || v === '' || v === 0 ? '' : decimals ? String(v).replace('.', ',') : showAmount(v); };
  const inp = h('input', { type: 'text', inputmode: decimals ? 'decimal' : 'numeric', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', placeholder: '0', 'aria-label': aria, value: show() });
  inp.addEventListener('focus', () => { const v = get(); inp.value = v ? String(v).replace('.', ',') : ''; });
  inp.addEventListener('input', () => {
    const n = parseAmount(inp.value, { signed, decimals });
    if (onSet) onSet(n); else { setv(target(), path, n && n > 0 ? n : 0); changed({ soft: true }); }
  });
  inp.addEventListener('blur', () => { inp.value = show(); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  return h('div', { class: 'money ' + cls }, inp, h('span', { text: decimals ? '' : '€' }));
}
function moneyRow(path, text, o = {}) {
  return h('div', { class: 'fr' }, label(text, o), sub(o.sub), h('div', { class: 'fr-ctrl' }, money(path, text)));
}
function stepperRow(path, text, o = {}) {
  const d = target(); const v = getv(d, path); const maxV = o.max ?? 12;
  const set = (n) => { setv(target(), path, Math.max(0, Math.min(maxV, n))); if (o.after) o.after(target()); changed(); };
  return h('div', { class: 'fr' }, label(text, o), sub(o.sub),
    h('div', { class: 'fr-ctrl stepper' },
      h('button', { type: 'button', 'aria-label': `${text} : un de moins`, onclick: () => set(v - 1) }, icon('minus')),
      h('output', { 'aria-live': 'polite', text: String(v) }),
      h('button', { type: 'button', 'aria-label': `${text} : un de plus`, onclick: () => set(v + 1) }, icon('plus'))));
}
function switchRow(path, text, o = {}) {
  const d = target(); const on = o.get ? o.get() : getv(d, path);
  const inp = h('input', { type: 'checkbox', role: 'switch', 'aria-label': text });
  inp.checked = !!on;
  inp.addEventListener('change', () => { if (o.set) o.set(inp.checked); else setv(target(), path, inp.checked); changed(); });
  return h('label', { class: 'fr' }, label(text, o), sub(o.sub), h('span', { class: 'fr-ctrl' }, h('span', { class: 'switch' }, inp, h('span'))));
}
/** An optional block behind a switch. Switching it off clears its amounts (with Undo). */
function reveal(id, text, o, body, clearPaths, flagPath) {
  const d = target();
  const has = clearPaths.some((p) => { const v = getv(d, p); return v === true || (typeof v === 'number' && v > 0); });
  const open = has || d.open[id] === true;
  const sw = switchRow(null, text, {
    ...o,
    get: () => open,
    set: (on) => {
      const t = target();
      if (on) { t.open[id] = true; if (flagPath) setv(t, flagPath, true); return; }
      const before = clearPaths.map((p) => [p, getv(t, p)]);
      t.open[id] = false;
      for (const p of clearPaths) setv(t, p, typeof getv(t, p) === 'boolean' ? false : 0);
      if (before.some(([, v]) => v)) toast('Montants effacés', () => { const t2 = target(); for (const [p, v] of before) setv(t2, p, v); t2.open[id] = true; changed(); });
    },
  });
  return h('div', { class: 'card reveal' }, sw, open ? h('div', { class: 'reveal-body' }, body()) : null);
}
const card = (...kids) => h('div', { class: 'card rows' }, kids);
const group = (title, ...kids) => h('div', { class: 'group' }, title ? h('h3', { class: 'group-title', text: title }) : null, kids);

// ---------- top: years, banner ----------
function renderYears() {
  const box = $('years'); box.textContent = '';
  for (const y of YEAR_LIST) {
    box.append(h('button', {
      class: 'year', type: 'button', role: 'radio', 'aria-checked': String(y === Y()), 'aria-label': `Revenus ${y}`, text: String(y),
      onclick: () => { if (y === Y()) return; D.year = y; editing = null; save(); renderAll(); window.scrollTo(0, 0); },
    }));
  }
}
function renderBanner() {
  const b = $('banner'); b.textContent = ''; b.hidden = true;
  if (editing) {
    const s = scenById(editing); if (!s) { editing = null; return; }
    b.hidden = false;
    b.append(icon('branch'), h('span', null, 'Scénario : ', h('b', { text: s.name })),
      h('button', { class: 'btn', type: 'button', text: 'Terminer', onclick: () => { editing = null; renderAll(); showTab('scenarios'); } }));
  } else if (D.sample[Y()]) {
    b.hidden = false;
    b.append(icon('info'), h('span', { text: `Exemple : une personne seule, ${E(33333)} de salaire.` }),
      h('button', { class: 'btn', type: 'button', text: 'Effacer', onclick: clearSample }));
  }
}
function clearSample() {
  const y = Y(); const before = D.dossiers[y];
  D.dossiers[y] = blankDossier(y); D.sample[y] = false; D.checks[y] = {}; D.wiz[y] = 0;
  save(); renderAll(); showTab('saisie');
  toast('Exemple effacé', () => { D.dossiers[y] = before; D.sample[y] = true; save(); renderAll(); });
}

// ---------- Saisie ----------
const SECTIONS = [
  { id: 'foyer', chip: 'Foyer', title: 'Ton foyer', sub: (y) => `Ta situation en ${y}.`, render: renderFoyer },
  { id: 'revenus', chip: 'Revenus', title: 'Tes revenus', sub: (y) => `Les montants préremplis de ta déclaration de ${y + 1}, avant la déduction de 10 %.`, render: renderRevenus },
  { id: 'charges', chip: 'Déductions', title: 'Ce qui se retire du revenu', sub: () => 'Épargne retraite et pensions alimentaires versées.', render: renderCharges },
  { id: 'avantages', chip: 'Avantages', title: 'Réductions et crédits', sub: () => 'Dons, aide à domicile, garde d’enfants, syndicat.', render: renderAvantages },
  { id: 'pas', chip: 'Déjà payé', title: 'Ce qui est déjà payé', sub: () => 'Pour savoir ce qu’il te reste à payer ou à recevoir.', render: renderPas },
];
const sectionHasData = (d, id) => {
  const b = blankDossier(d.year);
  const keys = { foyer: ['foyer'], revenus: ['revenus'], charges: ['charges'], avantages: ['reductions', 'credits'], pas: ['pas'] }[id];
  return keys.some((s) => Object.keys(b[s]).some((k) => d[s][k] !== b[s][k]));
};

function strip() {
  const r = calc(); const s = r.summary;
  const lbl = s.impotNet < 0 ? 'Le fisc te doit' : 'Impôt net';
  return h('div', { class: 'strip' }, h('button', { class: 'strip-inner', type: 'button', id: 'strip', onclick: () => showTab('calcul') },
    h('span', { class: 'strip-label' }, h('b', { text: `${lbl} ${Y() + 1}` }), h('span', { id: 'strip-sub', text: soldeText(s) })),
    h('span', { class: 'strip-value', id: 'strip-v', text: E(Math.abs(s.impotNet)) }), icon('chevron')));
}
function soldeText(s) {
  if (s.solde > 0) return `Reste à payer ${E(s.solde)}`;
  if (s.solde < 0) return s.tooSmall ? 'Écart de moins de 8 €' : `Remboursement ${E(-s.solde)}`;
  return 'Voir le calcul';
}
function updateStrip() {
  const v = $('strip-v'); if (!v) return;
  const s = calc().summary;
  v.textContent = E(Math.abs(s.impotNet));
  $('strip-sub').textContent = soldeText(s);
  $('strip').querySelector('b').textContent = `${s.impotNet < 0 ? 'Le fisc te doit' : 'Impôt net'} ${Y() + 1}`;
}

function renderSaisie() {
  const p = $('page-saisie'); p.textContent = '';
  const d = target(); const y = Y();
  const i = D.wiz[y]; const S = SECTIONS[i];
  p.append(strip());
  if (!editing && D.dossiers[y - 1] && isEmpty(d) && !isEmpty(D.dossiers[y - 1])) {
    p.append(h('div', { class: 'card banner empty-copy' }, icon('copy'), h('span', { text: `Reprendre ta saisie ${y - 1} comme point de départ ?` }),
      h('button', { class: 'btn', type: 'button', text: 'Reprendre', onclick: copyFromPrevious })));
  }
  p.append(h('nav', { class: 'wiz-nav', 'aria-label': 'Étapes de la saisie' }, SECTIONS.map((s, k) => h('button', {
    class: 'wiz-chip' + (sectionHasData(d, s.id) ? ' done' : ''), type: 'button', 'aria-current': k === i ? 'step' : null,
    onclick: () => goSection(k),
  }, h('span', { class: 'n', text: String(k + 1) }), s.chip))));
  p.append(h('h1', { class: 'wiz-title', text: S.title }), h('p', { class: 'wiz-sub', text: S.sub(y) }));
  p.append(...[S.render(d, R())].flat(Infinity).filter(Boolean));
  const last = i === SECTIONS.length - 1;
  p.append(h('div', { class: 'wiz-foot' },
    i > 0 ? h('button', { class: 'btn', type: 'button', onclick: () => goSection(i - 1) }, icon('chevron-left'), 'Précédent') : null,
    last ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => showTab('calcul') }, 'Voir le calcul', icon('chevron'))
      : h('button', { class: 'btn btn-primary', type: 'button', onclick: () => goSection(i + 1) }, 'Suivant', icon('chevron'))));
}
function goSection(k) { D.wiz[Y()] = k; save(); renderSaisie(); window.scrollTo(0, 0); }
function copyFromPrevious() {
  const y = Y(); const src = D.dossiers[y - 1];
  const c = cleanDossier(JSON.parse(JSON.stringify(src)), y);
  c.charges.perPlafond1 = 0; c.charges.perPlafond2 = 0; // a new year has a new plafond
  c.pas = { preleve: 0, acomptes: 0, avance: 0 };
  c.foyer.nonImposablePrec = false;
  D.dossiers[y] = c; save(); renderSaisie();
  toast(`Saisie ${y - 1} reprise. Mets à jour les montants de ${y}.`);
}

function renderFoyer(d, rules) {
  const f = d.foyer; const couple = f.situation === 'couple'; const kids = f.enfants + f.alternes;
  const single = f.situation === 'celib' || f.situation === 'divorce';
  const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Situation de famille' }, SITUATIONS.map((s) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(f.situation === s.id),
    onclick: () => { const t = target(); t.foyer.situation = s.id; fixFoyer(t); changed(); },
  }, s.label, h('span', { class: 'seg-case', text: `case ${s.case}` }))));
  const out = [group('Situation au 31 décembre', h('div', { class: 'card' }, seg))];

  const kidRows = [
    stepperRow('foyer.enfants', 'Enfants à charge', { cs: 'F', sub: 'Mineurs, ou majeurs rattachés à ton foyer', after: fixFoyer, help: ['Tes enfants mineurs, et les enfants majeurs que tu rattaches à ton foyer : moins de 21 ans, ou moins de 25 ans s’ils font des études.', 'Les deux premiers donnent chacun ½ part, les suivants 1 part chacun.'], source: SOURCES.brochure }),
    stepperRow('foyer.alternes', 'En résidence alternée', { cs: 'H', sub: 'Ils vivent autant chez l’autre parent', after: fixFoyer, help: ['Un enfant en résidence alternée compte pour moitié chez chacun des parents : ¼ de part au lieu de ½ (ou ½ au lieu de 1 à partir du 3e).'], source: SOURCES.brochure }),
  ];
  if (single && kids > 0) kidRows.push(switchRow('foyer.caseT', 'Je vis seul·e avec mes enfants', { cs: 'T', sub: 'Une demi-part de plus', help: ['Coche si tu es célibataire, divorcé·e ou séparé·e, que tu vis seul·e (pas en couple) et que tu assumes seul·e la charge de tes enfants.', `L’avantage de cette part est limité à ${E(rules.qf.parentIsole)} avec le 1er enfant.`], source: SOURCES.plafonnement }));
  if (f.situation === 'veuf' && kids > 0) kidRows.push(h('p', { class: 'note', text: 'Veuf ou veuve avec enfant à charge : tu gardes les 2 parts d’un couple.' }));
  if (!couple && kids === 0) kidRows.push(switchRow('foyer.caseL', 'J’ai élevé seul·e un enfant au moins 5 ans', { cs: 'L', sub: 'Tu vis seul·e, sans personne à charge', help: ['Une demi-part pour les personnes seules sans personne à charge qui ont élevé seules un enfant pendant au moins 5 années, en vivant seules. Les conditions sont précises : vérifie-les sur la notice.', `Son avantage est limité à ${E(rules.qf.caseL)}.`], source: SOURCES.plafonnement }));
  out.push(group('Enfants', card(kidRows)));

  const people = couple ? [[1, 'Vous'], [2, 'Votre conjoint']] : [[1, 'Vous']];
  const ageRows = people.map(([n, who]) => switchRow(`foyer.senior${n}`, `${who} : né·e en ${rules.ages.bornBy} ou avant`, { sub: 'Plus de 65 ans au 31 décembre', help: [`Au-delà de 65 ans, un abattement s’applique si le revenu du foyer est modeste (${E(rules.ages.abat1)} jusqu’à ${E(rules.ages.seuil1)}, ${E(rules.ages.abat2)} jusqu’à ${E(rules.ages.seuil2)}). L’âge compte aussi pour le plafond de l’emploi à domicile.`], source: SOURCES.ages }));
  const invPaths = ['foyer.invalide1', 'foyer.combattant1', ...(couple ? ['foyer.invalide2', 'foyer.combattant2'] : []), 'foyer.invalidesCharge', 'foyer.invalidesAlternes'];
  out.push(group('Âge et invalidité', card(ageRows), h('div', { style: 'height:8px' }),
    reveal('invalid', 'Carte d’invalidité ou du combattant', { sub: 'Une demi-part par carte' }, () => [
      ...people.map(([n, who]) => switchRow(`foyer.invalide${n}`, `${who} : carte d’invalidité`, { cs: n === 1 ? 'P' : 'F', help: ['Carte mobilité inclusion mention invalidité, pension d’invalidité d’au moins 40 %, ou pension militaire d’invalidité.'], source: SOURCES.brochure })),
      ...people.map(([n, who]) => switchRow(`foyer.combattant${n}`, `${who} : plus de 74 ans et carte du combattant`, { cs: 'W' })),
      ...(f.enfants ? [stepperRow('foyer.invalidesCharge', 'Enfants à charge avec carte d’invalidité', { cs: 'G', max: f.enfants })] : []),
      ...(f.alternes ? [stepperRow('foyer.invalidesAlternes', 'En résidence alternée, avec carte', { cs: 'I', max: f.alternes })] : []),
    ], invPaths)));
  return out;
}
function fixFoyer(t) {
  const f = t.foyer;
  f.invalidesCharge = Math.min(f.invalidesCharge, f.enfants);
  f.invalidesAlternes = Math.min(f.invalidesAlternes, f.alternes);
  if (f.situation !== 'celib' && f.situation !== 'divorce') f.caseT = false;
  if (f.enfants + f.alternes === 0) f.caseT = false;
  if (f.situation === 'couple' || f.enfants + f.alternes > 0) f.caseL = false;
  // Declarant 2's figures are kept when the situation changes: the engine only reads them for a couple.
}

function renderRevenus(d, rules) {
  const couple = d.foyer.situation === 'couple'; const R0 = d.revenus;
  const people = couple ? [[1, 'Déclarant 1', '1AJ', '1AK', '1AS'], [2, 'Déclarant 2', '1BJ', '1BK', '1BS']] : [[1, 'Vous', '1AJ', '1AK', '1AS']];
  const out = people.map(([n, who, cs, csFr, csPen]) => group(who, card(
    moneyRow(`revenus.sal${n}`, 'Salaires', { cs, sub: 'Net imposable de l’année', help: ['Le montant prérempli de ta déclaration : salaire net imposable de l’année, après cotisations sociales. Les heures supplémentaires exonérées n’y sont pas.'], source: SOURCES.frais }),
    switchRow(`revenus.fr${n}On`, 'Je déduis mes frais réels', { cs: csFr, sub: `Au lieu des 10 % (${E(rules.salaires.min)} à ${E(rules.salaires.max)})`, help: ['Au lieu de la déduction automatique de 10 %, tu peux déduire tes vrais frais : trajets domicile-travail (barème kilométrique), repas, double résidence… Il faut garder les justificatifs. Le choix se fait par personne.'], source: SOURCES.fraisReels }),
    R0[`fr${n}On`] ? moneyRow(`revenus.fr${n}`, 'Total des frais réels', { cs: csFr }) : null,
    moneyRow(`revenus.pen${n}`, 'Retraites et pensions', { cs: csPen, sub: 'Montant imposable prérempli', help: ['Retraites de base et complémentaires, pensions de réversion : le montant imposable prérempli.', `Un abattement de 10 % s’applique, au moins ${E(rules.pensions.min)} par retraité, avec un plafond de ${E(rules.pensions.max)} pour tout le foyer.`], source: SOURCES.pensions }),
  )));
  if (rules.pensions.maxNonImposable && (R0.pen1 || R0.pen2)) {
    const py = rules.year - 1;
    out.push(group(`Retraites en ${rules.year}`, card(switchRow('foyer.nonImposablePrec', `Mon impôt sur les revenus ${py} était sous 61 €`, {
      sub: 'Garde l’ancien plafond de l’abattement', help: [`Le plafond de l’abattement de 10 % sur les retraites est de ${E(rules.pensions.max)} par foyer. Les foyers qui ne payaient pas d’impôt (moins de 61 €) sur leurs revenus ${py} gardent l’ancien plafond, estimé à ${E(rules.pensions.maxNonImposable)}.`], source: SOURCES.pensions,
    }))));
  }
  out.push(group('Personne à charge', reveal('pac', 'Une personne à charge a un salaire', { sub: 'Un enfant rattaché qui travaille, par exemple' }, () => [
    moneyRow('revenus.sal3', 'Salaires', { cs: '1CJ' }),
    switchRow('revenus.fr3On', 'Frais réels', { cs: '1CK' }),
    R0.fr3On ? moneyRow('revenus.fr3', 'Total des frais réels', { cs: '1CK' }) : null,
  ], ['revenus.pac', 'revenus.sal3', 'revenus.fr3On', 'revenus.fr3'], 'revenus.pac')));
  out.push(h('p', { class: 'note', text: 'Décote calcule les salaires et les retraites. Les placements, les loyers et la micro-entreprise ne sont pas pris en compte.' }));
  return out;
}

function renderCharges(d, rules) {
  const couple = d.foyer.situation === 'couple'; const y = rules.year;
  const perPaths = ['charges.per1', 'charges.perPlafond1', ...(couple ? ['charges.per2', 'charges.perPlafond2', 'charges.mutualise'] : [])];
  return [
    group('Épargne retraite', reveal('per', 'J’ai versé sur un PER', { sub: 'Plan d’épargne retraite individuel' }, () => [
      moneyRow('charges.per1', couple ? 'Versements du déclarant 1' : 'Mes versements', { cs: '6NS', sub: `Versés en ${y}` }),
      moneyRow('charges.perPlafond1', couple ? 'Plafond du déclarant 1' : 'Mon plafond', { sub: 'Sur ton avis d’impôt de l’an dernier', help: [`Ton avis d’impôt reçu en ${y} indique, rubrique « Plafond épargne retraite », le « plafond pour les cotisations versées en ${y} ». Recopie ce total.`, 'Au-delà, les versements ne se déduisent pas.'], source: SOURCES.per }),
      ...(couple ? [
        moneyRow('charges.per2', 'Versements du déclarant 2', { cs: '6NT' }),
        moneyRow('charges.perPlafond2', 'Plafond du déclarant 2'),
        switchRow('charges.mutualise', 'Additionner nos deux plafonds', { cs: '6QR', help: ['Un couple peut mettre ses deux plafonds en commun, si les versements de l’un dépassent son propre plafond.'], source: SOURCES.per }),
      ] : []),
    ], perPaths)),
    group('Pensions alimentaires', reveal('pa', 'Je verse une pension alimentaire', { sub: 'À un enfant majeur, un ex-conjoint…' }, () => [
      moneyRow('charges.pa1', 'À un enfant majeur', { cs: '6GI', sub: `Au plus ${E(rules.pensionMajeur)} par enfant`, help: ['Si ton enfant majeur n’est pas rattaché à ton foyer et que ses revenus sont insuffisants. Ton enfant doit déclarer la pension reçue.'], source: SOURCES.pensionAlimImpots }),
      moneyRow('charges.pa2', 'À un 2e enfant majeur', { cs: '6GJ' }),
      moneyRow('charges.paAutre', 'Autres pensions', { cs: '6GU', sub: 'Ex-conjoint, enfant mineur pas à ta charge…', help: ['Pension versée à un ex-conjoint, pour un enfant mineur que tu ne comptes pas à ta charge, ou à un parent dans le besoin. Elle se déduit pour son montant réel, justificatifs à garder.'], source: SOURCES.pensionAlim }),
    ], ['charges.pa1', 'charges.pa2', 'charges.paAutre'])),
  ];
}

function renderAvantages(d, rules) {
  const f = d.foyer; const couple = f.situation === 'couple'; const kids = f.enfants + f.alternes;
  const out = [];
  const donsPaths = ['reductions.dons66', 'reductions.dons75', 'reductions.dons75b'];
  out.push(group('Dons', reveal('dons', 'J’ai fait des dons', { sub: 'Avec un reçu fiscal' }, () => [
    moneyRow('reductions.dons66', 'Associations, fondations', { cs: '7UF', sub: '66 % du don', help: ['Dons aux organismes d’intérêt général ou reconnus d’utilité publique, avec reçu fiscal. Réduction de 66 %, dans la limite de 20 % du revenu imposable ; le surplus se reporte sur 5 ans.'], source: SOURCES.dons }),
    rules.dons.splitOctobre
      ? moneyRow('reductions.dons75', 'Aide aux personnes, avant le 14 octobre', { cs: '7UD', sub: `75 % jusqu’à ${E(rules.dons.plafond75Avant)}`, help: ['Organismes qui fournissent repas, soins ou logement aux personnes en difficulté, ou qui aident les victimes de violences domestiques.', `Pour 2025 : 75 % jusqu’à ${E(rules.dons.plafond75Avant)} pour les dons faits avant le 14 octobre, ${E(rules.dons.plafond75)} à partir de cette date. Au-delà, 66 %.`], source: SOURCES.dons })
      : moneyRow('reductions.dons75', 'Aide aux personnes en difficulté', { cs: '7UD', sub: `75 % jusqu’à ${E(rules.dons.plafond75)}`, help: ['Organismes qui fournissent repas, soins ou logement aux personnes en difficulté, ou qui aident les victimes de violences domestiques.', `75 % jusqu’à ${E(rules.dons.plafond75)} de dons, puis 66 %.`], source: SOURCES.dons }),
    rules.dons.splitOctobre ? moneyRow('reductions.dons75b', 'Aide aux personnes, à partir du 14 octobre', { sub: `75 % jusqu’à ${E(rules.dons.plafond75)} au total` }) : null,
  ], donsPaths)));
  out.push(group('Emploi à domicile', reveal('emploi', 'J’emploie quelqu’un à domicile', { sub: 'Ménage, garde, soutien scolaire, jardinage…' }, () => [
    moneyRow('credits.emploi', 'Dépenses de l’année', { cs: '7DB', sub: 'Salaires et cotisations, ou factures', help: ['Salarié à domicile en direct, ou par une association ou une entreprise agréée. Crédit d’impôt de 50 %, remboursé même si tu n’es pas imposable.', `Plafond : ${E(rules.emploi.base)} + ${E(rules.emploi.majoration)} par enfant à charge ou personne de plus de 65 ans, ${E(rules.emploi.max)} au plus.`], source: SOURCES.emploi }),
    moneyRow('credits.emploiAides', 'Aides reçues', { sub: 'CAF, employeur, APA : elles se retirent' }),
    switchRow('credits.emploiPremiere', 'Première année d’emploi direct', { cs: '7DQ', help: [`La première année où tu emploies quelqu’un directement (sans organisme), le plafond est de ${E(rules.emploi.basePremiere)}, jusqu’à ${E(rules.emploi.maxPremiere)} avec les majorations.`], source: SOURCES.emploi }),
    switchRow('credits.emploiInvalide', 'Une personne du foyer est invalide', { cs: '7DG', sub: `Plafond porté à ${E(rules.emploi.invalide)}` }),
  ], ['credits.emploi', 'credits.emploiAides', 'credits.emploiPremiere', 'credits.emploiInvalide'])));
  if (kids > 0) {
    const n = Math.min(3, kids);
    const rows = []; const paths = [];
    for (let i = 1; i <= n; i++) {
      rows.push(moneyRow(`credits.garde${i}`, `Enfant ${i}`, { cs: ['7GA', '7GB', '7GC'][i - 1], sub: `Au plus ${E(rules.garde.plafond)} retenus` }));
      if (f.alternes) rows.push(switchRow(`credits.gardeAlt${i}`, `Enfant ${i} en résidence alternée`, { cs: ['7GE', '7GF', '7GG'][i - 1] }));
      paths.push(`credits.garde${i}`, `credits.gardeAlt${i}`);
    }
    out.push(group('Garde d’enfants', reveal('garde', 'Garde d’un enfant de moins de 6 ans', { sub: `Hors du domicile, enfant né en ${rules.year - 6} ou après`, help: ['Crèche, assistante maternelle agréée, garderie, centre de loisirs. Retire les aides (CAF, employeur) et les frais de repas.', `Crédit d’impôt de 50 %, frais retenus jusqu’à ${E(rules.garde.plafond)} par enfant (moitié en résidence alternée).`], source: SOURCES.reductions }, () => rows, paths)));
    if (rules.scolarite) {
      const sc = rules.scolarite;
      out.push(group('Scolarité', reveal('scol', 'Enfants au collège, au lycée ou en études', { sub: `${E(sc.college)}, ${E(sc.lycee)} ou ${E(sc.sup)} par enfant` }, () => [
        stepperRow('reductions.college', 'Au collège', { cs: '7EA', max: f.enfants }),
        stepperRow('reductions.lycee', 'Au lycée', { cs: '7EC', max: f.enfants }),
        stepperRow('reductions.sup', 'Dans le supérieur', { cs: '7EF', max: f.enfants }),
        ...(f.alternes ? [
          stepperRow('reductions.collegeAlt', 'Au collège, en alternance', { cs: '7EB', max: f.alternes }),
          stepperRow('reductions.lyceeAlt', 'Au lycée, en alternance', { cs: '7ED', max: f.alternes }),
          stepperRow('reductions.supAlt', 'Supérieur, en alternance', { cs: '7EG', max: f.alternes }),
        ] : []),
      ], ['reductions.college', 'reductions.lycee', 'reductions.sup', 'reductions.collegeAlt', 'reductions.lyceeAlt', 'reductions.supAlt'])));
    } else {
      out.push(h('p', { class: 'note', text: 'Frais de scolarité : la réduction est supprimée depuis les revenus 2026 (budget 2027).' }));
    }
  }
  const people = [[1, couple ? 'Déclarant 1' : 'Ma cotisation', '7AC'], ...(couple ? [[2, 'Déclarant 2', '7AE']] : []), ...(d.revenus.pac ? [[3, 'Personne à charge', '7AG']] : [])];
  out.push(group('Syndicat', reveal('syn', 'Je cotise à un syndicat', { sub: '66 % de la cotisation' }, () => people.map(([n, who, cs]) => moneyRow(`credits.syn${n}`, who, {
    cs, help: ['Crédit d’impôt de 66 % de la cotisation, dans la limite de 1 % de tes salaires et pensions. Si tu déduis tes frais réels, la cotisation va dans les frais réels à la place.'], source: SOURCES.syndicat,
  })), people.map(([n]) => `credits.syn${n}`))));
  return out;
}

function renderPas(d, rules) {
  const y = rules.year;
  return [group('Prélèvement à la source', card(
    moneyRow('pas.preleve', 'Prélevé sur salaires et pensions', { sub: `Total de ${y}`, help: [`Le total retenu en ${y} sur tes salaires et pensions pour l’impôt sur le revenu. Il figure sur impots.gouv (Gérer mon prélèvement à la source) et sur tes bulletins de paie.`], source: SOURCES.solde }),
    moneyRow('pas.acomptes', 'Acomptes prélevés sur ton compte', { sub: 'Pour des revenus sans employeur' }),
    moneyRow('pas.avance', `Avance reçue en janvier ${y + 1}`, { sub: '60 % de tes réductions et crédits habituels', help: [`En janvier ${y + 1}, le fisc a versé une avance sur tes réductions et crédits récurrents (emploi à domicile, garde d’enfants, dons, syndicat…). Elle est déduite de ce qu’il te rembourse.`], source: SOURCES.solde }),
  ))];
}

// ---------- Calcul ----------
let openSteps = new Set(['rbg']);
const stepKey = (s) => String(Math.round((s.value || 0) * 100));
const isChecked = (s) => !editing && D.checks[Y()][s.id] === stepKey(s);
function valueText(s) {
  if (s.unit === 'parts') return `${String(s.value).replace('.', ',')} part${s.value > 1 ? 's' : ''}`;
  if (s.id === 'solde' || s.id === 'net') return E(Math.abs(s.value));
  return E(s.value, s.id === 'quotient');
}
function calcRows(s) {
  return h('div', { class: 'calc' }, s.rows.map((r) => h('div', { class: 'calc-row' + (r.sub ? ' sub' : '') + (r.sum ? ' sum' : '') },
    h('span', { text: r.label }),
    h('span', { class: 'cv', text: r.value == null ? '' : r.unit === 'parts' ? String(r.value).replace('.', ',') : E(r.value, !!r.cents) }),
    r.detail ? h('span', { class: 'cd', text: r.detail }) : null)));
}
function tranchesViz(v) {
  const box = h('div', { class: 'tranches', role: 'img', 'aria-label': 'Remplissage des tranches du barème pour une part' });
  let lo = 0;
  for (const t of v.bareme) {
    const hi = t.upto; const width = hi === Infinity ? Math.max(1, v.q - lo) : hi - lo;
    const used = Math.max(0, Math.min(v.q, hi) - lo);
    const fill = hi === Infinity ? (used > 0 ? 100 : 0) : Math.min(100, (used / width) * 100);
    box.append(h('div', { class: 'tr' + (used > 0 ? ' on' : '') }, h('span', { class: 'tr-rate', text: pct(t.rate) }),
      h('div', { class: 'tr-track' }, h('div', { class: 'tr-fill', style: `width:${fill.toFixed(1)}%` }))));
    lo = hi; if (hi === Infinity) break;
  }
  box.append(h('p', { class: 'tr-cap', text: `Ton revenu par part, ${E(v.q)}, remplit les tranches de gauche à droite.` }));
  return box;
}
const FLAG_ICON = { warn: 'alert', info: 'info', good: 'check-circle', bad: 'alert' };
function stepBody(s) {
  return [
    calcRows(s),
    s.viz && s.viz.type === 'tranches' ? tranchesViz(s.viz) : null,
    s.cases && s.cases.length ? h('div', { class: 'cases' }, h('span', { text: 'Cases :' }), s.cases.map(caseChip)) : null,
    h('p', { class: 'why', text: s.why }),
    (s.flags || []).map((f) => h('div', { class: 'flag ' + f.tone }, icon(FLAG_ICON[f.tone] || 'info'), h('span', { text: f.text }))),
    s.source ? srcLink(s.source) : null,
  ];
}
function toggleCheck(s, on) {
  const c = D.checks[Y()];
  if (on ?? !isChecked(s)) c[s.id] = stepKey(s); else delete c[s.id];
  save();
}

function renderCalcul() {
  const p = $('page-calcul'); p.textContent = '';
  const rules = R(); const r = calc(); const sm = r.summary; const y = Y();
  p.append(h('h1', { class: 'page-title', text: 'Le calcul, étape par étape' }));
  const hero = h('div', { class: 'card hero' },
    h('p', { class: 'hero-k', text: sm.impotNet < 0 ? `Le fisc te doit, sur tes revenus ${y}` : `Impôt ${y + 1} sur tes revenus ${y}` }),
    h('p', { class: 'hero-v', text: E(Math.abs(sm.impotNet)) }),
    h('div', { class: 'hero-row' },
      h('span', { class: 'pill' }, 'Revenu imposable ', h('b', { text: E(sm.rni) })),
      h('span', { class: 'pill' }, 'Parts ', h('b', { text: String(sm.parts).replace('.', ',') })),
      h('span', { class: 'pill' }, 'Taux moyen ', h('b', { text: pct(sm.tauxMoyen) })),
      h('span', { class: 'pill' }, 'Tranche ', h('b', { text: pct(sm.tmi) })),
      rules.status !== 'final' ? h('button', { class: 'pill warn', type: 'button', onclick: openRulesInfo }, icon('alert'), rules.statusLabel) : null),
    h('div', { class: 'solde' }, h('span', { class: 'solde-k', text: sm.solde > 0 ? 'Reste à payer' : sm.solde < 0 ? 'Remboursement' : 'Solde' }),
      h('span', { class: 'solde-v num', text: sm.solde === 0 ? E(0) : E(Math.abs(sm.solde)) })));
  p.append(hero);

  if (!editing) {
    const done = r.steps.filter(isChecked).length;
    p.append(h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(r.steps.length), 'aria-valuenow': String(done) }, h('i', { style: `width:${(done / r.steps.length) * 100}%` })),
      h('p', { class: 'progress-label', text: done === r.steps.length ? 'Toutes les étapes sont vérifiées.' : `${done} étape${done > 1 ? 's' : ''} sur ${r.steps.length} vérifiée${done > 1 ? 's' : ''}` }),
      h('div', { class: 'check-bar' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openWalk(Math.max(0, r.steps.findIndex((s) => !isChecked(s)))) }, icon('check-circle'), done ? 'Reprendre la vérification' : 'Vérifier pas à pas')));
  }

  const list = h('ol', { class: 'steps' });
  for (const s of r.steps) {
    const open = openSteps.has(s.id);
    const li = h('li', { class: 'card step' + (open ? ' open' : '') + (isChecked(s) ? ' checked' : '') + (s.flags.some((f) => f.tone === 'warn') ? ' flagged' : ''), id: 'step-' + s.id });
    const head = h('button', { class: 'step-head', type: 'button', 'aria-expanded': String(open) },
      h('span', { class: 'step-n', text: isChecked(s) ? '' : String(s.n) }, isChecked(s) ? icon('check') : null),
      h('span', { class: 'step-t', text: s.title }), h('span', { class: 'step-v', text: valueText(s) }), icon('chevron', 'i chev'));
    head.addEventListener('click', () => { if (openSteps.has(s.id)) openSteps.delete(s.id); else openSteps.add(s.id); renderCalcul(); });
    li.append(head);
    if (open) {
      const body = h('div', { class: 'step-body' }, stepBody(s));
      if (!editing) {
        const chk = isChecked(s);
        body.append(h('div', { class: 'step-actions' },
          h('button', { class: 'btn' + (chk ? ' is-checked' : ''), type: 'button', onclick: () => { toggleCheck(s); renderCalcul(); } }, icon('check'), chk ? 'Vérifiée' : 'C’est juste'),
          h('button', { class: 'btn', type: 'button', onclick: () => openWalk(s.n - 1) }, 'Pas à pas')));
      }
      li.append(body);
    }
    list.append(li);
  }
  p.append(list);
  p.append(h('p', { class: 'lead' }, 'Décote n’est pas un service officiel. En cas de doute, le simulateur officiel fait foi. ', srcLink(SOURCES.simulateur)));
}
function openRulesInfo() {
  const rules = R();
  openSheet(`Règles ${rules.year}`, [
    paras([rules.statusNote,
      rules.detail]),
    srcLink(SOURCES.brochure),
  ]);
}

// "Vérifier pas à pas": one step at a time in a sheet.
function openWalk(i) {
  const r = calc(); const steps = r.steps; i = Math.max(0, Math.min(steps.length - 1, i));
  const s = steps[i]; const chk = isChecked(s);
  const dots = h('div', { class: 'dots', 'aria-hidden': 'true' }, steps.map((t, k) => h('i', { class: k === i ? 'cur' : isChecked(t) ? 'on' : '' })));
  const next = () => (i < steps.length - 1 ? openWalk(i + 1) : (closeSheet(), renderCalcul(), toast('Vérification terminée')));
  const content = [
    h('div', { class: 'walk-top' }, h('span', { text: `Étape ${i + 1} sur ${steps.length}` }), chk ? h('span', { class: 'pill', text: 'Vérifiée' }) : null),
    dots,
    h('h3', { class: 'walk-title', text: s.title }),
    h('p', { class: 'walk-v', text: valueText(s) }),
    stepBody(s),
    h('div', { class: 'walk-foot' },
      h('button', { class: 'btn btn-primary btn-wide', type: 'button', onclick: () => { toggleCheck(s, true); next(); } }, icon('check'), i < steps.length - 1 ? 'C’est juste, étape suivante' : 'C’est juste, terminer'),
      h('button', { class: 'btn', type: 'button', onclick: () => openWalk(i - 1), disabled: i === 0 ? true : null }, icon('chevron-left'), 'Précédente'),
      h('button', { class: 'btn', type: 'button', onclick: () => openDiff(s, i) }, 'Je vois une différence')),
  ];
  openSheet('Vérifier pas à pas', content, { onClose: () => { if (tab === 'calcul') renderCalcul(); } });
}
const STEP_SECTION = { salaires: 1, pensions: 1, rbg: 1, charges: 2, ages: 0, parts: 0, quotient: 1, bareme: 0, plafonnement: 0, decote: 1, reductions: 3, seuil: 3, credits: 3, net: 3, solde: 4 };
function openDiff(s, i) {
  toggleCheck(s, false);
  const k = STEP_SECTION[s.id] ?? 0;
  openSheet('Une différence ?', [
    paras([`À l’étape « ${s.title} », Décote trouve ${valueText(s)}.`, 'Si ton avis ou ta simulation officielle montre autre chose, vérifie d’abord les montants saisis : la plupart des écarts viennent d’un chiffre recopié différemment.']),
    h('button', { class: 'btn btn-primary btn-wide', type: 'button', onclick: () => { closeSheet(); showTab('saisie'); goSection(k); } }, icon('pen'), `Revoir « ${SECTIONS[k].chip} »`),
    h('button', { class: 'btn btn-wide', type: 'button', onclick: () => { closeSheet(); showTab('avis'); } }, icon('check-doc'), 'Comparer avec mon avis'),
    h('button', { class: 'btn btn-ghost btn-wide', type: 'button', onclick: () => openWalk(i) }, icon('chevron-left'), 'Revenir à l’étape'),
  ]);
}

// ---------- Mon avis ----------
const AVIS = [
  { k: 'rbg', label: 'Revenu brut global', step: 'rbg', causes: ['Un salaire ou une retraite ne correspond pas à ta déclaration (cases 1AJ, 1BJ, 1AS…).', 'Frais réels déclarés au lieu des 10 %, ou l’inverse.', 'Ton avis compte un autre revenu (placements, loyers…) que Décote ne gère pas.'] },
  { k: 'rni', label: 'Revenu imposable', step: 'quotient', causes: ['Un versement PER ou une pension alimentaire différente.', 'Le plafond PER de ton avis n’est pas celui saisi.', 'L’abattement âge ou invalidité.'] },
  { k: 'parts', label: 'Nombre de parts', step: 'parts', decimals: true, causes: ['Situation de famille ou nombre d’enfants.', 'Case T, L, invalidité ou ancien combattant.', 'Résidence alternée : ¼ de part au lieu de ½.'] },
  { k: 'impotBareme', label: 'Impôt sur les revenus soumis au barème', step: 'bareme', causes: ['Si le revenu imposable et les parts concordent, regarde l’étape du plafonnement des parts.', 'Un écart d’un euro vient des arrondis.'] },
  { k: 'decote', label: 'Décote', step: 'decote', causes: ['La décote dépend de l’impôt avant décote : vérifie la ligne au-dessus.'] },
  { k: 'reductions', label: 'Réductions d’impôt', step: 'reductions', causes: ['Dons : plafond à 75 % et limite de 20 % du revenu.', 'Frais de scolarité (revenus 2025).', 'Ton avis compte une réduction que Décote ne gère pas (investissement, EHPAD…).'] },
  { k: 'credits', label: 'Crédits d’impôt', step: 'credits', causes: ['Emploi à domicile : aides à retirer, plafonds par service.', 'Garde d’enfants : aides CAF et repas à retirer.', 'Cotisation syndicale : limite de 1 %.'] },
  { k: 'net', label: 'Impôt sur le revenu net', step: 'net', signed: true, causes: ['Regarde d’abord les lignes au-dessus.', 'Un impôt de moins de 61 € n’est pas réclamé.'] },
  { k: 'preleve', label: 'Prélevé à la source (retenues et acomptes)', step: 'solde', causes: ['Recopie le total de ton espace impots.gouv dans l’étape « Déjà payé ».'] },
  { k: 'avance', label: 'Avance perçue en janvier', step: 'solde', causes: ['Recopie l’avance dans l’étape « Déjà payé ».'] },
  { k: 'solde', label: 'Reste à payer ou remboursement', step: 'solde', sign: true, causes: ['Regarde d’abord les lignes au-dessus.', 'Un remboursement de moins de 8 € n’est pas versé.'] },
];
function renderAvis() {
  const p = $('page-avis'); p.textContent = '';
  const y = Y(); const A = D.avis[y];
  p.append(h('h1', { class: 'page-title', text: 'Comparer avec mon avis' }));
  p.append(h('p', { class: 'lead', text: R().status === 'final'
    ? `Recopie les montants de ton avis d’impôt ${y + 1}, reçu l’été qui suit la déclaration. Laisse vide ce qui n’y figure pas : Décote compare ligne par ligne et montre la première différence.`
    : `Ton avis ${y + 1} arrivera à l’été ${y + 1}. En attendant, tu peux recopier le résultat de la simulation officielle, ou ton avis de situation déclarative au printemps.` }));
  if (editing) p.append(h('p', { class: 'lead', text: 'La comparaison se fait avec ta propre saisie, pas avec le scénario.' }));

  const setA = (k, n) => { if (n == null) delete A[k]; else A[k] = n; save(); renderAvisResult(); };
  const rows = AVIS.map((a) => {
    const row = h('div', { class: 'fr' }, h('span', { class: 'fr-label', text: a.label }),
      h('div', { class: 'fr-ctrl' }, money(null, a.label, { decimals: a.decimals, signed: a.signed, cls: a.decimals ? 'parts' : '', value: () => (a.sign && A[a.k] != null ? Math.abs(A[a.k]) : A[a.k]), onSet: (n) => setA(a.k, n == null ? null : a.sign ? (A.soldeSign === 'refund' ? -Math.abs(n) : Math.abs(n)) : n) })));
    if (!a.sign) return row;
    const sign = h('div', { class: 'sign', role: 'radiogroup', 'aria-label': 'Sens du solde' }, [['pay', 'À payer'], ['refund', 'Remboursé']].map(([v, t]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String((A.soldeSign || 'pay') === v),
      onclick: () => { A.soldeSign = v; if (A.solde != null) A.solde = v === 'refund' ? -Math.abs(A.solde) : Math.abs(A.solde); save(); renderAvis(); },
    }, t)));
    return h('div', null, row, sign);
  });
  p.append(group(`Ton avis ${y + 1}`, card(rows)));
  p.append(h('div', { id: 'avis-result' }));
  if (Object.keys(A).some((k) => k !== 'soldeSign')) p.append(h('button', { class: 'btn btn-ghost btn-wide', type: 'button', onclick: () => {
    const before = { ...A }; D.avis[y] = {}; save(); renderAvis(); toast('Montants de l’avis effacés', () => { D.avis[y] = before; save(); renderAvis(); });
  } }, icon('trash'), 'Effacer ces montants'));
  renderAvisResult();
}
function renderAvisResult() {
  const box = $('avis-result'); if (!box) return; box.textContent = '';
  const y = Y(); const A = D.avis[y]; const L = calc(D.dossiers[y]).lines;
  const filled = AVIS.filter((a) => A[a.k] != null);
  if (!filled.length) return;
  let first = null;
  const items = AVIS.map((a) => {
    const mine = L[a.k];
    if (A[a.k] == null) return h('li', { class: 'skip' }, icon('minus'), h('span', { class: 'cmp-l', text: a.label }), h('span', { class: 'cmp-v', text: a.k === 'parts' ? String(mine).replace('.', ',') : E(mine) }), h('span', { class: 'cmp-d', text: 'pas saisi' }));
    const theirs = A[a.k]; const diff = mine - theirs;
    const tol = a.k === 'parts' ? 0.001 : 1.5;
    const st = Math.abs(diff) < 0.001 ? 'ok' : Math.abs(diff) <= tol ? 'near' : 'bad';
    if (st === 'bad' && !first) first = a;
    const fmt = (v) => (a.k === 'parts' ? String(v).replace('.', ',') : E(v));
    return h('li', { class: st }, icon(st === 'bad' ? 'alert' : st === 'near' ? 'info' : 'check-circle'),
      h('span', { class: 'cmp-l', text: a.label }), h('span', { class: 'cmp-v', text: fmt(mine) }),
      h('span', { class: 'cmp-d', text: st === 'ok' ? 'identique' : st === 'near' ? `arrondi (avis : ${fmt(theirs)})` : `avis : ${fmt(theirs)}, écart ${diff > 0 ? '+' : ''}${fmt(diff)}` }));
  });
  box.append(group('Décote, ligne par ligne', h('ul', { class: 'card rows cmp' }, items)));
  if (first) {
    const k = STEP_SECTION[first.step] ?? 0;
    box.append(h('div', { class: 'card verdict bad' }, h('h3', { text: `Première différence : ${first.label.toLowerCase()}` }),
      h('p', { text: 'Les lignes suivantes en découlent souvent. Causes possibles :' }),
      h('ul', null, first.causes.map((c) => h('li', { text: c }))),
      h('button', { class: 'btn btn-wide', type: 'button', onclick: () => { openSteps.add(first.step); showTab('calcul'); const el = $('step-' + first.step); if (el) el.scrollIntoView({ block: 'start' }); } }, icon('steps'), 'Voir l’étape du calcul'),
      h('button', { class: 'btn btn-wide', type: 'button', onclick: () => { showTab('saisie'); goSection(k); } }, icon('pen'), `Revoir « ${SECTIONS[k].chip} »`)));
  } else {
    box.append(h('div', { class: 'card verdict good' }, h('h3', { text: 'Tout concorde' }),
      h('p', { text: filled.length < 4 ? 'Les lignes saisies correspondent. Ajoute les autres pour une vérification complète.' : 'Ton avis correspond au calcul de Décote, aux arrondis près.' })));
  }
}

// ---------- Et si… ----------
const PRESETS = [
  { id: 'per', icon: 'piggy', title: 'Verser sur un PER', small: 'Se retire du revenu', ask: 'Montant versé en plus' },
  { id: 'don', icon: 'heart', title: 'Faire un don', small: '66 % ou 75 % en réduction', ask: 'Montant du don' },
  { id: 'fr', icon: 'car', title: 'Passer aux frais réels', small: 'Au lieu des 10 %', ask: 'Total des frais réels' },
  { id: 'emploi', icon: 'home', title: 'Aide à domicile', small: '50 % en crédit d’impôt', ask: 'Dépenses en plus' },
  { id: 'libre', icon: 'blank', title: 'Changer autre chose', small: 'Copie de ta saisie à modifier' },
];
function renderScenarios() {
  const p = $('page-scenarios'); p.textContent = '';
  const y = Y();
  p.append(h('h1', { class: 'page-title', text: 'Et si…' }), h('p', { class: 'lead', text: 'Essaie un changement sans toucher à ta saisie : l’écart d’impôt s’affiche tout de suite.' }));
  p.append(h('div', { class: 'presets' }, PRESETS.map((x) => h('button', { class: 'card preset', type: 'button', onclick: () => newScenario(x) }, icon(x.icon), h('b', { text: x.title }), h('small', { text: x.small })))));
  const list = D.scen[y];
  if (list.length) {
    const base = calc(D.dossiers[y]).summary;
    p.append(h('h3', { text: 'Tes scénarios' }));
    for (const s of list) {
      const r = calc(s.d).summary; const delta = r.impotNet - base.impotNet;
      p.append(h('div', { class: 'card scen' },
        h('div', { class: 'scen-top' }, h('div', { class: 'scen-name' }, s.name, s.what ? h('div', { class: 'scen-what', text: s.what }) : null)),
        h('div', { class: 'scen-res' }, h('span', { class: 'from', text: E(base.impotNet) }), icon('chevron', 'i arrow'), h('span', { class: 'to', text: E(r.impotNet) })),
        h('p', { class: 'scen-delta ' + (delta < 0 ? 'gain' : delta > 0 ? 'loss' : '') }, delta === 0 ? 'Aucun changement d’impôt.' : delta < 0 ? ['Tu paierais ', h('b', { text: E(-delta) }), ' de moins.'] : ['Tu paierais ', h('b', { text: E(delta) }), ' de plus.']),
        s.kind === 'per' ? h('div', { class: 'flag info' }, icon('info'), h('span', { text: 'L’argent d’un PER reste bloqué jusqu’à la retraite (sauf achat de ta résidence principale) et sera imposé à la sortie.' })) : null,
        h('div', { class: 'scen-actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => openCompare(s) }, 'Comparer'),
          h('button', { class: 'btn', type: 'button', onclick: () => { editing = s.id; renderAll(); showTab('saisie'); } }, icon('pen'), 'Modifier'),
          h('button', { class: 'btn btn-danger', type: 'button', 'aria-label': `Supprimer ${s.name}`, onclick: () => deleteScenario(s) }, icon('trash')))));
    }
  } else {
    p.append(h('p', { class: 'lead', text: 'Choisis un changement ci-dessus pour créer ton premier scénario.' }));
  }
}
function newScenario(x) {
  const y = Y();
  const copy = () => cleanDossier(JSON.parse(JSON.stringify(D.dossiers[y])), y);
  const add = (name, what, d) => {
    const s = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, what, kind: x.id, d };
    D.scen[y].unshift(s); save(); return s;
  };
  if (x.id === 'libre') {
    const s = add('Ma saisie modifiée', 'Change ce que tu veux dans la saisie', copy());
    editing = s.id; closeSheet(); renderAll(); showTab('saisie'); toast('Modifie les montants, puis touche Terminer');
    return;
  }
  let amount = null; let kind = 'p66';
  const err = h('p', { class: 'fr-sub', style: 'color:var(--danger)', hidden: true, text: 'Saisis un montant.' });
  const field = money(null, x.ask, { value: () => amount, onSet: (n) => { amount = n && n > 0 ? n : null; err.hidden = true; } });
  const extra = [];
  if (x.id === 'don') {
    extra.push(h('div', { class: 'sign', role: 'radiogroup', 'aria-label': 'Type de don', style: 'padding:12px 0 0' }, [['p66', 'Association (66 %)'], ['p75', 'Aide aux personnes (75 %)']].map(([v, t]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(kind === v),
      onclick: (e) => { kind = v; e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget))); },
    }, t))));
  }
  const create = () => {
    if (!amount) { err.hidden = false; return; }
    const d = copy(); let name = ''; let what = '';
    if (x.id === 'per') { d.charges.per1 += amount; name = `PER : +${E(amount)}`; what = 'Versement en plus sur ton PER'; }
    if (x.id === 'don') { if (kind === 'p75') { if (rulesFor(y).dons.splitOctobre) d.reductions.dons75b += amount; else d.reductions.dons75 += amount; } else d.reductions.dons66 += amount; name = `Don : +${E(amount)}`; what = kind === 'p75' ? 'Aide aux personnes en difficulté' : 'Association ou fondation'; }
    if (x.id === 'fr') { d.revenus.fr1On = true; d.revenus.fr1 = amount; name = `Frais réels : ${E(amount)}`; what = 'Au lieu de la déduction de 10 % (déclarant 1)'; }
    if (x.id === 'emploi') { d.credits.emploi += amount; name = `Aide à domicile : +${E(amount)}`; what = 'Dépenses en plus'; }
    const s = add(name, what, d);
    renderScenarios(); openCompare(s); // replaces the sheet's content: no history step
  };
  openSheet(x.title, [
    h('div', { class: 'card rows' }, h('div', { class: 'fr' }, h('span', { class: 'fr-label', text: x.ask }), err, h('div', { class: 'fr-ctrl' }, field))),
    extra,
    x.id === 'per' && !D.dossiers[y].charges.perPlafond1 ? h('div', { class: 'flag info' }, icon('info'), h('span', { text: 'Ton plafond PER n’est pas saisi : le scénario déduit tout le versement. Ajoute ton plafond dans la saisie (Déductions) pour un résultat juste.' })) : null,
    h('button', { class: 'btn btn-primary btn-wide', type: 'button', onclick: create }, 'Créer le scénario'),
  ]);
}
function deleteScenario(s) {
  const y = Y(); const list = D.scen[y]; const at = list.indexOf(s);
  list.splice(at, 1); if (editing === s.id) editing = null; save(); renderScenarios();
  toast('Scénario supprimé', () => { D.scen[y].splice(at, 0, s); save(); renderScenarios(); });
}
function openCompare(s) {
  const y = Y(); const a = calc(D.dossiers[y]).lines; const b = calc(s.d).lines;
  const rows = [['Revenu brut global', 'rbg'], ['Revenu imposable', 'rni'], ['Parts', 'parts'], ['Impôt du barème', 'impotBareme'], ['Décote', 'decote'], ['Réductions', 'reductions'], ['Crédits', 'credits'], ['Impôt net', 'net'], ['Solde', 'solde']];
  const fmt = (k, v) => (k === 'parts' ? String(v).replace('.', ',') : E(v));
  openSheet(s.name, [
    h('table', { class: 'vs' }, h('thead', null, h('tr', null, h('th', { text: '' }), h('th', { text: 'Ma saisie' }), h('th', { text: 'Scénario' }))),
      h('tbody', null, rows.map(([l, k]) => h('tr', { class: a[k] !== b[k] ? 'diff' : '' }, h('td', { text: l }), h('td', { class: 'n', text: fmt(k, a[k]) }), h('td', { class: 'n', text: fmt(k, b[k]) }))))),
    h('p', { class: 'about', text: 'Les lignes en vert changent avec ce scénario.' }),
    h('button', { class: 'btn btn-wide', type: 'button', onclick: () => { closeSheet(); editing = s.id; renderAll(); showTab('calcul'); } }, icon('steps'), 'Voir le calcul du scénario'),
    h('button', { class: 'btn btn-wide', type: 'button', onclick: () => { closeSheet(); editing = s.id; renderAll(); showTab('saisie'); } }, icon('pen'), 'Modifier le scénario'),
  ]);
}

// ---------- tabs and pages ----------
const PAGES = ['saisie', 'calcul', 'avis', 'scenarios'];
function renderPage() {
  if (tab === 'saisie') renderSaisie();
  if (tab === 'calcul') renderCalcul();
  if (tab === 'avis') renderAvis();
  if (tab === 'scenarios') renderScenarios();
}
function showTab(id) {
  tab = id;
  for (const k of PAGES) { $(`page-${k}`).hidden = k !== id; $(`tab-${k}`).setAttribute('aria-selected', String(k === id)); }
  renderPage();
  window.scrollTo(0, 0);
}
function renderAll() { renderYears(); renderBanner(); renderPage(); }

// ---------- settings ----------
let clearArmed = 0;
function openSettings() {
  const y = Y(); const rules = R();
  const status = h('div', { class: 'card status', id: 'update-status', hidden: true });
  const clear = h('button', { class: 'row-btn danger', type: 'button' }, icon('trash'), h('span', { text: `Effacer ma saisie ${y}` }));
  clear.addEventListener('click', () => {
    if (Date.now() - clearArmed > 4000) { clearArmed = Date.now(); clear.querySelector('span').textContent = 'Toucher encore pour effacer'; return; }
    const before = JSON.stringify({ d: D.dossiers[y], c: D.checks[y], s: D.sample[y] });
    D.dossiers[y] = blankDossier(y); D.checks[y] = {}; D.sample[y] = false; D.wiz[y] = 0; editing = null;
    save(); closeSheet(); renderAll(); showTab('saisie');
    toast(`Saisie ${y} effacée`, () => { const b = JSON.parse(before); D.dossiers[y] = cleanDossier(b.d, y); D.checks[y] = b.c; D.sample[y] = b.s; save(); renderAll(); });
  });
  openSheet('Réglages', [
    h('h3', { text: `Règles ${y}` }),
    h('div', { class: 'card rows' }, h('button', { class: 'row-btn', type: 'button', onclick: openRulesInfo }, icon(rules.status === 'final' ? 'check-circle' : 'alert'), h('span', null, rules.statusLabel, h('small', { class: 'fr-sub', style: 'display:block', text: rules.statusNote })), icon('chevron'))),
    h('h3', { text: 'Ma saisie' }),
    h('div', { class: 'card rows' },
      !D.sample[y] && isEmpty(D.dossiers[y]) ? h('button', { class: 'row-btn', type: 'button', onclick: () => { loadSample(y); closeSheet(); } }, icon('blank'), h('span', { text: 'Charger l’exemple' })) : null,
      clear),
    h('h3', { text: 'Application' }),
    h('div', { class: 'card rows' },
      h('button', { class: 'row-btn accent', type: 'button', id: 'btn-install', onclick: onInstall }, icon('install'), h('span', { text: 'Ajouter Décote à l’écran d’accueil' })),
      h('div', { class: 'set-row' }, h('span', { class: 'set-label', text: `Version ${APP_VERSION}` }), h('button', { class: 'btn', type: 'button', onclick: checkUpdates, text: 'Rechercher une mise à jour' }))),
    status,
    h('p', { class: 'about', text: 'Décote garde tes chiffres dans ce navigateur, sur ce téléphone. Rien n’est envoyé nulle part, et l’appli marche hors connexion. Ce n’est pas un service officiel : en cas de doute, le simulateur des impôts fait foi.' }),
    h('p', { class: 'about', text: 'Polices : DM Sans et Anonymous Pro, sous licence SIL Open Font License.' }),
  ]);
  updateInstall();
}
function loadSample(y) {
  D.dossiers[y] = cleanDossier(sampleDossier(y), y); D.sample[y] = true; D.checks[y] = {}; D.wiz[y] = 0; D.setup = true;
  save(); renderAll(); showTab('calcul');
}

// ---------- updates ----------
let updating = false;
async function checkUpdates() {
  const st = $('update-status'); if (!st) return;
  st.hidden = false; st.textContent = 'Recherche…';
  let info;
  try {
    const r = await fetch('version.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('http');
    info = await r.json();
  } catch {
    st.textContent = 'Pas de connexion. Réessaie quand tu seras connecté.'; return;
  }
  st.textContent = '';
  if (!(info.version > APP_VERSION)) { st.append(`Tu as la dernière version (${APP_VERSION}).`); return; }
  st.append(h('strong', { text: `La version ${info.version} est disponible.` }), info.notes ? ' ' + info.notes : '',
    h('button', { class: 'btn btn-primary', type: 'button', onclick: applyUpdate, text: 'Mettre à jour' }));
}
async function applyUpdate() {
  const st = $('update-status'); st.textContent = 'Mise à jour…';
  updating = true; save(true);
  const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
  if (!reg) { location.reload(); return; }
  try { await reg.update(); } catch { st.textContent = 'Pas de connexion. Réessaie quand tu seras connecté.'; updating = false; return; }
  const sw = reg.waiting || reg.installing;
  if (!sw) { location.reload(); return; }
  const go = () => sw.postMessage('skipWaiting');
  if (sw.state === 'installed') go();
  else sw.addEventListener('statechange', () => { if (sw.state === 'installed') go(); });
  setTimeout(() => location.reload(), 8000);
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---------- add to Home Screen ----------
let installPrompt = null; let installed = false;
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
function updateInstall() { const b = $('btn-install'); if (b) b.hidden = isStandalone() || installed; }
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; updateInstall(); });
window.addEventListener('appinstalled', () => { installPrompt = null; installed = true; updateInstall(); });
async function onInstall() {
  if (installPrompt) {
    installPrompt.prompt();
    try { const c = await installPrompt.userChoice; if (c.outcome === 'accepted') { installed = true; updateInstall(); } } catch { /* ignore */ }
    installPrompt = null; return;
  }
  openSheet('Ajouter à l’écran d’accueil', installSteps());
}
function installSteps() {
  const ua = navigator.userAgent;
  if (root.classList.contains('is-ios')) {
    const copy = h('button', { class: 'btn btn-wide', type: 'button' }, icon('copy'), h('span', { text: 'Copier le lien' }));
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(location.href.split(/[?#]/)[0]); toast('Lien copié'); } catch { toast('Copie impossible. Appuie longuement sur la barre d’adresse.'); }
    });
    return [
      h('ol', { class: 'howto' },
        h('li', null, h('span', null, 'Touche le bouton ', glyph('dots'), ' à côté de la barre d’adresse.')),
        h('li', null, h('span', null, 'Touche ', h('b', { text: 'Partager' }), ' ', glyph('share-ios'), '.')),
        h('li', null, h('span', null, 'Fais défiler et touche ', h('b', { text: 'Sur l’écran d’accueil' }), ' ', glyph('plus-square'), '.')),
        h('li', null, h('span', null, 'Laisse ', h('b', { text: 'Ouvrir comme app web' }), ' activé, puis touche ', h('b', { text: 'Ajouter' }), '.'))),
      h('p', { text: 'Ouvre ensuite Décote depuis son icône. L’icône et un onglet Safari gardent des données séparées.' }),
      h('p', { text: 'Pas de bouton Partager ? Ouvre cette page dans Safari.' }),
      copy,
    ];
  }
  if (/SamsungBrowser/.test(ua)) {
    return h('ol', { class: 'howto' },
      h('li', null, h('span', null, 'Touche le menu ', glyph('menu'), ' en bas.')),
      h('li', null, h('span', null, 'Touche ', h('b', { text: 'Ajouter page à' }), '.')),
      h('li', null, h('span', null, 'Touche ', h('b', { text: 'Écran d’accueil' }), ', puis ', h('b', { text: 'Ajouter' }), '.')));
  }
  if (/Android/.test(ua)) {
    return h('ol', { class: 'howto' },
      h('li', null, h('span', null, 'Touche ', glyph('kebab'), ' en haut à droite.')),
      h('li', null, h('span', null, 'Touche ', h('b', { text: 'Ajouter à l’écran d’accueil' }), ' ou ', h('b', { text: 'Installer l’appli' }), '.')),
      h('li', null, h('span', null, 'Touche ', h('b', { text: 'Installer' }), '.')));
  }
  return h('ol', { class: 'howto' },
    h('li', null, h('span', null, 'Dans Chrome ou Edge, clique sur l’icône d’installation à droite de la barre d’adresse.')),
    h('li', null, h('span', null, 'Dans Safari sur Mac, choisis ', h('b', { text: 'Fichier' }), ', puis ', h('b', { text: 'Ajouter au Dock' }), '.')));
}

// ---------- first launch ----------
function showWelcome() {
  const w = $('welcome'); w.hidden = false;
  $('w-start').onclick = () => { D.setup = true; save(); w.hidden = true; renderAll(); showTab('saisie'); };
  $('w-sample').onclick = () => { w.hidden = true; loadSample(Y()); renderAll(); showTab('calcul'); };
}

// ---------- start ----------
$('btn-settings').addEventListener('click', openSettings);
for (const k of PAGES) $(`tab-${k}`).addEventListener('click', () => { if (isSheetOpen()) closeSheet(); showTab(k); });
load();
renderAll();
if (!D.setup) showWelcome();
else if (!isEmpty(D.dossiers[Y()]) && D.wiz[Y()] === 0 && D.sample[Y()]) showTab('calcul');

window.DECOTE = { version: APP_VERSION, data: () => D, calc: () => calc(), showTab, renderAll }; // for tests
