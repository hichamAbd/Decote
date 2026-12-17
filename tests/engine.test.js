// Run: npm test. Checks the engine against worked examples from official and press sources.
import assert from 'node:assert/strict';
import { compute, bareme, partsOf } from '../js/engine.js';
import { rulesFor } from '../js/rules.js';
import { blankDossier, cleanDossier, sampleDossier } from '../js/model.js';

const R25 = rulesFor(2025); const R26 = rulesFor(2026);
let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ', name); }
const mk = (year, patch) => {
  const d = blankDossier(year);
  for (const [sec, vals] of Object.entries(patch)) Object.assign(d[sec], vals);
  return cleanDossier(d, year);
};
const near = (a, b, tol = 1) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

t('barème 2025: single, 30 000 € taxable -> 2 104 € (Toutsurmesfinances / JeChange example)', () => {
  const r = compute(mk(2025, { revenus: { sal1: 33333 } }), R25);
  assert.equal(r.lines.rni, 30000);
  assert.equal(r.lines.impotBareme, 2104);
  assert.equal(r.lines.decote, 0);
  assert.equal(r.lines.net, 2104);
  assert.equal(r.summary.tmi, 0.30);
});

t('barème formula of the brochure (11 % × R − 1 276 × N) matches the tranche sum', () => {
  for (const [R, N] of [[20000, 1], [45000, 2], [70000, 3], [130000, 5], [400000, 1]]) {
    const q = R / N; let f;
    if (q <= 11600) f = 0; else if (q <= 29579) f = 0.11 * R - 1276 * N; else if (q <= 84577) f = 0.30 * R - 6896.01 * N;
    else if (q <= 181917) f = 0.41 * R - 16199.48 * N; else f = 0.45 * R - 23476.16 * N;
    near(bareme(R, N, R25.bareme).total, f, 0.05);
  }
});

t('BOFiP plafonnement example: couple, 4 children, 130 000 € -> 14 366 €', () => {
  const r = compute(mk(2025, { foyer: { situation: 'couple', enfants: 4 }, revenus: { sal1: 130000 / 0.9 } }), R25);
  // salary chosen so that net is ~130 000; check the parts and the cap directly instead
  assert.equal(r.lines.parts, 5);
  const P = partsOf({ ...blankDossier(2025).foyer, situation: 'couple', enfants: 4 }, R25);
  const caps = P.items.reduce((s, i) => s + i.cap, 0);
  assert.equal(caps, 10842);
  const plaf = bareme(130000, 2, R25.bareme).total - caps;
  near(plaf, 14366, 0.5);
});

t('BOFiP complementary reduction example: 5.5 parts with an invalid child -> 10 758 €', () => {
  const f = { ...blankDossier(2025).foyer, situation: 'couple', enfants: 4, invalidesCharge: 1 };
  const P = partsOf(f, R25);
  assert.equal(P.parts, 5.5);
  const caps = P.items.reduce((s, i) => s + i.cap + i.compl, 0);
  assert.equal(caps, 7 * 1807 + 1801);
  near(bareme(130000, 2, R25.bareme).total - caps, 10758, 0.5);
});

t('engine applies the plafonnement end to end (couple, 4 children, 130 000 € taxable)', () => {
  // 1AJ such that 1AJ − 10 % = 130 000: 144 444 − 14 444
  const r = compute(mk(2025, { foyer: { situation: 'couple', enfants: 4 }, revenus: { sal1: 144444 } }), R25);
  assert.equal(r.lines.rni, 130000);
  assert.equal(r.lines.impotBareme, 14366);
  assert.ok(r.steps.some((s) => s.id === 'plafonnement'));
});

t('décote example (economie.gouv): couple, tax 2 326,17 € -> décote 430 €', () => {
  // Find a couple income giving 2 326.17 before décote: 2 parts, 11 % bracket: R*0.11 - 2552 = 2326.17
  const R = (2326.17 + 1276 * 2) / 0.11; // 44 347
  const b = bareme(Math.round(R), 2, R25.bareme).total;
  const dec = 1483 - 0.4525 * b;
  near(dec, 430.41, 1);
});

t('Selectra example: retired single, 31 580 € pensions -> 1 565 €', () => {
  const r = compute(mk(2025, { foyer: { senior1: true }, revenus: { pen1: 31580 } }), R25);
  assert.equal(r.lines.rbg, 28422);
  assert.equal(r.lines.rni, 27011);
  assert.equal(r.lines.net, 1565);
});

t('parts: usual family cases', () => {
  const P = (f) => partsOf({ ...blankDossier(2025).foyer, ...f }, R25).parts;
  assert.equal(P({ situation: 'celib' }), 1);
  assert.equal(P({ situation: 'celib', enfants: 1 }), 1.5);
  assert.equal(P({ situation: 'celib', enfants: 1, caseT: true }), 2);
  assert.equal(P({ situation: 'divorce', enfants: 2, caseT: true }), 2.5);
  assert.equal(P({ situation: 'couple' }), 2);
  assert.equal(P({ situation: 'couple', enfants: 2 }), 3);
  assert.equal(P({ situation: 'couple', enfants: 3 }), 4);
  assert.equal(P({ situation: 'couple', alternes: 2 }), 2.5);
  assert.equal(P({ situation: 'couple', enfants: 1, alternes: 1 }), 2.75);
  assert.equal(P({ situation: 'veuf', enfants: 1 }), 2.5);
  assert.equal(P({ situation: 'veuf', enfants: 2 }), 3);
  assert.equal(P({ situation: 'celib', caseL: true }), 1.5);
  assert.equal(P({ situation: 'celib', alternes: 2, caseT: true }), 2);
  assert.equal(P({ situation: 'celib', alternes: 1, caseT: true }), 1.5);
  assert.equal(P({ situation: 'celib', enfants: 1, alternes: 1, caseT: true }), 2.25);
  assert.equal(P({ situation: 'couple', invalide1: true, invalide2: true }), 3);
});

