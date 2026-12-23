"""Verificações iguais nos quatro produtos: identidade do autor nos dados estruturados e áreas de toque no celular.
Copiado para tests/comum.py de cada repositório por tools/padrao.py."""
import json, pathlib, re

PESSOA = 'https://wallacebottacin.com.br/#person'
ALVOS = """()=>[...document.querySelectorAll('a,button,input,select,textarea,summary,[role=button],[role=tab]')]
 .map(e=>[e,e.getBoundingClientRect(),getComputedStyle(e)])
 .filter(([e,r,s])=>r.width>1&&r.height>1&&s.visibility!='hidden'&&s.opacity!='0'&&r.height<23.99)
 .map(([e,r])=>Math.round(r.height*10)/10+'px '+e.tagName+' '+(e.textContent||e.id||e.type).trim().slice(0,30))"""


def identidade(raiz, check):
    raiz = pathlib.Path(raiz)
    velho = 'labcoral.org/' + '#wallace'
    arqs = [a for a in raiz.rglob('*.html') if not {'legado', 'node_modules', '_site', 'android'} & set(a.relative_to(raiz).parts)]
    ruins = [str(a.relative_to(raiz)) for a in arqs if velho in a.read_text(encoding='utf-8')]
    sem = [str(a.relative_to(raiz)) for a in arqs if 'class="rp"' in a.read_text(encoding='utf-8') and '<a href="https://wallacebottacin.github.io/">Portfólio de programas</a>' not in a.read_text(encoding='utf-8')]
    check('rodapé com link para o portfólio de programas', not sem, ', '.join(sem))
    check('dados estruturados sem o @id antigo do autor', not ruins, ', '.join(ruins))
    g = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', (raiz / 'index.html').read_text(encoding='utf-8'), re.S).group(1))['@graph']
    p = [n for n in g if n.get('@type') == 'Person' and 'Wallace' in n.get('name', '')]
    check('autor com o @id e a url de wallacebottacin.com.br', len(p) == 1 and p[0]['@id'] == PESSOA and p[0]['url'] == 'https://wallacebottacin.com.br/', str(p)[:200])
    check('Lab Coral mantém https://labcoral.org/#org', any(n.get('@id') == 'https://labcoral.org/#org' for n in g))
    check('programa mantém o @id terminado em /#app', any(str(n.get('@id', '')).endswith('/#app') for n in g))


def toque(navegador, base, caminhos, check, preparar=None):
    c = navegador.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    c.route(re.compile(r'gc\.zgo\.at|goatcounter\.com'), lambda r: r.abort())
    for u in caminhos:
        g = c.new_page()
        g.goto(base + u)
        g.wait_for_timeout(300)
        if preparar:
            preparar(g)
        x = g.evaluate(ALVOS)
        check(f'botões e links com 24 px ou mais a 390 px: /{u}', not x, ' | '.join(x[:12]))
        g.close()
    c.close()
