import json, sys, re
from playwright.sync_api import sync_playwright
BASE='http://localhost:3100'
AXE=open('/home/claude/ujam/frontend/node_modules/axe-core/axe.min.js').read()
VIEWS={'mobile':(390,844),'tablet':(820,1180),'desktop':(1440,900)}
PAGES=['/','/actualites','/pays','/pays/BJ','/institutions','/appels','/adherer','/connexion','/contact','/p/l-ujam']
problems=[]
def check(page,label):
    ov=page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    if ov>1: problems.append(f'{label}: débordement horizontal {ov}px')
    page.evaluate(AXE)
    r=page.evaluate("axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,s:v.nodes.slice(0,2).map(n=>n.target.join(' ')+' :: '+(n.any[0]?.message||n.all[0]?.message||''))})))")
    for v in r:
        if v['impact'] in ('serious','critical'): problems.append(f"{label}: axe {v['id']} ({v['impact']}) x{v['n']} {v['s']}")
with sync_playwright() as p:
    b=p.chromium.launch()
    for theme in ('light','dark'):
        for vn,(w,h) in VIEWS.items():
            ctx=b.new_context(viewport={'width':w,'height':h},color_scheme=theme, device_scale_factor=1)
            ctx.add_init_script(f"localStorage.setItem('ujam_theme','{theme}')")
            page=ctx.new_page(); errs=[]
            page.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
            page.on('pageerror',lambda e: errs.append(str(e)))
            for path in PAGES:
                page.goto(BASE+path,wait_until='networkidle'); page.wait_for_timeout(500)
                label=f'{theme}/{vn}{path}'
                if path in ('/','/adherer','/pays/BJ') or vn=='mobile' and path=='/appels': page.screenshot(path=f"/home/claude/ujam/e2e/shots/{theme}-{vn}-{path.strip('/').replace('/','_') or 'home'}.png")
                check(page,label)
            if errs: problems.append(f'{theme}/{vn}: erreurs console {errs[:3]}')
            ctx.close()
    b.close()
print('\n'.join(problems) if problems else 'AUCUN PROBLÈME')
