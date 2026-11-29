import json, re, sys, urllib.request
from playwright.sync_api import sync_playwright, expect
BASE='http://localhost:3100'
AXE=open('/home/claude/ujam/frontend/node_modules/axe-core/axe.min.js').read()
problems=[]; log=[]
def code_for(to):
    return json.load(urllib.request.urlopen(f'{BASE}/api/__test/code?to={to}'))['code']
def clear():
    urllib.request.urlopen(urllib.request.Request(f'{BASE}/api/__test/clear-limits',method='POST',data=b'{}',headers={'Content-Type':'application/json'}))
def audit(page,label,axe=True):
    ov=page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    if ov>1: problems.append(f'{label}: débordement horizontal {ov}px')
    if axe:
        page.evaluate(AXE)
        r=page.evaluate("axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,s:v.nodes.slice(0,2).map(n=>n.target.join(' ')+' :: '+(n.any[0]?.message||n.all[0]?.message||''))})))")
        for v in r:
            if v['impact'] in ('serious','critical'): problems.append(f"{label}: axe {v['id']} ({v['impact']}) x{v['n']} {v['s']}")
def login(page,ident):
    clear()
    page.goto(BASE+'/connexion',wait_until='networkidle')
    page.get_by_label('E-mail ou numéro WhatsApp').fill(ident)
    page.get_by_role('button',name='Recevoir mon code').click()
    page.get_by_label('Code reçu').wait_for()
    page.get_by_label('Code reçu').fill(code_for(ident))
    page.get_by_role('button',name='Me connecter').click()
    page.wait_for_url(re.compile(r'/(espace|admin)'),timeout=8000)

