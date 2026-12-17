// Décote: the calculation, as a list of steps a person can check one by one.
// Pure functions: no page, no storage. compute(dossier, rules) -> { lines, steps, summary }.
// Amounts are kept to the cent inside a step and shown rounded to the euro, the way the avis shows them.

import { SOURCES } from './rules.js';

export const eur = (x) => Math.sign(x) * Math.round(Math.abs(x) + 1e-9); // 0.50 counts as 1
const min = Math.min; const max = Math.max;

/** Tax from the barème for `revenu` shared over `parts` parts. */
export function bareme(revenu, parts, tranches) {
  const q = parts > 0 ? revenu / parts : 0;
  let lo = 0; let perPart = 0; const rows = [];
  for (const t of tranches) {
    const hi = t.upto;
    const slice = max(0, min(q, hi) - lo);
    const tax = slice * t.rate;
    rows.push({ lo, hi, rate: t.rate, slice, tax });
    perPart += tax;
    lo = hi;
    if (q <= hi) break;
  }
  const top = rows.filter((r) => r.slice > 0).pop();
  return { q, perPart, total: perPart * parts, rows, tmi: top ? top.rate : 0 };
}

/** Number of parts, with each extra piece and its cap for the plafonnement. */
export function partsOf(f, rules) {
  const P = rules.qf.demiPart; // cap for one half-part
  const sit = f.situation;
  const couple = sit === 'couple';
  const veuf = sit === 'veuf';
  const single = sit === 'celib' || sit === 'divorce';
  const children = f.enfants + f.alternes;
  const base = couple ? 2 : 1;
  const items = []; // { label, parts, cap, compl, cases }

  if (veuf && children > 0) {
    items.push({ label: 'Veuf ou veuve avec enfant à charge', parts: 1, cap: 2 * P, compl: rules.qf.complVeuf, cases: ['V'] });
  }
  // Children: full-time ones rank first; the 1st and 2nd bring ½ part, the next ones 1 part; shared custody halves it.
  let rank = 0;
  for (let i = 0; i < f.enfants; i++) {
    rank++; const p = rank <= 2 ? 0.5 : 1;
    items.push({ label: `${rank}${rank === 1 ? 'er' : 'e'} enfant à charge`, parts: p, cap: p * 2 * P, compl: 0, cases: ['F'], child: true });
  }
  for (let i = 0; i < f.alternes; i++) {
    rank++; const p = (rank <= 2 ? 0.5 : 1) / 2;
    items.push({ label: `${rank}${rank === 1 ? 'er' : 'e'} enfant, en résidence alternée`, parts: p, cap: p * 2 * P, compl: 0, cases: ['H'], child: true });
  }
  // Single parent living alone with the children (case T).
  if (single && f.caseT && children > 0) {
    if (f.enfants > 0) {
      // The 1st child's whole part (½ child + ½ case T) is capped at parentIsole instead of 2 × P.
      items.push({ label: 'Parent isolé (case T)', parts: 0.5, cap: rules.qf.parentIsole - P, compl: 0, cases: ['T'] });
    } else {
      // Only shared-custody children: ¼ part for each of the first two, each child's ½ part capped at parentIsole / 2.
      const n = min(2, f.alternes);
      for (let i = 0; i < n; i++) items.push({ label: 'Parent isolé (case T), enfant en alternance', parts: 0.25, cap: rules.qf.parentIsole / 2 - P / 2, compl: 0, cases: ['T'] });
    }
  }
  // Dependants holding an invalidity card.
  for (let i = 0; i < f.invalidesCharge; i++) items.push({ label: 'Enfant titulaire d’une carte d’invalidité', parts: 0.5, cap: P, compl: rules.qf.complInvalid, cases: ['G'] });
  for (let i = 0; i < f.invalidesAlternes; i++) items.push({ label: 'Enfant invalide en résidence alternée', parts: 0.25, cap: P / 2, compl: rules.qf.complInvalid / 2, cases: ['I'] });
  // Invalidity or ancien combattant of the declarants (one half-part per person at most).
  const people = couple ? [1, 2] : [1];
  let personal = 0;
  for (const n of people) {
    if (f['invalide' + n]) { items.push({ label: n === 1 ? 'Vous : carte d’invalidité' : 'Conjoint : carte d’invalidité', parts: 0.5, cap: P, compl: rules.qf.complInvalid, cases: [n === 1 ? 'P' : 'F'] }); personal++; }
    else if (f['combattant' + n]) { items.push({ label: n === 1 ? 'Vous : plus de 74 ans, carte du combattant' : 'Conjoint : plus de 74 ans, carte du combattant', parts: 0.5, cap: P, compl: rules.qf.complInvalid, cases: ['W'] }); personal++; }
  }
  if (!couple && personal > 1) items.splice(items.length - 1, 1); // a single person gets one at most
  // Case L: living alone, no dependants, raised a child for at least 5 years. Not with invalidity.
  if (!couple && children === 0 && f.caseL && personal === 0) {
    items.push({ label: 'Vivant seul·e, ayant élevé un enfant (case L)', parts: 0.5, cap: rules.qf.caseL, compl: 0, cases: ['L'] });
  }
  const extra = items.reduce((s, i) => s + i.parts, 0);
  return { base, parts: base + extra, items, extra };
}

