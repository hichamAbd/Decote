// Décote: the shape of a tax file ("dossier"), its defaults, cleaning and the sample file.
// Every amount is a whole number of euros (>= 0). Checkboxes are booleans.

export const SITUATIONS = [
  { id: 'celib', label: 'Célibataire', case: 'C' },
  { id: 'couple', label: 'Marié·e ou pacsé·e', case: 'M / O' },
  { id: 'divorce', label: 'Divorcé·e ou séparé·e', case: 'D' },
  { id: 'veuf', label: 'Veuf ou veuve', case: 'V' },
];

export function blankDossier(year) {
  return {
    year,
    foyer: {
      situation: 'celib',
      enfants: 0, // children counted as dependants full time (minors, or adults attached to the household)
      alternes: 0, // children in shared custody (résidence alternée)
      invalidesCharge: 0, // of `enfants`, how many hold an invalidity card
      invalidesAlternes: 0, // of `alternes`, how many hold an invalidity card
      caseT: false, // single parent living alone with the children
      caseL: false, // living alone, raised a child for 5 years (no dependants now)
      invalide1: false, invalide2: false,
      combattant1: false, combattant2: false, // over 74 with the carte du combattant
      senior1: false, senior2: false, // born on or before 31/12/(year − 65)
      nonImposablePrec: false, // 2026 only: tax on 2025 incomes under 61 € (keeps the old pensions ceiling)
    },
    revenus: {
      sal1: 0, sal2: 0, sal3: 0,
      fr1On: false, fr1: 0, fr2On: false, fr2: 0, fr3On: false, fr3: 0,
      pen1: 0, pen2: 0,
      pac: false, // show a dependant with a salary
    },
    charges: {
      per1: 0, per2: 0, perPlafond1: 0, perPlafond2: 0, mutualise: false,
      pa1: 0, pa2: 0, paAutre: 0,
    },
    reductions: {
      dons66: 0, dons75: 0, dons75b: 0, // dons75b: given from 14 October 2025 (2025 incomes only)
      college: 0, lycee: 0, sup: 0, collegeAlt: 0, lyceeAlt: 0, supAlt: 0,
    },
    credits: {
      emploi: 0, emploiAides: 0, emploiPremiere: false, emploiInvalide: false,
      garde1: 0, garde2: 0, garde3: 0, gardeAlt1: false, gardeAlt2: false, gardeAlt3: false,
      syn1: 0, syn2: 0, syn3: 0,
    },
    pas: { preleve: 0, acomptes: 0, avance: 0 },
    // Which optional blocks he opened in the form (purely visual).
    open: {},
  };
}

const num = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\s|\u00a0|\u202f/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const int = (v, max = 20) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

/** Returns a clean copy: unknown keys dropped, numbers fixed, impossible combinations removed. */
export function cleanDossier(raw, year) {
  const b = blankDossier(year ?? raw?.year ?? 2025);
  const src = raw || {};
  for (const sec of ['foyer', 'revenus', 'charges', 'reductions', 'credits', 'pas']) {
    const from = src[sec] || {};
    for (const [k, v0] of Object.entries(b[sec])) {
      const v = from[k];
      if (typeof v0 === 'boolean') b[sec][k] = v === true;
      else if (typeof v0 === 'string') b[sec][k] = typeof v === 'string' ? v : v0;
      else b[sec][k] = num(v);
    }
  }
  const f = b.foyer;
  if (!SITUATIONS.some((s) => s.id === f.situation)) f.situation = 'celib';
  f.enfants = int(f.enfants); f.alternes = int(f.alternes);
  f.invalidesCharge = Math.min(int(f.invalidesCharge), f.enfants);
  f.invalidesAlternes = Math.min(int(f.invalidesAlternes), f.alternes);
  for (const k of ['college', 'lycee', 'sup', 'collegeAlt', 'lyceeAlt', 'supAlt']) b.reductions[k] = int(b.reductions[k]);
  b.open = src.open && typeof src.open === 'object' ? { ...src.open } : {};
  b.year = year ?? (src.year === 2026 ? 2026 : 2025);
  return b;
}

export const isCouple = (d) => d.foyer.situation === 'couple';
export const hasChildren = (d) => d.foyer.enfants + d.foyer.alternes > 0;

/** The sample: a single person with 33 333 € of salary, which makes 30 000 € taxable. */
export function sampleDossier(year) {
  const d = blankDossier(year);
  d.revenus.sal1 = 33333;
  d.reductions.dons66 = 150;
  d.pas.preleve = 2050;
  d.sample = true;
  return d;
}
