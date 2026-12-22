"""Testes automatizados do DCN Farmácia (navegador real, via Playwright).

Uso:  python tests/run_tests.py            (usa o Chromium do Playwright)
      CHROME=/caminho/chrome python tests/run_tests.py
Sai com código 1 se algum teste falhar.
"""
import http.server, json, os, pathlib, socketserver, sys, threading, functools, re
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import comum

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('PORT', '8799'))
results = []

def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    h = functools.partial(Q, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(('127.0.0.1', PORT), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def check(name, cond, info=''):
    results.append((name, bool(cond), info))
    print(('  OK  ' if cond else 'FALHOU') + f'  {name}' + (f'  [{info}]' if info and not cond else ''))

# Páginas de leitura: existem, estão no sitemap, são legíveis sem JavaScript e seguem os dados do aplicativo
def _paginas_de_leitura():
    import pathlib, re as _re
    raiz = pathlib.Path(__file__).resolve().parent.parent; mapa = (raiz / 'sitemap.xml').read_text(encoding='utf-8')
    fluxo = next((raiz / '.github/workflows').glob('*.yml')).read_text(encoding='utf-8')
    for slug in ['matriz-modelo']:
        h = (raiz / slug / 'index.html').read_text(encoding='utf-8')
        texto = _re.sub(r'<[^>]+>', ' ', h[h.index('<main'):h.index('</main>')])
        check('página ' + slug + ': no sitemap, publicada e com texto no HTML', f'/{slug}/</loc>' in mapa and slug.split('/')[0] in fluxo and len(texto.split()) > 300 and h.count('<h1') == 1)
    ini = (raiz / 'index.html').read_text(encoding='utf-8')
    check('resumo do produto na página inicial', 'id="em-resumo"' in ini and 'Quanto custa' in ini)

_paginas_de_leitura()

def fresh(browser, errors):
    ctx = browser.new_context(viewport={'width': 1366, 'height': 900})
    ctx.route(re.compile(r'gc\.zgo\.at|goatcounter\.com'), lambda r: r.fulfill(status=200, content_type='text/javascript', body=''))
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('dialog', lambda d: d.accept())
    pg.goto(f'http://127.0.0.1:{PORT}/')
    pg.evaluate("localStorage.setItem('dcnfarmacia_tour_visto','1')")
    return ctx, pg

def main():
    srv = serve()
    errors = []
    with sync_playwright() as p:
        kw = {'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}
        b = p.chromium.launch(**kw)

        # 1. Página inicial, SEO e dados estruturados
        ctx, pg = fresh(b, errors)
        check('título contém DCN Farmácia', 'DCN Farmácia' in pg.title())
        desc = pg.get_attribute('meta[name=description]', 'content')
        check('meta description entre 70 e 170 caracteres', 70 <= len(desc) <= 170, len(desc))
        check('canonical definido', pg.get_attribute('link[rel=canonical]', 'href').startswith('https://'))
        ld = pg.eval_on_selector_all('script[type="application/ld+json"]', 'els=>els.map(e=>e.textContent)')
        try:
            data = [json.loads(x) for x in ld]; ok = any('@graph' in d for d in data)
        except Exception as e:
            ok = False
        check('JSON-LD válido', ok)
        check('um único H1 na página inicial', pg.locator('#startScreen h1').count() == 1)
        check('imagens com alt', pg.evaluate("[...document.images].every(i=>i.hasAttribute('alt'))"))
        txt = pg.evaluate('document.body.innerText')
        check('sem travessões na página inicial', '\u2014' not in txt and '\u2013' not in txt)
        # Página do guia (SEO): título, canonical, H1 único, conteúdo e sem travessões
        pg.goto(f'http://127.0.0.1:{PORT}/guia/')
        check('guia: título com "Diretrizes Curriculares Nacionais de Farmácia"', 'Diretrizes Curriculares Nacionais de Farmácia' in pg.title())
        check('guia: canonical próprio', pg.get_attribute('link[rel=canonical]', 'href').endswith('/guia/'))
        check('guia: um único H1', pg.locator('h1').count() == 1)
        check('guia: estilos carregados', pg.evaluate("getComputedStyle(document.querySelector('.lp-brand')).display") == 'flex')
        gt = pg.evaluate('document.body.innerText')
        check('guia: sem travessões', '\u2014' not in gt and '\u2013' not in gt)
        check('guia: cobre o Art. 8º', 'Farmácia Universitária' in gt and '60%' in gt)
        gdesc = pg.get_attribute('meta[name=description]', 'content')
        check('guia: description entre 70 e 170 caracteres', 70 <= len(gdesc) <= 170, len(gdesc))
        check('guia: botão Copiar em cada referência', pg.locator('.ref .ref-copy').count() == 3)
        pg.context.grant_permissions(['clipboard-read', 'clipboard-write'])
        pg.locator('.ref .ref-copy').last.click(); pg.wait_for_timeout(200)
        clip = pg.evaluate('navigator.clipboard.readText()')
        check('guia: copiar referência do software (com DOI e "Acesso em")', clip.startswith('BOTTACIN, Wallace Entringer. DCN Farmácia') and '10.5281/zenodo.25452062' in clip and 'Acesso em:' in clip, clip[-60:])
        pg.locator('.ref .ref-copy').first.click(); pg.wait_for_timeout(200)
        clip = pg.evaluate('navigator.clipboard.readText()')
        check('guia: referência da Resolução sem "Acesso em" e sem texto extra', clip.startswith('BRASIL.') and 'Acesso em' not in clip and 'ABMES' not in clip, clip[-60:])
        pg.goto(f'http://127.0.0.1:{PORT}/')
        check('título da página inicial com até 70 caracteres', len(pg.title()) <= 70, len(pg.title()))
        pg.click('#citar .ref-copy'); pg.wait_for_timeout(200)
        clip = pg.evaluate('navigator.clipboard.readText()')
        check('página inicial: botão copia a referência completa', clip.startswith('BOTTACIN') and 'Disponível em:' in clip and 'Acesso em:' in clip, clip[-60:])
        for f in ['robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt', 'guia/', 'manifest.webmanifest', 'sw.js', 'assets/img/og-image.png', 'CITATION.cff']:
            r = pg.request.get(f'http://127.0.0.1:{PORT}/{f}')
            check(f'arquivo publicado: {f}', r.ok)
        ext = pg.evaluate("performance.getEntriesByType('resource').map(r=>r.name).filter(u=>!u.startsWith(location.origin))")
        ext = [u for u in ext if 'gc.zgo.at' not in u and 'goatcounter.com' not in u]
        check('nenhuma requisição externa além da contagem anônima de uso', not ext, ext)
        ctx.close()

        # 2. PPC de exemplo: conformidade esperada
        ctx, pg = fresh(b, errors)
        pg.click('button[data-act="example"]'); pg.wait_for_timeout(300)
        st = pg.evaluate("Object.fromEntries(autoChecks().map(c=>[c.key,c.status]))")
        for k in ['ch_total', 'eixos', 'cf50', 'estagio20', 'estagio_inicio', 'estagio_cenarios', 'ativ_comp', 'metas', 'extensao']:
            check(f'exemplo: {k} conforme', st.get(k) == 'ok', st.get(k))
        check('PPC modelo: todas as verificações automáticas conformes', all(v == 'ok' for v in st.values()), {k: v for k, v in st.items() if v != 'ok'})
        so = pg.evaluate("""() => { const o = new Set(), m = new Set(); S.periods.forEach(p => p.courses.forEach(c => { if (c.type !== 'Obrigatória') return; c.competencies.forEach(x => o.add(x)); (c.meio || []).forEach(x => m.add(x)); }));
          const f = {}; S.electiveBank.forEach(c => (c.meio || []).forEach(x => { if (!m.has(x)) f[x] = 1; })); return [leafCompCodes().filter(x => !o.has(x)), Object.keys(f)]; }""")
        check('PPC modelo: competências e áreas em disciplinas obrigatórias, sem depender de eletivas', so == [[], []], so)
        tr = pg.evaluate("S.trails.map(t => t.items.reduce((s, i) => s + findCourse(i.courseId).totalHours, 0))")
        check('PPC modelo: trilhas com o mínimo de eletivas do curso', tr and all(x >= pg.evaluate('S.course.electiveTargetHours') for x in tr), tr)
        pend = pg.evaluate("allCourses().flatMap(c => c.pendencias || []).map(p => p.text)")
        check('PPC modelo: pendências identificadas como exemplo', len(pend) == 2 and all(x.startswith('Exemplo') for x in pend), pend)
        check('campo de abrir arquivo tem rótulo', bool(pg.get_attribute('#hiddenFilePick', 'aria-label')))
        for tab in ['ppc', 'dash', 'graph', 'trails', 'pend', 'report', 'guide']:
            pg.click(f'.tab[data-tab="{tab}"]'); pg.wait_for_timeout(120)
            check(f'aba {tab} visível', pg.is_visible({'ppc':'#ppcView','dash':'#dashView','graph':'#graphView','trails':'#trailsView','pend':'#pendView','report':'#reportView','guide':'#guideView'}[tab]))
        txt = pg.evaluate('document.body.innerText')
        check('sem travessões no aplicativo', '\u2014' not in txt and '\u2013' not in txt, [m.start() for m in re.finditer('[\u2014\u2013]', txt)][:3])
        check('relatório contém matriz', 'Matriz curricular' in pg.inner_text('#reportContent'))

        # 3. Ida e volta: JSON, CSV e CSV com ponto e vírgula
        sig = "JSON.stringify([S.periods.length,allCourses().length,allCourses().map(c=>c.totalHours).reduce((a,b)=>a+b,0),S.trails.length,allCourses().flatMap(c=>c.competencies).length,allCourses().filter(c=>c.scenario).length,Object.keys(S.course.checklist).length])"
        before = pg.evaluate(sig)
        pg.evaluate("importText(toProjectJson(),'x.json')")
        check('JSON ida e volta preserva o PPC', pg.evaluate(sig) == before)
        pg.evaluate("importText(toCsv(),'x.csv')")
        check('CSV ida e volta preserva o PPC', pg.evaluate(sig) == before, pg.evaluate(sig))
        semi = pg.evaluate("parseCsv(toCsv()).map(r=>r.map(c=>/[;\"\\n]/.test(c)?'\"'+c.replaceAll('\"','\"\"')+'\"':c).join(';')).join('\\r\\n')")
        pg.evaluate("t=>importText(t,'x.csv')", semi)
        check('CSV com ponto e vírgula (Excel pt-BR) é aceito', pg.evaluate(sig) == before)
        comma = pg.evaluate("parseCsv(toCsv()).map(r=>r.map(c=>/[,\"\\n]/.test(c)?'\"'+c.replaceAll('\"','\"\"')+'\"':c).join(',')).join('\\n')")
        pg.evaluate("t=>importText(t,'x.csv')", comma)
        check('CSV com vírgula (Gestor PPC antigo) é aceito', pg.evaluate(sig) == before)
        iso = pg.evaluate('S.course.versionDate')
        br = pg.evaluate("d=>toCsv().split(d).join(d.split('-').reverse().join('/'))", iso)
        pg.evaluate("t=>importText(t,'x.csv')", br)
        check('data DD/MM/AAAA reformatada pelo Excel é reconhecida', pg.evaluate('S.course.versionDate') == iso)
        check('arquivo do PPC usa ponto e vírgula', pg.evaluate("toCsv().split('\\n')[0].includes(';')"))
        check('PPC modelo traz as disciplinas estratégicas', pg.evaluate("""['Farmacoterapia I','Farmacoterapia II','Farmácia Clínica e Cuidado Farmacêutico','Semiologia e Propedêutica Aplicada à Farmácia Clínica','Saúde Digital','Inteligência Artificial Aplicada às Ciências Farmacêuticas'].every(n=>allCourses().some(c=>c.name===n))"""))

        # 4. Arquivo inválido não substitui o trabalho
        n0 = pg.evaluate('allCourses().length')
        bad = pg.evaluate("(()=>{try{importText('{\"foo\":1}','a.json');return 'aceitou'}catch(e){return 'recusou'}})()")
        bad2 = pg.evaluate("(()=>{try{importText('a,b,c\\n1,2,3','a.csv');return 'aceitou'}catch(e){return 'recusou'}})()")
        check('arquivo inválido é recusado', bad == 'recusou' and bad2 == 'recusou', (bad, bad2))
        check('trabalho preservado após recusa', pg.evaluate('allCourses().length') == n0)

        # 5. Segurança: identificadores maliciosos
        evil = {'format': 'dcn-farmacia', 'ppc': {'course': {'name': '<img src=x onerror=window.__x=1>'}, 'periods': [
            {'id': '"><img src=x onerror=window.__x=2>', 'number': 1, 'courses': [
                {'id': "a');window.__x=3;('", 'name': '<b onmouseover=window.__x=4>X</b>', 'type': 'Obrigatória', 'totalHours': 30}]}], 'electiveBank': [], 'trails': []}}
        pg.evaluate("t=>{importText(t,'e.json');showApp();}", json.dumps(evil))
        for tab in ['ppc', 'dash', 'graph', 'report']:
            pg.click(f'.tab[data-tab="{tab}"]'); pg.wait_for_timeout(100)
        check('sem execução de código injetado', pg.evaluate('window.__x') is None)

        # 6. Regras de negócio
        pg.evaluate("startNew()")
        check('PPC novo com 10 períodos', pg.evaluate('S.periods.length') == 10)
        check('PPC novo com metas que fecham em 4.000 h', pg.evaluate('targets().alloc') == 4000)
        pg.evaluate("""(()=>{const a=makeCourse('A',30,0,null,'Obrigatória','Cuidado em Saúde'),b=makeCourse('B',30,0,null,'Obrigatória','Cuidado em Saúde');
          b.prerequisites=[a.id];S.periods[0].courses.push(a);S.periods[1].courses.push(b);window._a=a.id;window._b=b.id;})()""")
        check('detecta dependência (evita ciclo)', pg.evaluate('dependsOn(_b,_a)') and not pg.evaluate('dependsOn(_a,_b)'))
        pg.evaluate("openDiscModal(_a,S.periods[0].id)")
        opts = pg.eval_on_selector_all('#mPQPick option', 'os=>os.map(o=>o.value)')
        check('seletor de pré-requisito não oferece ciclo', pg.evaluate('_b') not in opts)
        pg.evaluate('closeModal()')
        # Estágio sem divisão teórica/prática mantém a CH ao salvar
        pg.evaluate("(()=>{const e=makeCourse('Estágio X',0,0,120,'Estágio','');e.scenario='AF';S.periods[2].courses.push(e);window._e=e.id;saveAndRender();})()")
        pg.evaluate("openDiscModal(_e,S.periods[2].id)"); pg.click('#btnSaveDisc'); pg.wait_for_timeout(100)
        check('estágio mantém 120 h e cenário ao salvar', pg.evaluate('[findCourse(_e).totalHours,findCourse(_e).scenario]') == [120, 'AF'])
        check('estágio de 120 h não atinge 20%', pg.evaluate("autoChecks().find(c=>c.key==='estagio20').status") == 'err')
        check('estágio no 3º período atende ao início', pg.evaluate("autoChecks().find(c=>c.key==='estagio_inicio').status") == 'ok')
        # Interface: adicionar disciplina pelo modal
        pg.click('.tab[data-tab="ppc"]')
        pg.locator('[data-adddisc]').first.click(); pg.fill('#mName', 'Farmacologia Teste'); pg.fill('#mTeo', '45'); pg.fill('#mPra', '15')
        pg.dispatch_event('#mTeo', 'input'); pg.click('#btnSaveDisc'); pg.wait_for_timeout(100)
        check('disciplina criada pela interface com 60 h', pg.evaluate("allCourses().find(c=>c.name==='Farmacologia Teste')?.totalHours") == 60)
        # Checklist documental persiste
        pg.click('.tab[data-tab="dash"]'); pg.check('[data-check="colegiado"]'); pg.wait_for_timeout(100)
        check('checklist documental salvo', pg.evaluate("JSON.parse(localStorage.getItem('dcnfarmacia_v1')).course.checklist.colegiado") is True)
        # Recarregar retoma o trabalho
        pg.reload(); pg.wait_for_timeout(300)
        check('recarregar a página retoma o PPC', pg.is_visible('#appShell') and pg.evaluate("allCourses().some(c=>c.name==='Farmacologia Teste')"))
        ctx.close()

        # 7. CSV antigo do Gestor PPC v11 (com professores e atribuições)
        ctx, pg = fresh(b, errors)
        legacy = ('schema,record_type,course_name,total_target_hours,required_target_hours,elective_target_hours,internship_target_hours,acex_percent,activities_percent,period_id,period_number,period_required_target_hours,period_target_applies,discipline_id,scope,name,type,axis,trail_id,theory_hours,practice_hours,total_hours,prerequisite_ids,notes,trail_name,competency_codes,meio_codes,version_date,version_status,conteudo,pendencias,trail_items,teacher_id,teacher_name\n'
                  'ppc-v5,course,Farmácia,4200,2440,180,1020,10,1.905,,,,,,,,,,,,,,,,,,,2026-08-14,em elaboração,,,,,\n'
                  'ppc-v5,teacher,Farmácia,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,t1,Fulano\n'
                  'ppc-v5,,Farmácia,4200,2440,180,1020,10,1.905,p1,1,0,1,,period,,,,,,,,,,,,,,,,,,,\n'
                  'ppc-v5,,Farmácia,4200,2440,180,1020,10,1.905,p1,1,0,1,d1,discipline,Farmacologia I,Obrigatória,Cuidado em Saúde,,60,0,60,,,,CS02:2,CF02.1,,,,,,,\n')
        pg.evaluate("t=>{importText(t,'v11.csv');showApp();}", legacy)
        check('CSV do Gestor PPC v11 é aberto', pg.evaluate("[S.course.totalTargetHours,allCourses().length,findCourse('d1').compLevels.CS02]") == [4200, 1, 2])
        # 8. Celular: sem rolagem horizontal na página inicial
        pg.evaluate('showStart()'); pg.set_viewport_size({'width': 375, 'height': 800}); pg.wait_for_timeout(100)
        check('página inicial sem rolagem horizontal no celular', pg.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'))
        ctx.close()
        comum.identidade(pathlib.Path(__file__).resolve().parent.parent, check)
        comum.toque(b, f'http://127.0.0.1:{PORT}/', ['', 'guia/', 'matriz-modelo/', 'privacidade/', 'termos/'], check)
        b.close()

    srv.shutdown()
    real = [e for e in errors if 'favicon' not in e]
    check('nenhum erro de JavaScript no console', not real, real[:3])
    failed = [r for r in results if not r[1]]
    print(f'\n{len(results) - len(failed)}/{len(results)} testes passaram.')
    sys.exit(1 if failed else 0)

if __name__ == '__main__':
    main()