const S = SOURCES;
const fmtPct = (r) => `${Math.round(r * 1000) / 10} %`.replace('.', ',');

/**
 * Runs the whole calculation. Returns:
 *  lines: the figures an avis shows (for the comparison), already rounded to the euro;
 *  steps: [{ id, title, value, valueLabel, rows, cases, why, source, flags, viz }];
 *  summary: { impotNet, solde, tmi, tauxMoyen, ... }.
 */
export function compute(d, rules) {
  const f = d.foyer; const R = d.revenus; const C = d.charges; const Rd = d.reductions; const Cr = d.credits; const pas = d.pas;
  const couple = f.situation === 'couple';
  const steps = [];
  const persons = [{ n: 1, label: couple ? 'Déclarant 1' : 'Vous', sal: 'sal1', fr: 'fr1', frOn: 'fr1On', salCase: '1AJ', frCase: '1AK', pen: 'pen1', penCase: '1AS', syn: '7AC' }];
  if (couple) persons.push({ n: 2, label: 'Déclarant 2', sal: 'sal2', fr: 'fr2', frOn: 'fr2On', salCase: '1BJ', frCase: '1BK', pen: 'pen2', penCase: '1BS', syn: '7AE' });
  if (R.pac) persons.push({ n: 3, label: 'Personne à charge', sal: 'sal3', fr: 'fr3', frOn: 'fr3On', salCase: '1CJ', frCase: '1CK', pen: null, syn: '7AG' });

  // ---------- 1. Salaries ----------
  const salRows = []; const salFlags = []; let salNet = 0; let salTotal = 0;
  for (const p of persons) {
    const s = R[p.sal]; if (!s) continue;
    salTotal += s;
    const forfait = eur(min(s, min(rules.salaires.max, max(rules.salaires.min, s * rules.salaires.taux))));
    let ded; let how;
    if (R[p.frOn]) {
      ded = min(R[p.fr], s); how = `frais réels (case ${p.frCase})`;
      if (R[p.fr] > s) salFlags.push({ tone: 'warn', text: `${p.label} : les frais réels dépassent le salaire. Décote les limite au salaire ; vérifie ce cas sur le simulateur officiel.` });
      if (R[p.fr] < forfait) salFlags.push({ tone: 'warn', text: `${p.label} : tes frais réels (${E(R[p.fr])}) sont plus bas que le forfait de 10 % (${E(forfait)}). Le forfait serait plus avantageux.` });
    } else {
      ded = forfait;
      const raw = s * rules.salaires.taux;
      how = raw < rules.salaires.min ? `minimum de ${E(rules.salaires.min)}` : raw > rules.salaires.max ? `plafond de ${E(rules.salaires.max)}` : '10 %';
      salFlags.push({ tone: 'info', text: `${p.label} : les frais réels ne valent le coup que s’ils dépassent ${E(forfait)}.` });
    }
    const net = s - ded; salNet += net;
    salRows.push({ label: `${p.label} : salaire (case ${p.salCase})`, value: s });
    salRows.push({ label: `− déduction ${how}`, value: -ded, sub: true });
    salRows.push({ label: `= salaire net imposable`, value: net, sum: true });
  }
  if (salTotal > 0) {
    steps.push({
      id: 'salaires', title: 'Salaires après frais professionnels', value: salNet,
      rows: salRows, cases: persons.filter((p) => R[p.sal]).flatMap((p) => R[p.frOn] ? [p.salCase, p.frCase] : [p.salCase]),
      why: `Le fisc retire de chaque salaire 10 % pour les frais du travail (trajets, repas…), au minimum ${E(rules.salaires.min)} et au maximum ${E(rules.salaires.max)} par personne. Tu peux à la place déclarer tes frais réels, avec justificatifs.`,
      source: S.frais, flags: salFlags,
    });
  }

  // ---------- 2. Pensions ----------
  let penTotal = 0; let penNet = 0;
  const penPersons = persons.filter((p) => p.pen && R[p.pen] > 0);
  if (penPersons.length) {
    const rows = []; let abat = 0;
    for (const p of penPersons) {
      const v = R[p.pen]; penTotal += v;
      const a = max(v * rules.pensions.taux, min(rules.pensions.min, v));
      abat += a;
      rows.push({ label: `${p.label} : pensions (case ${p.penCase})`, value: v });
      rows.push({ label: `10 % (au moins ${E(rules.pensions.min)})`, value: -eur(a), sub: true });
    }
    let ceiling = rules.pensions.max; let ceilNote = '';
    if (rules.pensions.maxNonImposable && f.nonImposablePrec) { ceiling = rules.pensions.maxNonImposable; ceilNote = ' (foyer non imposable l’an dernier : ancien plafond)'; }
    const capped = abat > ceiling;
    const abatF = eur(min(abat, ceiling));
    if (capped) rows.push({ label: `abattement limité au plafond du foyer${ceilNote}`, value: -abatF, sub: true });
    penNet = penTotal - abatF;
    rows.push({ label: '= pensions nettes imposables', value: penNet, sum: true });
    const flags = [];
    if (rules.pensions.maxNonImposable) flags.push({ tone: 'info', text: `Depuis le budget 2027, le plafond de cet abattement est de ${E(rules.pensions.max)} par foyer (${E(rules.pensions.maxNonImposable)} estimés si ton impôt sur les revenus ${rules.year - 1} était sous 61 €).` });
    steps.push({
      id: 'pensions', title: 'Retraites après abattement de 10 %', value: penNet, rows, cases: penPersons.map((p) => p.penCase),
      why: `Les pensions de retraite ont leur propre abattement de 10 %, avec un minimum de ${E(rules.pensions.min)} par retraité et un plafond pour tout le foyer.`,
      source: S.pensions, flags,
    });
  }

  // ---------- 3. Revenu brut global ----------
  const rbg = eur(salNet + penNet);
  steps.push({
    id: 'rbg', title: 'Revenu brut global', value: rbg,
    rows: [
      ...(salTotal ? [{ label: 'Salaires nets', value: salNet }] : []),
      ...(penTotal ? [{ label: 'Pensions nettes', value: penNet }] : []),
      { label: '= revenu brut global', value: rbg, sum: true },
    ],
    cases: [], why: 'C’est la somme de tes revenus après leurs déductions propres. Ton avis d’impôt l’affiche sous ce nom.',
    source: S.calcul, flags: rbg === 0 ? [{ tone: 'info', text: 'Aucun revenu saisi pour l’instant.' }] : [], avis: 'rbg',
  });

  // ---------- 4. Charges déductibles ----------
  const chRows = []; const chFlags = []; let charges = 0; const chCases = [];
  const per = [C.per1, couple ? C.per2 : 0]; const plaf = [C.perPlafond1, couple ? C.perPlafond2 : 0];
  if (per[0] + per[1] > 0) {
    let ded;
    if (plaf[0] + plaf[1] === 0) {
      ded = per[0] + per[1];
      chFlags.push({ tone: 'warn', text: 'Plafond épargne retraite non saisi : Décote déduit tout le versement PER. Le plafond figure sur ton avis d’impôt de l’an dernier.' });
    } else if (couple && C.mutualise) {
      ded = min(per[0] + per[1], plaf[0] + plaf[1]);
    } else {
      ded = min(per[0], plaf[0] || per[0]) + min(per[1], plaf[1] || per[1]);
    }
    if (ded < per[0] + per[1]) chFlags.push({ tone: 'warn', text: `Tu as versé ${E(per[0] + per[1])} sur ton PER mais ton plafond n’en laisse déduire que ${E(ded)}.` });
    charges += ded; chCases.push('6NS', ...(couple && per[1] ? ['6NT'] : []), ...(couple && C.mutualise ? ['6QR'] : []));
    chRows.push({ label: 'Versements PER déductibles', value: -ded });
  }
  for (const [k, cs, lbl] of [['pa1', '6GI', '1er enfant majeur'], ['pa2', '6GJ', '2e enfant majeur']]) {
    if (!C[k]) continue;
    const ded = min(C[k], rules.pensionMajeur);
    if (ded < C[k]) chFlags.push({ tone: 'warn', text: `Pension au ${lbl} limitée à ${E(rules.pensionMajeur)}.` });
    charges += ded; chCases.push(cs);
    chRows.push({ label: `Pension alimentaire, ${lbl}`, value: -ded });
  }
  if (C.paAutre) { charges += C.paAutre; chCases.push('6GU'); chRows.push({ label: 'Autres pensions alimentaires', value: -C.paAutre }); }
  const rng = max(0, rbg - charges);
  if (charges > 0) {
    steps.push({
      id: 'charges', title: 'Charges déductibles', value: rng,
      rows: [{ label: 'Revenu brut global', value: rbg }, ...chRows, { label: '= revenu net global', value: rng, sum: true }],
      cases: chCases,
      why: 'Certaines dépenses se retirent du revenu avant le calcul : les versements sur un PER (dans la limite de ton plafond) et les pensions alimentaires versées.',
      source: C.paAutre || C.pa1 || C.pa2 ? S.pensionAlim : S.per, flags: chFlags,
    });
  }

  // ---------- 5. Abattement personnes âgées ou invalides ----------
  const eligibles = (f.senior1 || f.invalide1 ? 1 : 0) + (couple && (f.senior2 || f.invalide2) ? 1 : 0);
  let abatAge = 0;
  if (eligibles > 0) {
    const a = rng <= rules.ages.seuil1 ? rules.ages.abat1 : rng <= rules.ages.seuil2 ? rules.ages.abat2 : 0;
    abatAge = min(rng, a * eligibles);
    steps.push({
      id: 'ages', title: 'Abattement âge ou invalidité', value: rng - abatAge,
      rows: [
        { label: 'Revenu net global', value: rng },
        { label: `${eligibles} personne${eligibles > 1 ? 's' : ''} concernée${eligibles > 1 ? 's' : ''} × ${E(a)}`, value: -abatAge, sub: true },
        { label: '= revenu imposable', value: rng - abatAge, sum: true },
      ],
      cases: [], why: `Si tu es né·e en ${rules.ages.bornBy} ou avant, ou invalide, et que le revenu net global du foyer ne dépasse pas ${E(rules.ages.seuil1)}, le fisc retire ${E(rules.ages.abat1)} par personne concernée ; ${E(rules.ages.abat2)} jusqu’à ${E(rules.ages.seuil2)} ; rien au-delà.`,
      source: S.ages, flags: a === 0 ? [{ tone: 'info', text: `Revenu au-dessus de ${E(rules.ages.seuil2)} : pas d’abattement.` }] : [],
    });
  }
  const rni = eur(max(0, rng - abatAge));

  // ---------- 6. Parts ----------
  const P = partsOf(f, rules);
  const sitLabel = { celib: 'Célibataire', couple: 'Couple marié ou pacsé', divorce: 'Divorcé·e ou séparé·e', veuf: 'Veuf ou veuve' }[f.situation];
  const partRows = [{ label: `${sitLabel}`, value: P.base, unit: 'parts' }, ...P.items.map((i) => ({ label: i.label, value: i.parts, unit: 'parts', sub: true })), { label: '= nombre de parts', value: P.parts, unit: 'parts', sum: true }];
  const partFlags = [];
  if ((f.situation === 'celib' || f.situation === 'divorce') && (f.enfants + f.alternes) > 0 && !f.caseT) partFlags.push({ tone: 'info', text: 'Tu vis seul·e avec tes enfants ? La case T ajoute une demi-part.' });
  steps.push({
    id: 'parts', title: 'Nombre de parts', value: P.parts, unit: 'parts', rows: partRows,
    cases: [...new Set(P.items.flatMap((i) => i.cases))],
    why: 'Le revenu est partagé entre les membres du foyer : 1 part par adulte seul, 2 pour un couple, ½ part pour chacun des deux premiers enfants, 1 part à partir du troisième. La résidence alternée divise par deux.',
    source: S.brochure, flags: partFlags, avis: 'parts',
  });

  // ---------- 7. Quotient familial + 8. Barème ----------
  const B = bareme(rni, P.parts, rules.bareme);
  const trancheRows = B.rows.map((r) => ({
    label: `${fmtPct(r.rate)} de ${E(r.lo)} à ${r.hi === Infinity ? '…' : E(r.hi)}`,
    detail: `${E(r.slice, true)} × ${fmtPct(r.rate)}`,
    value: r.tax, cents: true,
  }));
  steps.push({
    id: 'quotient', title: 'Revenu par part', value: B.q,
    rows: [{ label: 'Revenu imposable', value: rni }, { label: `÷ ${num(P.parts)} part${P.parts > 1 ? 's' : ''}`, value: null, sub: true }, { label: '= quotient familial', value: B.q, cents: true, sum: true }],
    cases: [], why: 'On divise le revenu imposable par le nombre de parts : c’est sur ce montant, par part, que le barème s’applique.',
    source: S.bareme, flags: [], avis: 'rni',
  });
  steps.push({
    id: 'bareme', title: 'Barème, tranche par tranche', value: B.total,
    rows: [...trancheRows, { label: 'Impôt pour une part', value: B.perPart, cents: true, sum: true }, { label: `× ${num(P.parts)} part${P.parts > 1 ? 's' : ''}`, value: B.total, cents: true, sum: true }],
    cases: [], why: 'Chaque tranche du revenu par part est taxée à son propre taux. Passer dans une tranche plus haute ne taxe davantage que la partie au-dessus du seuil.',
    source: S.bareme, flags: [], viz: { type: 'tranches', q: B.q, rows: B.rows, bareme: rules.bareme },
  });

  // ---------- 9. Plafonnement du quotient familial ----------
  let impotQF = B.total; let tmi = B.tmi; let compl = 0;
  if (P.extra > 0) {
    const Bb = bareme(rni, P.base, rules.bareme);
    const caps = P.items.reduce((s, i) => s + i.cap, 0);
    const complMax = P.items.reduce((s, i) => s + i.compl, 0);
    const plafonne = Bb.total - caps;
    const rows = [
      { label: `Impôt calculé avec ${num(P.base)} part${P.base > 1 ? 's' : ''}`, value: Bb.total, cents: true },
      ...P.items.map((i) => ({ label: `− avantage max : ${i.label}`, value: -i.cap, cents: true, sub: true })),
      { label: '= impôt minimum après plafonnement', value: max(0, plafonne), cents: true, sum: true },
      { label: `Impôt calculé avec ${num(P.parts)} part${P.parts > 1 ? 's' : ''}`, value: B.total, cents: true },
    ];
    const flags = [];
    if (plafonne > B.total) {
      compl = min(complMax, plafonne - B.total);
      impotQF = plafonne - compl;
      tmi = Bb.tmi;
      flags.push({ tone: 'warn', text: `Le plafonnement s’applique : les demi-parts ne peuvent pas faire baisser l’impôt de plus de ${E(caps)}.` });
      if (compl > 0) rows.push({ label: '− réduction complémentaire', value: -compl, cents: true, sub: true });
    } else {
      flags.push({ tone: 'good', text: 'Pas de plafonnement : l’avantage de tes parts reste sous la limite.' });
    }
    rows.push({ label: '= impôt retenu (le plus élevé des deux)', value: impotQF, cents: true, sum: true });
    steps.push({
      id: 'plafonnement', title: 'Plafonnement des parts', value: impotQF, rows, cases: [],
      why: `Chaque demi-part en plus ne peut faire gagner que ${E(rules.qf.demiPart)} au maximum (règles spéciales pour la case T, la case L, l’invalidité et les veufs). On compare donc avec l’impôt de base, diminué de ces maximums.`,
      source: S.plafonnement, flags,
    });
  }
  const impotBareme = eur(impotQF);

  // ---------- 10. Décote ----------
  const dc = rules.decote;
  const seuil = couple ? dc.coupleSeuil : dc.seulSeuil; const forfait = couple ? dc.coupleForfait : dc.seulForfait;
  let decote = 0;
  if (impotQF > 0 && impotQF < seuil) decote = min(impotQF, max(0, forfait - dc.taux * impotQF));
  const decoteE = eur(decote);
  const apresDecote = max(0, impotBareme - decoteE);
  steps.push({
    id: 'decote', title: 'Décote', value: apresDecote,
    rows: impotQF > 0 && impotQF < seuil
      ? [{ label: 'Impôt avant décote', value: impotBareme }, { label: `Décote = ${E(forfait)} − 45,25 % × ${E(impotQF, true)}`, value: -decoteE, sub: true }, { label: '= impôt après décote', value: apresDecote, sum: true }]
      : [{ label: 'Impôt avant décote', value: impotBareme }, { label: impotQF === 0 ? 'Pas d’impôt : pas de décote' : `Au-dessus de ${E(seuil)} : pas de décote`, value: 0, sub: true }, { label: '= impôt après décote', value: apresDecote, sum: true }],
    cases: [], why: `Les petits impôts sont allégés : si l’impôt est sous ${E(seuil)} (${couple ? 'couple' : 'personne seule'}), on retire ${E(forfait)} moins 45,25 % de l’impôt.`,
    source: S.decote, flags: [], avis: 'decote',
  });

  // ---------- 11. Réductions d'impôt ----------
  const redRows = []; const redFlags = []; let reductions = 0; const redCases = [];
  const d75raw = Rd.dons75 + (rules.dons.splitOctobre ? Rd.dons75b : 0);
  let d75 = 0; let d75over = 0;
  if (d75raw > 0) {
    if (rules.dons.splitOctobre) {
      const before = min(Rd.dons75, rules.dons.plafond75Avant);
      const after = min(Rd.dons75b, rules.dons.plafond75 - before);
      d75 = before + after; d75over = d75raw - d75;
    } else { d75 = min(d75raw, rules.dons.plafond75); d75over = d75raw - d75; }
    const r = d75 * rules.dons.taux75;
    reductions += r; redCases.push('7UD');
    redRows.push({ label: `Dons aide aux personnes : ${E(d75)} × 75 %`, value: -r, cents: true });
    if (rules.dons.splitOctobre) redFlags.push({ tone: 'info', text: `2025 : les dons à 75 % sont retenus jusqu’à ${E(rules.dons.plafond75Avant)} avant le 14 octobre et ${E(rules.dons.plafond75)} au total. Si tu as donné avant et après cette date, compare avec le simulateur officiel.` });
  }
  const d66raw = Rd.dons66 + d75over;
  if (d66raw > 0) {
    const lim = rni * rules.dons.limite66;
    const d66 = min(d66raw, lim);
    const r = d66 * rules.dons.taux66;
    reductions += r; redCases.push('7UF');
    redRows.push({ label: `Autres dons : ${E(d66)} × 66 %`, value: -r, cents: true });
    if (d75over) redFlags.push({ tone: 'info', text: `${E(d75over)} de dons au-delà du plafond à 75 % passent à 66 %.` });
    if (d66 < d66raw) redFlags.push({ tone: 'warn', text: `Les dons à 66 % sont limités à 20 % du revenu imposable (${E(lim)}). Le reste (${E(d66raw - d66)}) se reporte sur les 5 années suivantes.` });
  }
  if (rules.scolarite) {
    const sc = rules.scolarite;
    const s = Rd.college * sc.college + Rd.lycee * sc.lycee + Rd.sup * sc.sup + (Rd.collegeAlt * sc.college + Rd.lyceeAlt * sc.lycee + Rd.supAlt * sc.sup) / 2;
    if (s > 0) { reductions += s; redCases.push('7EA', '7EC', '7EF'); redRows.push({ label: 'Frais de scolarité (collège, lycée, études)', value: -s }); }
  } else if (Rd.college + Rd.lycee + Rd.sup + Rd.collegeAlt + Rd.lyceeAlt + Rd.supAlt > 0) {
    redFlags.push({ tone: 'warn', text: 'La réduction pour frais de scolarité est supprimée depuis les revenus 2026 (budget 2027).' });
  }
  const redE = eur(reductions);
  const redUsed = min(redE, apresDecote);
  if (redE > apresDecote && redE > 0) redFlags.push({ tone: 'warn', text: `Les réductions (${E(redE)}) dépassent l’impôt : seuls ${E(redUsed)} servent, le reste est perdu (sauf report des dons).` });
  const apresRed = apresDecote - redUsed;
  if (redE > 0) {
    steps.push({
      id: 'reductions', title: 'Réductions d’impôt', value: apresRed,
      rows: [{ label: 'Impôt après décote', value: apresDecote }, ...redRows, ...(redE > apresDecote ? [{ label: 'limitées à l’impôt', value: -redUsed, sub: true }] : []), { label: '= impôt après réductions', value: apresRed, sum: true }],
      cases: [...new Set(redCases)], why: 'Une réduction diminue l’impôt, mais jamais en dessous de zéro : ce qui dépasse n’est pas remboursé.',
      source: S.dons, flags: redFlags, avis: 'reductions',
    });
  }

  // ---------- 12. Seuil de 61 € ----------
  const sousSeuil = apresRed > 0 && apresRed < rules.recouvrement;
  const impotDu = sousSeuil ? 0 : apresRed;
  if (sousSeuil) {
    steps.push({
      id: 'seuil', title: 'Seuil de 61 €', value: 0,
      rows: [{ label: 'Impôt après réductions', value: apresRed }, { label: `sous ${E(rules.recouvrement)} : non réclamé`, value: -apresRed, sub: true }, { label: '= impôt réclamé', value: 0, sum: true }],
      cases: [], why: `Un impôt de moins de ${E(rules.recouvrement)} (avant crédits d’impôt) n’est pas réclamé. Les crédits d’impôt, eux, restent remboursés.`,
      source: S.recouvrement, flags: [],
    });
  }

  // ---------- 13. Crédits d'impôt ----------
  const crRows = []; const crFlags = []; let credits = 0; const crCases = []; let niches = 0;
  const kids = f.enfants + f.alternes / 2;
  if (Cr.emploi > 0) {
    const E1 = rules.emploi;
    const seniors = (f.senior1 ? 1 : 0) + (couple && f.senior2 ? 1 : 0);
    let plafondE;
    if (Cr.emploiInvalide) plafondE = E1.invalide;
    else if (Cr.emploiPremiere) plafondE = min(E1.maxPremiere, E1.basePremiere + E1.majoration * (f.enfants + seniors) + (E1.majoration / 2) * f.alternes);
    else plafondE = min(E1.max, E1.base + E1.majoration * (f.enfants + seniors) + (E1.majoration / 2) * f.alternes);
    const net = max(0, Cr.emploi - Cr.emploiAides);
    const base = min(net, plafondE);
    const c = base * E1.taux;
    credits += c; niches += c; crCases.push('7DB', ...(Cr.emploiPremiere ? ['7DQ'] : []), ...(Cr.emploiInvalide ? ['7DG'] : []));
    crRows.push({ label: `Emploi à domicile : ${E(base)} × 50 %`, value: -c, cents: true });
    if (base < net) crFlags.push({ tone: 'warn', text: `Emploi à domicile : dépenses retenues jusqu’à ${E(plafondE)}.` });
    crFlags.push({ tone: 'info', text: 'Emploi à domicile : certains services ont leur propre limite (petit jardinage 5 000 €, bricolage 500 €, informatique 3 000 €).' });
  }
  const gardes = [[Cr.garde1, Cr.gardeAlt1, '7GA', '7GE'], [Cr.garde2, Cr.gardeAlt2, '7GB', '7GF'], [Cr.garde3, Cr.gardeAlt3, '7GC', '7GG']];
  let gardeC = 0;
  for (const [m, alt, c1, c2] of gardes) {
    if (!m) continue;
    const pl = alt ? rules.garde.plafond / 2 : rules.garde.plafond;
    const b = min(m, pl);
    gardeC += b * rules.garde.taux; crCases.push(alt ? c2 : c1);
    if (b < m) crFlags.push({ tone: 'warn', text: `Garde d’enfant : frais retenus jusqu’à ${E(pl)} par enfant.` });
  }
  if (gardeC > 0) { credits += gardeC; niches += gardeC; crRows.push({ label: 'Garde d’enfants de moins de 6 ans : 50 %', value: -gardeC, cents: true }); }
  let synC = 0;
  for (const p of persons) {
    const v = Cr['syn' + p.n]; if (!v) continue;
    if (R[p.frOn]) { crFlags.push({ tone: 'warn', text: `${p.label} : avec les frais réels, la cotisation syndicale se met dans les frais réels, pas en crédit d’impôt.` }); continue; }
    const lim = ((R[p.sal] || 0) + (p.pen ? R[p.pen] || 0 : 0)) * rules.syndicat.limite;
    const b = min(v, lim); synC += b * rules.syndicat.taux; crCases.push(p.syn);
    if (b < v) crFlags.push({ tone: 'warn', text: `${p.label} : cotisation retenue jusqu’à 1 % des salaires et pensions (${E(lim)}).` });
  }
  if (synC > 0) { credits += synC; crRows.push({ label: 'Cotisations syndicales : 66 %', value: -synC, cents: true }); }
  if (niches > rules.niches) {
    credits -= niches - rules.niches;
    crRows.push({ label: `Plafond global des niches (${E(rules.niches)})`, value: niches - rules.niches, cents: true });
    crFlags.push({ tone: 'warn', text: `Les avantages emploi à domicile et garde d’enfants sont limités à ${E(rules.niches)} au total par an.` });
  }
  const credE = eur(credits);
  const impotNet = impotDu - credE;
  if (credE > 0) {
    steps.push({
      id: 'credits', title: 'Crédits d’impôt', value: impotNet,
      rows: [{ label: 'Impôt réclamé avant crédits', value: impotDu }, ...crRows, { label: impotNet < 0 ? '= somme que le fisc te doit' : '= impôt net', value: impotNet, sum: true }],
      cases: [...new Set(crCases)], why: 'Un crédit d’impôt diminue l’impôt et, s’il le dépasse, la différence t’est remboursée.',
      source: S.reductions, flags: crFlags, avis: 'credits',
    });
  }

  // ---------- 14. Impôt net ----------
  steps.push({
    id: 'net', title: impotNet < 0 ? 'Le fisc te doit' : 'Impôt sur le revenu net', value: impotNet,
    rows: [
      { label: 'Impôt après décote', value: apresDecote },
      ...(redE ? [{ label: 'Réductions', value: -redUsed, sub: true }] : []),
      ...(sousSeuil ? [{ label: 'Non réclamé (moins de 61 €)', value: -apresRed, sub: true }] : []),
      ...(credE ? [{ label: 'Crédits', value: -credE, sub: true }] : []),
      { label: impotNet < 0 ? '= restitution' : '= impôt net', value: impotNet, sum: true },
    ],
    cases: [], why: 'C’est ton impôt de l’année, avant de tenir compte de ce qui a déjà été prélevé.',
    source: S.calcul, flags: [], avis: 'net',
  });

  // ---------- 15. Prélèvement à la source et solde ----------
  const deja = pas.preleve + pas.acomptes;
  const solde = impotNet - deja + pas.avance;
  const tooSmall = solde < 0 && -solde < rules.restitution;
  const soldeFlags = [];
  if (tooSmall) soldeFlags.push({ tone: 'info', text: `Un remboursement de moins de ${E(rules.restitution)} n’est pas versé.` });
  if (!deja && !pas.avance) soldeFlags.push({ tone: 'info', text: 'Saisis ce qui a été prélevé sur ta paie pour connaître le solde.' });
  steps.push({
    id: 'solde', title: solde > 0 ? 'Reste à payer' : solde < 0 ? 'Remboursement' : 'Solde',
    value: solde,
    rows: [
      { label: 'Impôt net', value: impotNet },
      { label: 'Déjà prélevé sur salaires ou pensions', value: -pas.preleve, sub: true },
      ...(pas.acomptes ? [{ label: 'Acomptes prélevés', value: -pas.acomptes, sub: true }] : []),
      ...(pas.avance ? [{ label: 'Avance de janvier déjà reçue', value: pas.avance, sub: true }] : []),
      { label: solde > 0 ? '= reste à payer' : solde < 0 ? '= remboursement' : '= rien à payer ni à recevoir', value: solde, sum: true },
    ],
    cases: [], why: 'L’avance reçue en janvier était une partie de tes réductions et crédits payée d’avance : elle est donc rajoutée.',
    source: S.solde, flags: soldeFlags, avis: 'solde',
  });

  const lines = {
    rbg, rni, parts: P.parts, impotBareme, decote: decoteE, reductions: redUsed, credits: credE, net: impotNet,
    preleve: deja, avance: pas.avance, solde,
  };
  steps.forEach((s, i) => { s.n = i + 1; });
  return {
    lines, steps,
    summary: {
      impotNet, solde, tmi, rni, parts: P.parts, tooSmall,
      tauxMoyen: rni > 0 ? max(0, impotNet) / rni : 0,
      impotBareme, apresDecote, reductions: redUsed, credits: credE,
    },
  };
}

// Formatting helpers used inside the texts above (kept here so the engine is self-contained).
const NBSP = '\u00a0';
function group(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP); }
export function E(x, cents = false) {
  if (x == null) return '';
  const neg = x < 0; const a = Math.abs(x);
  let s;
  if (cents && Math.round(a * 100) % 100 !== 0) { const c = Math.round(a * 100); s = group(Math.floor(c / 100)) + ',' + String(c % 100).padStart(2, '0'); }
  else s = group(Math.round(a + 1e-9));
  return (neg ? '−' : '') + s + NBSP + '€';
}
export function num(x) { return String(x).replace('.', ','); }
