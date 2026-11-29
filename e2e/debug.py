import json,re
from playwright.sync_api import sync_playwright
BASE='http://localhost:3100'
with sync_playwright() as p:
    b=p.chromium.launch(); page=b.new_context(viewport={'width':390,'height':844}).new_page()
    page.on('response',lambda r: print('API',r.status,r.url) if '/api/adhesions' in r.url else None)
    page.goto(BASE+'/adherer?pays=BJ',wait_until='networkidle')
    page.get_by_label('Pays').select_option('BJ')
    page.get_by_label('Département').select_option(label='Littoral'); page.get_by_label('Commune').select_option(label='Cotonou'); page.get_by_label('Arrondissement').select_option(label='3e arrondissement')
    page.get_by_role('button',name='Continuer').click()
    page.get_by_label('Nom',exact=True).fill('Dossou'); page.get_by_label('Prénoms').fill('Awa'); page.get_by_label('Sexe').select_option('F'); page.get_by_label('Date de naissance').fill('2001-05-04')
    page.get_by_role('button',name='Continuer').click()
    page.get_by_label('Adresse e-mail').fill('dbg@e2e.test'); page.get_by_label('Téléphone WhatsApp (facultatif)').fill('61 00 12 34')
    page.get_by_role('button',name='Continuer').click()
    page.get_by_label('Je certifie').check(); page.get_by_label("J’accepte les").check()
    page.get_by_role('button',name='Valider mon adhésion').click(); page.wait_for_timeout(2500)
    print('ALERTS',[a.inner_text() for a in page.query_selector_all('.alert')])
    print('H2',[h.inner_text() for h in page.query_selector_all('h2')])
    b.close()
