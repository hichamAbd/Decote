# Décote: notes for future sessions

## What it is

A home-screen web app, in French, that redoes the owner's French income tax (impôt sur le revenu) step by step, so he can check the calculation and find any error. Main action: fill in the form (Saisie), then follow the calculation step by step (Calcul) and tick each step he agrees with.

Live at https://hichamabd.github.io/Decote/ (single branch `gh-pages`; pushing to it publishes). Listed on his Shelf (repo `hichamAbd/Shelf`).

The owner is not a developer and works from an iPhone with no Mac. Write to him in short, plain messages (French), and give a link for every fact about what a phone, GitHub or the tax rules say.

## Decisions from the interview (2026-12-17, do not ask again)

- **Name** Décote (repo `Decote`). **Language** French, "tu". Icon: a staircase of four bars (the tranches), the second one mint (`icons/icon.svg`).
- **Look "Nuit fiscale"**: slate `#12161c` and mint `#5fd3a6` in dark mode; paper `#f3f5f7` and deep mint `#0b8a5f` in light mode; follows the phone, no switch. Typefaces: DM Sans (words, 400/500, plus a 32-pt optical size "DM Sans Display" for titles) and Anonymous Pro (every figure, 400/700). Both bundled (Latin subset, woff, OFL in `fonts/`). Space Grotesk and JetBrains Mono from the mock-up were not available on the build machine.
- **Three uses, all chosen**: guided calculation step by step (with "C'est juste" ticks and a "Vérifier pas à pas" walk-through sheet); comparing with his avis d'impôt line by line (first difference in red, likely causes, links to the step and to the form section); "Et si…" scenarios (copies of his file with one change, the tax difference shown).
- **Years**: incomes 2025 (final rules) and 2026 (budget 2027, provisional). Switch at the top. 2026 can copy the 2025 file as a starting point.
- **Scope (owner: "tout ce qu'un salarié basique pourrait avoir")**: salaries (10 % or frais réels, per person, plus one dependant with a salary), pensions (10 % with minimum and household ceiling), PER (with the plafond from his avis, couple pooling 6QR), pensions alimentaires (adult child capped, others), abattement âge/invalidité, all usual family situations (couple, children, résidence alternée, cases T, L, invalidity P/F/G/I, ancien combattant W, veuf with children), plafonnement du quotient familial with the special caps and réduction complémentaire, décote, dons 66 % / 75 % (2025: the 14 October split), frais de scolarité (2025 only), emploi à domicile (with first-year and invalidity ceilings, aids subtracted), garde d'enfants < 6 ans, cotisations syndicales, plafonnement global des niches (10 000 €), 61 € collection threshold, prélèvement à la source + acomptes + January advance → solde, 8 € refund threshold. **Not in scope**: placements, loyers, micro-entreprise, investment reductions (Pinel, PME…), CEHR/CDHR.
- **Each step shows**: the figures and formula, the boxes of the 2042 (cases), one plain sentence of explanation, a link to the official source.
- **Storage**: on the phone only (his choice, not the GitHub save): one localStorage key `decote.data` (both years' files, scenarios, ticks, avis figures, form position). No export.
- **Rules kept up to date by a scheduled task** (his choice): see "Yearly update" below.
- **First launch**: welcome screen with "Saisir mes chiffres" or "Essayer avec un exemple" (single person, 33 333 € of salary = 30 000 € taxable, 150 € of dons, 2 050 € withheld).

## The rules (all figures live in `js/rules.js`)

- 2025 incomes: loi de finances pour 2026 (19 Feb 2026, barème +0.9 %), BOFiP 7 Apr 2026, brochure pratique 2026. Barème 11 600 / 29 579 / 84 577 / 181 917; QF 1 807 per half-part, parent isolé 4 262, case L 1 079, réduction complémentaire 1 801 (invalidity) / 2 011 (veuf); décote 897 / 1 483, seuils 1 982 / 3 277, 45.25 %; salaries 509–14 555; pensions 454 min, 4 439 per household; âge/invalidité 2 822 ≤ 17 670, 1 411 ≤ 28 430; pension to an adult child 6 855; dons 75 % up to 1 000 € before 14 Oct 2025 and 2 000 € from that date; scolarité 61/153/183; emploi à domicile 12 000 + 1 500 (max 15 000; 15 000/18 000 first year; 20 000 invalid); garde 3 500 per child; syndicat 66 % within 1 %.
- 2026 incomes: budget 2027 passed by 49.3 (final reading expected 18 Dec 2026). Barème +2.2 %: 11 855 / 30 230 / 86 438 / 185 919. Pensions ceiling 1 000 € per household, except households whose tax on 2025 incomes was under 61 € (old ceiling, estimated 4 537). Frais de scolarité reduction removed. Every other indexed amount is the 2025 one × 1.022, listed in `estimated`; the app shows "Règles provisoires".
- Engine tests (`tests/engine.test.js`) check worked examples: single 30 000 € → 2 104 €; BOFiP plafonnement 14 366 € and 10 758 €; economie.gouv décote; a retired single at 31 580 € → 1 565 €; parts for usual families; caps; deductions; credits; solde.

## Yearly update (scheduled task)

When the BOFiP publishes the indexed amounts (spring) or a new budget passes: update `js/rules.js` (move the provisional year to `status: 'final'`, add the next year to the rules and to `YEAR_LIST`), adjust tests, bump the version, run both tests, publish, and tell him in plain words what changed. The app needs no other change for a new year: its data, the year switch, the "reprendre l'année d'avant" offer and the avis texts all follow `YEAR_LIST` and each year's `status`.

Two scheduled tasks on his account do this unattended (cloud, push notification when done):
- "Décote : vérifier le budget 2027 publié", once on 4 January 2027: checks the promulgated loi de finances 2027 against the 2026 rules.
- "Décote : mise à jour des règles fiscales", every 20 February, 20 April and 20 October at 10:47 Paris time: loi de finances, BOFiP indexation (→ final), new PLF (→ add the next year as provisional).

## House rules (from his app-builder skill)

- Light and dark follow the phone; no tracking, ads, accounts or cookies; no outside requests (fonts bundled); a content security policy in `index.html` allows only the app's own files (style attributes are blocked: `h()` sets styles through the CSSOM).
- Offline: `sw.js`, cache-first, cache `decote-vN`; `version.json` is never cached.
- No zoom (viewport tag, `touch-action: manipulation`, `js/platform.js` cancels pinch); no text selection by long press except in inputs.
- Add to Home Screen row in Réglages, only in a browser tab; Check for updates ("Rechercher une mise à jour") in Réglages next to the version.
- Storage keys and cache names start with `decote` (all his apps share hichamabd.github.io).
- Public repo: no personal details in code or commits.

## Code map

- `index.html`, `css/app.css`, `js/platform.js` (runs first).
- `js/rules.js`: figures per year and the official sources. `js/engine.js`: pure calculation → `{ lines, steps, summary }`. `js/model.js`: the file's shape, cleaning, the sample.
- `js/ui.js`: element builder, sheets (back button closes them), toast with Undo, amount parsing. `js/app.js`: the four pages, the walk-through, the avis comparison, scenarios, settings, install and updates.
- `window.DECOTE` exposes data and the calculation for tests.

## Every change

1. Bump `APP_VERSION` in `js/app.js`, `CACHE` in `sw.js` and `version` + `notes` (one plain French line) in `version.json`, all to the same number.
2. `npm test` (engine, Node 20+) and `python3 tests/browser_test.py` (headless Chromium: welcome, sample, walk-through, form, avis, scenarios, 2026, reload, settings, install button, update check, 390 and 320 px, light and dark). Look at the screenshots.
3. Push to `gh-pages`, then check `gh api repos/hichamAbd/Decote --jq .has_pages` and the latest "pages build and deployment" run.
4. If the name, purpose or address changes, update the Shelf entry.

## Log

- 2026-12-17, version 1: first version.
- 2026-12-17, version 2: years follow `YEAR_LIST` everywhere (data, copy offer, avis texts), so the scheduled task can add a year by editing `js/rules.js` only.