with sync_playwright() as p:
    b=p.chromium.launch()
    # ---------- 1. Adhésion complète sur mobile ----------
    for theme in ('light','dark'):
        ctx=b.new_context(viewport={'width':390,'height':844},color_scheme=theme); ctx.add_init_script(f"localStorage.setItem('ujam_theme','{theme}')")
        page=ctx.new_page(); errs=[]; page.on('pageerror',lambda e: errs.append(str(e))); page.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
        clear(); email=f'adh.{theme}@e2e.test'
        page.goto(BASE+'/adherer?pays=BJ',wait_until='networkidle')
        page.get_by_label('Pays').select_option('BJ')
        page.get_by_label('Département').select_option(label='Littoral'); page.get_by_label('Commune').select_option(label='Cotonou'); page.get_by_label('Arrondissement').select_option(label='3e arrondissement')
        audit(page,f'adhesion-{theme}/etape1'); page.screenshot(path=f'/home/claude/ujam/e2e/shots/flow-{theme}-adh1.png')
        page.get_by_role('button',name='Continuer').click()
        page.get_by_label('Nom',exact=True).fill('Dossou'); page.get_by_label('Prénoms').fill('Awa'); page.get_by_label('Sexe').select_option('F'); page.get_by_label('Date de naissance').fill('2001-05-04')
        page.get_by_role('button',name='Continuer').click()
        page.get_by_label('Adresse e-mail').fill(email); page.get_by_label('Téléphone WhatsApp (facultatif)').fill('61 00 12 34' if theme=='light' else '61 00 12 35')
        page.get_by_role('button',name='Continuer').click()
        page.get_by_label('Je certifie').check(); page.get_by_label("J’accepte les").check()
        audit(page,f'adhesion-{theme}/certif'); page.screenshot(path=f'/home/claude/ujam/e2e/shots/flow-{theme}-adh3.png')
        page.get_by_role('button',name='Valider mon adhésion').click()
        try: page.get_by_label('Code reçu').wait_for(timeout=8000)
        except Exception:
            problems.append(f'adhesion-{theme}: pas d’étape de vérification ; alertes={[a.inner_text() for a in page.query_selector_all(".alert")]}'); page.screenshot(path=f'/home/claude/ujam/e2e/shots/fail-{theme}.png'); ctx.close(); continue
        page.get_by_label('Code reçu').fill(code_for(email))
        page.get_by_role('button',name='Vérifier',exact=True).click()
        page.get_by_text('Montant à régler').wait_for()
        audit(page,f'adhesion-{theme}/paiement'); page.screenshot(path=f'/home/claude/ujam/e2e/shots/flow-{theme}-adh5.png')
        page.get_by_label('Paiement simulé').check(); page.get_by_role('button',name='Payer maintenant').click()
        page.get_by_role('button',name='Simuler un paiement réussi').click()
        page.get_by_text('Paiement confirmé').wait_for(timeout=10000)
        page.goto(BASE+'/espace',wait_until='networkidle'); page.get_by_text('Carte de membre UJAM').wait_for()
        assert re.search(r'UJAM-BJ-LIT-COT-03-\d{6}',page.content()), 'numéro UJAM absent'
        audit(page,f'espace-{theme}/dashboard'); page.screenshot(path=f'/home/claude/ujam/e2e/shots/flow-{theme}-espace.png')
        log.append(f'adhésion {theme} : OK')
        if errs: problems.append(f'adhesion-{theme}: erreurs console {errs[:3]}')
        ctx.close()

    # ---------- 2. Espace membre et administration (root) ----------
    for vn,(w,h) in {'mobile':(390,844),'desktop':(1440,900)}.items():
        for theme in ('light','dark'):
            ctx=b.new_context(viewport={'width':w,'height':h},color_scheme=theme); ctx.add_init_script(f"localStorage.setItem('ujam_theme','{theme}')")
            page=ctx.new_page(); errs=[]; page.on('pageerror',lambda e: errs.append(str(e))); page.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
            login(page,'root@ujam.test')
            for path in ['/espace','/espace/profil','/espace/securite','/espace/paiements','/espace/candidatures','/espace/notifications','/espace/mandats','/admin','/admin/membres','/admin/paiements','/admin/bureaux','/admin/appels','/admin/appels/nouveau','/admin/roles','/admin/territoires','/admin/pays','/admin/articles','/admin/pages','/admin/visuels','/admin/messages','/admin/configuration','/admin/journal','/admin/envois']:
                page.goto(BASE+path,wait_until='networkidle'); page.wait_for_timeout(300)
                audit(page,f'{theme}/{vn}{path}')
                if path in ('/admin','/admin/membres','/admin/appels/nouveau','/admin/bureaux','/admin/configuration') : page.screenshot(path=f"/home/claude/ujam/e2e/shots/admin-{theme}-{vn}-{path.strip('/').replace('/','_')}.png")
            if errs: problems.append(f'admin {theme}/{vn}: erreurs console {errs[:4]}')
            log.append(f'espace + admin {theme}/{vn} : parcouru'); ctx.close()

    # ---------- 3. Menu mobile, thème, diaporama ----------
    ctx=b.new_context(viewport={'width':390,'height':844}); page=ctx.new_page()
    page.goto(BASE+'/',wait_until='networkidle')
    page.get_by_label('Ouvrir le menu').click(); page.wait_for_timeout(500); audit(page,'menu-mobile',axe=False); page.screenshot(path='/home/claude/ujam/e2e/shots/menu-mobile.png')
    page.get_by_label('Fermer le menu').click()
    seen=set()
    for _ in range(3):
        page.get_by_role('button',name=re.compile('Thème')).first.click(); seen.add(page.evaluate("document.documentElement.dataset.theme"))
    if seen!={'light','dark'}: problems.append(f'bascule de thème : {seen}')
    page.get_by_label('Mettre le défilement en pause').click(); page.wait_for_timeout(300)
    log.append('menu mobile, thème, pause diaporama : OK'); ctx.close()
    b.close()
print('\n'.join(log)); print('---'); print('\n'.join(problems) if problems else 'AUCUN PROBLÈME')
