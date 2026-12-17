// Décote: the tax rules for each income year, with their sources.
// 2025 incomes (declared in 2026): final rules, loi de finances pour 2026 and BOFiP of 7 April 2026.
// 2026 incomes (declared in 2027): budget 2027 as passed by 49.3 in December 2026. The barème is in the
// text; the other indexed amounts are the 2025 ones raised by the same 2.2 % and are marked `estimated`
// until the BOFiP publishes them (usually in the spring). Update them here; nothing else holds figures.

export const SOURCES = {
  bareme: { label: 'Service-public : barème de l’impôt', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1419' },
  calcul: { label: 'Service-public : calcul de l’impôt', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F34328' },
  brochure: { label: 'impots.gouv : brochure pratique 2026, calcul de l’impôt', url: 'https://www.impots.gouv.fr/www2/fichiers/documentation/brochure/ir_2026/pdf_som/21-calcul_impot_369a382.pdf' },
  frais: { label: 'Service-public : forfait de 10 % ou frais réels', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1989' },
  fraisReels: { label: 'impots.gouv : déclarer ses frais professionnels', url: 'https://www.impots.gouv.fr/particulier/je-declare-mes-frais-professionnels' },
  pensions: { label: 'impots.gouv : brochure pratique 2026, aide-mémoire', url: 'https://www.impots.gouv.fr/www2/fichiers/documentation/brochure/ir_2026/pdf_som/aide_memoire.pdf' },
  per: { label: 'Service-public : déduction de l’épargne retraite', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F14709' },
  pensionAlim: { label: 'Service-public : pensions alimentaires versées', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2' },
  pensionAlimImpots: { label: 'impots.gouv : pensions alimentaires', url: 'https://www.impots.gouv.fr/particulier/pensions-alimentaires' },
  ages: { label: 'BOFiP : abattement des personnes âgées ou invalides', url: 'https://bofip.impots.gouv.fr/bofip/2036-PGP.html' },
  plafonnement: { label: 'BOFiP : plafonnement du quotient familial', url: 'https://bofip.impots.gouv.fr/bofip/2494-PGP.html' },
  decote: { label: 'economie.gouv : calculer son impôt (décote)', url: 'https://www.economie.gouv.fr/particuliers/impots-et-fiscalite/gerer-mon-impot-sur-le-revenu/comment-calculer-votre-impot-dapres-le-bareme-de-limpot-sur-le-revenu' },
  dons: { label: 'Service-public : réduction pour dons', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F426' },
  reductions: { label: 'economie.gouv : réductions et crédits d’impôt', url: 'https://www.economie.gouv.fr/particuliers/gerer-mon-argent/beneficier-daides-et-de-reductions-dimpots/particuliers-les-reductions-et-credits-dimpot-auxquels-vous-pouvez-pretendre' },
  emploi: { label: 'economie.gouv : crédit d’impôt services à la personne', url: 'https://www.economie.gouv.fr/node/37406' },
  syndicat: { label: 'impots.gouv : cotisations syndicales', url: 'https://www.impots.gouv.fr/particulier/questions/je-verse-une-cotisation-syndicale-comment-puis-je-la-deduire' },
  recouvrement: { label: 'BOFiP : imputation des réductions, seuil de 61 €', url: 'https://bofip.impots.gouv.fr/node/4262' },
  solde: { label: 'Service-public : remboursement ou solde à payer', url: 'https://www.service-public.gouv.fr/particuliers/actualites/A16659' },
  simulateur: { label: 'Simulateur officiel (via Service-public)', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F34328' },
};

const Y2025 = {
  year: 2025,
  declared: 2026,
  status: 'final',
  statusLabel: 'Règles définitives',
  statusNote: 'Loi de finances pour 2026 (19 février 2026) et BOFiP du 7 avril 2026.',
  detail: 'Les montants viennent de la brochure officielle et du BOFiP.',
  bareme: [
    { upto: 11600, rate: 0 },
    { upto: 29579, rate: 0.11 },
    { upto: 84577, rate: 0.30 },
    { upto: 181917, rate: 0.41 },
    { upto: Infinity, rate: 0.45 },
  ],
  qf: { demiPart: 1807, parentIsole: 4262, caseL: 1079, complInvalid: 1801, complVeuf: 2011 },
  decote: { seulSeuil: 1982, seulForfait: 897, coupleSeuil: 3277, coupleForfait: 1483, taux: 0.4525 },
  salaires: { taux: 0.10, min: 509, max: 14555 },
  pensions: { taux: 0.10, min: 454, max: 4439, maxNonImposable: null },
  ages: { bornBy: 1960, seuil1: 17670, abat1: 2822, seuil2: 28430, abat2: 1411 },
  pensionMajeur: 6855,
  dons: { taux66: 0.66, limite66: 0.20, taux75: 0.75, plafond75: 2000, plafond75Avant: 1000, splitOctobre: true },
  scolarite: { college: 61, lycee: 153, sup: 183 },
  emploi: { taux: 0.5, base: 12000, majoration: 1500, max: 15000, basePremiere: 15000, maxPremiere: 18000, invalide: 20000 },
  garde: { taux: 0.5, plafond: 3500, gardeAge: 'nés en 2019 ou après' },
  syndicat: { taux: 0.66, limite: 0.01 },
  niches: 10000,
  recouvrement: 61,
  restitution: 8,
  estimated: [],
};

// 2026 incomes: the 2025 amounts raised by 2.2 % (same as the barème), rounded to the euro. Estimates.
const UP = 1.022;
const up = (x) => Math.round(x * UP);
const Y2026 = {
  ...Y2025,
  year: 2026,
  declared: 2027,
  status: 'provisional',
  statusLabel: 'Règles provisoires',
  statusNote: 'Budget 2027 adopté par 49.3 en décembre 2026 : barème connu, autres montants estimés (+2,2 %) en attendant le BOFiP.',
  detail: 'Le barème vient du texte du budget 2027. Les autres montants (plafonds, décote, abattements) sont ceux de 2025 relevés de 2,2 %, en attendant leur publication officielle. Une mise à jour automatique les corrigera.',
  bareme: [
    { upto: 11855, rate: 0 },
    { upto: 30230, rate: 0.11 },
    { upto: 86438, rate: 0.30 },
    { upto: 185919, rate: 0.41 },
    { upto: Infinity, rate: 0.45 },
  ],
  qf: { demiPart: up(1807), parentIsole: up(4262), caseL: up(1079), complInvalid: up(1801), complVeuf: up(2011) },
  decote: { seulSeuil: up(1982), seulForfait: up(897), coupleSeuil: up(3277), coupleForfait: up(1483), taux: 0.4525 },
  salaires: { taux: 0.10, min: up(509), max: up(14555) },
  // Budget 2027: the pensions ceiling drops to 1 000 € per household, except households
  // that paid less than 61 € on their 2025 incomes, who keep the old ceiling (estimated, indexed).
  pensions: { taux: 0.10, min: up(454), max: 1000, maxNonImposable: up(4439) },
  ages: { bornBy: 1961, seuil1: up(17670), abat1: up(2822), seuil2: up(28430), abat2: up(1411) },
  pensionMajeur: up(6855),
  dons: { ...Y2025.dons, splitOctobre: false },
  scolarite: null, // removed by the budget 2027
  estimated: ['qf', 'decote', 'salaires', 'pensions.min', 'pensions.maxNonImposable', 'ages', 'pensionMajeur'],
};

export const YEARS = { 2025: Y2025, 2026: Y2026 };
export const YEAR_LIST = [2025, 2026];
export const rulesFor = (year) => YEARS[year] || Y2025;
