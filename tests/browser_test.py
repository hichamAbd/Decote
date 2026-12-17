# Run from the repo folder: python3 tests/browser_test.py [outdir]
# Serves the app on localhost, opens it in headless Chromium at phone sizes (390 and 320 px), light and dark,
# and walks through: first launch, the sample, the step-by-step check, the form, the avis comparison,
# scenarios, the 2026 year, settings, the Add to Home Screen button and Check for updates.
# Needs: pip playwright, a Chromium (PLAYWRIGHT_BROWSERS_PATH or /usr/bin/google-chrome).
import http.server, json, os, socketserver, sys, threading
from functools import partial
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/decote-shots'
os.makedirs(OUT, exist_ok=True)
os.environ.setdefault('NO_PROXY', '127.0.0.1,localhost')

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = socketserver.TCPServer(('127.0.0.1', 0), partial(Quiet, directory=ROOT))
PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{PORT}/'
VERSION = json.load(open(os.path.join(ROOT, 'version.json')))['version']
problems = []
sp = lambda x: (x or '').replace('\u00a0', ' ').replace('\u202f', ' ')

def launch(p):
    try:
        return p.chromium.launch()
    except Exception:
        return p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

def page_for(browser, width=390, scheme='dark', standalone=False, data=None):
    ctx = browser.new_context(viewport={'width': width, 'height': 844}, device_scale_factor=2, color_scheme=scheme,
                              reduced_motion='reduce', service_workers='block')
    init = ''
    if data is not None:
        init += f"if (!localStorage.getItem('decote.data')) localStorage.setItem('decote.data', {json.dumps(json.dumps(data))});"
    if standalone:
        init += """const mm = window.matchMedia.bind(window);
        window.matchMedia = (q) => q.includes('display-mode: standalone') ? { matches: true, media: q, addEventListener(){}, removeEventListener(){}, addListener(){}, removeListener(){} } : mm(q);"""
    if init:
        ctx.add_init_script(init)
    pg = ctx.new_page()
    # A failed load is expected once: the offline update check aborts version.json on purpose.
    pg.on('console', lambda m: problems.append(f'console {m.type}: {m.text}') if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
    return ctx, pg

def check(cond, msg):
    if not cond:
        problems.append('FAIL ' + msg)
    print(('ok   ' if cond else 'FAIL ') + msg)

def no_sideways(pg, label):
    check(pg.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'no sideways scroll: {label}')

def type_money(pg, label, value):
    inp = pg.get_by_role('textbox', name=label, exact=True).first
    inp.click(); inp.fill(str(value)); inp.blur()

with sync_playwright() as p:
    b = launch(p)

    for scheme in ('dark', 'light'):
        ctx, pg = page_for(b, scheme=scheme)
        pg.goto(BASE)
        pg.wait_for_selector('#welcome:not([hidden])')
        pg.screenshot(path=f'{OUT}/{scheme}-1-welcome.png')
        pg.click('#w-sample')
        pg.wait_for_selector('#page-calcul:not([hidden]) .hero')
        check(sp(pg.text_content('.hero-v')) == '2 005 €', f'{scheme}: sample tax is 2 005 € (2 104 − 99 of dons)')
        check('Remboursement' in pg.text_content('.solde'), f'{scheme}: sample shows a refund')
        pg.screenshot(path=f'{OUT}/{scheme}-2-calcul.png', full_page=True)
        no_sideways(pg, f'{scheme} calcul')

        # Open the barème step
        pg.locator('#step-bareme .step-head').click()
        pg.wait_for_selector('#step-bareme .tranches')
        check(pg.locator('#step-bareme .tr.on').count() == 3, f'{scheme}: barème shows 3 tranches used')
        pg.locator('#step-bareme').screenshot(path=f'{OUT}/{scheme}-3-bareme.png')

        # Walk through every step
        pg.click('.check-bar .btn-primary')
        pg.wait_for_selector('#sheet:not([hidden]) .walk-title')
        pg.screenshot(path=f'{OUT}/{scheme}-4-walk.png')
        n = pg.evaluate('DECOTE.calc().steps.length')
        for i in range(n):
            pg.click('.walk-foot .btn-primary')
            pg.wait_for_timeout(60)
        pg.wait_for_selector('#sheet', state='hidden')
        check('Toutes les étapes sont vérifiées' in pg.text_content('.progress-label'), f'{scheme}: all {n} steps checked')

        if scheme == 'dark':
            # Change a figure: the matching checks drop
            pg.click('#tab-saisie')
            pg.click('.wiz-chip:nth-child(2)')
            type_money(pg, 'Salaires', '40000')
            check(sp(pg.text_content('#strip-v')) != '2 005 €', 'live strip updates while typing')
            pg.screenshot(path=f'{OUT}/dark-5-revenus.png', full_page=True)
            pg.click('#tab-calcul')
            check('sur' in pg.text_content('.progress-label'), 'checks reset for changed steps')

            # Form sections render
            for k in range(5):
                pg.click('#tab-saisie')
                pg.click(f'.wiz-chip:nth-child({k + 1})')
                pg.wait_for_timeout(80)
                no_sideways(pg, f'saisie section {k + 1}')
            # Open the dons block and the emploi block
            pg.click('.wiz-chip:nth-child(4)')
            pg.get_by_role('switch', name='J’ai fait des dons').check(force=True)
            pg.wait_for_timeout(80)
            check(pg.get_by_role('textbox', name='Associations, fondations').count() == 1, 'dons block opens')
            pg.screenshot(path=f'{OUT}/dark-6-avantages.png', full_page=True)
            # Help sheet
            pg.locator('.help').first.click()
            pg.wait_for_selector('#sheet:not([hidden])')
            pg.screenshot(path=f'{OUT}/dark-7-help.png')
            pg.click('#sheet-close')

            # Avis comparison with one difference
            pg.click('#tab-avis')
            lines = pg.evaluate('DECOTE.calc().lines')
            type_money(pg, 'Revenu brut global', lines['rbg'])
            type_money(pg, 'Revenu imposable', lines['rni'])
            type_money(pg, 'Nombre de parts', '1')
            type_money(pg, 'Impôt sur les revenus soumis au barème', round(lines['impotBareme']) + 50)
            check(pg.locator('.verdict.bad').count() == 1, 'avis: first difference found')
            check('barème' in pg.text_content('.verdict.bad h3'), 'avis: the difference is on the barème line')
            pg.screenshot(path=f'{OUT}/dark-8-avis.png', full_page=True)
            type_money(pg, 'Impôt sur les revenus soumis au barème', round(lines['impotBareme']))
            check(pg.locator('.verdict.good').count() == 1, 'avis: all lines match')

            # Scenario: PER
            pg.click('#tab-scenarios')
            pg.click('.preset >> nth=0')
            pg.wait_for_selector('#sheet:not([hidden])')
            type_money(pg, 'Montant versé en plus', '2000')
            pg.click('#sheet .btn-primary')
            pg.wait_for_selector('#sheet .vs')
            pg.screenshot(path=f'{OUT}/dark-9-compare.png')
            pg.click('#sheet-close')
            check(pg.locator('.scen').count() == 1, 'scenario created')
            check('moins' in pg.text_content('.scen-delta'), 'PER scenario lowers the tax')
            pg.screenshot(path=f'{OUT}/dark-10-scenarios.png', full_page=True)
            # Edit it, then Terminer
            pg.click('.scen-actions .btn >> nth=1')
            check(pg.locator('#banner:not([hidden])').count() == 1, 'editing banner shown')
            pg.click('#banner .btn')
            check(pg.locator('#page-scenarios:not([hidden])').count() == 1, 'back to scenarios after Terminer')
            # Delete with undo
            pg.click('.scen-actions .btn-danger')
            check(pg.locator('.scen').count() == 0, 'scenario deleted')
            pg.click('#toast-btn')
            check(pg.locator('.scen').count() == 1, 'undo restores the scenario')

            # 2026
            pg.click('.year:nth-child(2)')
            pg.click('#tab-saisie')
            check(pg.locator('.empty-copy').count() == 1, '2026 offers to copy 2025')
            pg.click('.empty-copy .btn')
            check(pg.evaluate('DECOTE.data().dossiers[2026].revenus.sal1') == 40000, '2026 copied from 2025')
            pg.click('#tab-calcul')
            check(pg.locator('.pill.warn').count() == 1, '2026 marked provisional')
            pg.screenshot(path=f'{OUT}/dark-11-2026.png', full_page=True)

            # Reload keeps everything
            pg.reload(); pg.wait_for_selector('.top')
            check(pg.evaluate('DECOTE.data().year') == 2026 and pg.evaluate('DECOTE.data().scen[2025].length') == 1, 'data survives a reload')

            # Settings + install button in a tab
            pg.click('#btn-settings')
            pg.wait_for_selector('#update-status', state='attached')
            check(pg.locator('#btn-install').is_visible(), 'install button shown in a browser tab')
            pg.screenshot(path=f'{OUT}/dark-12-settings.png')
            # Check for updates: newer, same, offline
            pg.route('**/version.json', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'version': VERSION + 1, 'notes': 'Test.'})))
            pg.click('text=Rechercher une mise à jour')
            pg.wait_for_selector('#update-status:has-text("disponible")')
            check(True, 'update: newer version offered')
            pg.unroute('**/version.json')
            pg.route('**/version.json', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'version': VERSION, 'notes': ''})))
            pg.click('text=Rechercher une mise à jour')
            pg.wait_for_selector('#update-status:has-text("dernière version")')
            check(True, 'update: already up to date')
            pg.unroute('**/version.json')
            pg.route('**/version.json', lambda r: r.abort())
            pg.click('text=Rechercher une mise à jour')
            pg.wait_for_selector('#update-status:has-text("Pas de connexion")')
            check(True, 'update: offline message')
            pg.click('#sheet-close')
        ctx.close()

    # Home-screen mode: no install button
    ctx, pg = page_for(b, standalone=True, data={'setup': True, 'year': 2025})
    pg.goto(BASE); pg.wait_for_selector('.top')
    pg.click('#btn-settings')
    check(pg.locator('#btn-install').is_hidden(), 'install button hidden from the home screen')
    ctx.close()

    # 320 px, couple with children, light
    data = {'setup': True, 'year': 2025, 'dossiers': {'2025': {'foyer': {'situation': 'couple', 'enfants': 2, 'alternes': 1}, 'revenus': {'sal1': 42000, 'sal2': 31000},
            'charges': {'per1': 3000, 'perPlafond1': 5000}, 'credits': {'garde1': 4200, 'emploi': 3000}, 'reductions': {'college': 1}, 'pas': {'preleve': 3500}}}}
    for scheme in ('light', 'dark'):
        ctx, pg = page_for(b, width=320, scheme=scheme, data=data)
        pg.goto(BASE); pg.wait_for_selector('.top')
        for t in ('saisie', 'calcul', 'avis', 'scenarios'):
            pg.click(f'#tab-{t}'); pg.wait_for_timeout(80)
            no_sideways(pg, f'320 {scheme} {t}')
        pg.click('#tab-calcul')
        for sid in ('parts', 'plafonnement', 'credits'):
            if pg.locator(f'#step-{sid}').count():
                pg.locator(f'#step-{sid} .step-head').click()
        pg.screenshot(path=f'{OUT}/320-{scheme}-calcul.png', full_page=True)
        pg.click('#tab-saisie'); pg.click('.wiz-chip:nth-child(1)')
        pg.screenshot(path=f'{OUT}/320-{scheme}-foyer.png', full_page=True)
        ctx.close()
    b.close()

print('\n'.join(problems) if problems else '\nAll browser checks passed.')
sys.exit(1 if problems else 0)