t('parent isolé cap: 1st child part capped at 4 262 €', () => {
  const P = partsOf({ ...blankDossier(2025).foyer, situation: 'celib', enfants: 1, caseT: true }, R25);
  assert.equal(P.items.reduce((s, i) => s + i.cap, 0), 4262);
  const P2 = partsOf({ ...blankDossier(2025).foyer, situation: 'celib', alternes: 2, caseT: true }, R25);
  assert.equal(P2.items.reduce((s, i) => s + i.cap, 0), 4262);
});

t('salary deduction: minimum, ceiling, and frais réels', () => {
  let r = compute(mk(2025, { revenus: { sal1: 3000 } }), R25);
  assert.equal(r.lines.rbg, 3000 - 509);
  r = compute(mk(2025, { revenus: { sal1: 200000 } }), R25);
  assert.equal(r.lines.rbg, 200000 - 14555);
  r = compute(mk(2025, { revenus: { sal1: 40000, fr1On: true, fr1: 6000 } }), R25);
  assert.equal(r.lines.rbg, 34000);
});

t('pensions: 10 % with per-person minimum and household ceiling', () => {
  let r = compute(mk(2025, { revenus: { pen1: 60000 } }), R25);
  assert.equal(r.lines.rbg, 60000 - 4439);
  r = compute(mk(2025, { revenus: { pen1: 2000 } }), R25);
  assert.equal(r.lines.rbg, 2000 - 454);
  r = compute(mk(2026, { revenus: { pen1: 30000 } }), R26);
  assert.equal(r.lines.rbg, 30000 - 1000);
  r = compute(mk(2026, { foyer: { nonImposablePrec: true }, revenus: { pen1: 30000 } }), R26);
  assert.equal(r.lines.rbg, 30000 - 3000);
});

t('PER within the plafond, pension to an adult child capped', () => {
  const r = compute(mk(2025, { revenus: { sal1: 50000 }, charges: { per1: 6000, perPlafond1: 4637, pa1: 8000 } }), R25);
  assert.equal(r.lines.rni, 45000 - 4637 - 6855);
});

t('dons: 75 % then 66 % within 20 % of taxable income', () => {
  const r = compute(mk(2026, { revenus: { sal1: 50000 }, reductions: { dons75: 2500, dons66: 100 } }), R26);
  // 2 000 × 75 % + (500 + 100) × 66 % = 1 500 + 396
  assert.equal(r.lines.reductions, 1896);
});

t('2025 dons before/after 14 October (service-public example: 1 000 € at 75 %, 200 € at 66 %)', () => {
  const r = compute(mk(2025, { revenus: { sal1: 50000 }, reductions: { dons75: 1200 } }), R25);
  assert.equal(r.lines.reductions, 750 + 132);
});

t('credits: emploi à domicile and garde are refundable; 61 € threshold', () => {
  const r = compute(mk(2025, { revenus: { sal1: 15000 }, credits: { emploi: 2000 } }), R25);
  // tiny tax under 61 € is not collected; the 1 000 € credit is refunded
  assert.ok(r.lines.net <= -1000 + 0.5);
  const r2 = compute(mk(2025, { foyer: { enfants: 1 }, revenus: { sal1: 40000 }, credits: { garde1: 5000 } }), R25);
  assert.equal(r2.lines.credits, 1750);
});

t('solde: net − prélevé + avance', () => {
  const r = compute(mk(2025, { revenus: { sal1: 33333 }, pas: { preleve: 2000, avance: 100 } }), R25);
  assert.equal(r.lines.solde, 2104 - 2000 + 100);
});

t('2026 barème (budget 2027, +2.2 %): 30 000 € taxable', () => {
  const b = bareme(30000, 1, R26.bareme).total;
  // 11 % × (30 000 − 11 855) = 1 995.95
  assert.equal(Math.round(b), 1996);
});

t('2026: frais de scolarité no longer reduce the tax', () => {
  const r = compute(mk(2026, { foyer: { situation: 'couple', enfants: 2 }, revenus: { sal1: 60000 }, reductions: { lycee: 1 } }), R26);
  assert.equal(r.lines.reductions, 0);
  const r25 = compute(mk(2025, { foyer: { situation: 'couple', enfants: 2 }, revenus: { sal1: 60000 }, reductions: { lycee: 1 } }), R25);
  assert.equal(r25.lines.reductions, 153);
});

t('sample file is consistent', () => {
  const r = compute(cleanDossier(sampleDossier(2025), 2025), R25);
  assert.equal(r.lines.rni, 30000);
  assert.ok(r.steps.length >= 8);
  for (const s of r.steps) assert.ok(s.title && s.why && s.source && s.source.url, s.id);
});

console.log(`\n${n} tests passed`);
