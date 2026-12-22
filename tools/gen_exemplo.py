import json, os
# (período, nome, T, P, tipo, eixo, meio, comps{code:lvl}, prereqs[nomes], extra)
C='Cuidado em Saúde';T='Tecnologia e Inovação em Saúde';G='Gestão em Saúde'
D=[
# 1º
(1,'Química Geral e Inorgânica',30,15,'Obrigatória',T,['AM02.1'],{'TI01':1},[]),
(1,'Biologia Celular e Molecular',30,15,'Obrigatória',C,['AM03.1'],{'CS14':1},[]),
(1,'Anatomia Humana',30,15,'Obrigatória',C,['AM03.3'],{'CS01':1},[]),
(1,'Matemática e Física Aplicadas à Farmácia',40,0,'Obrigatória',T,['AM02.2','AM02.3'],{'TI07':1},[]),
(1,'Introdução às Ciências Farmacêuticas e ao SUS',30,15,'Obrigatória',G,['AM04.1','AM04.4','CF01.1'],{'GS01':1,'GS02':1},[]),
(1,'Saúde, Sociedade e Bioética',30,0,'Obrigatória',C,['AM01.1','AM01.2','AM01.3'],{'CS13':1,'CS11':1},[]),
(1,'Metodologia Científica',30,0,'Obrigatória',T,['AM00.1'],{'TI07':1},[]),
# 2º
(2,'Química Orgânica I',30,15,'Obrigatória',T,['AM02.1'],{'TI01':1},['Química Geral e Inorgânica']),
(2,'Fisiologia Humana I',30,15,'Obrigatória',C,['AM03.3'],{'CS03':1},['Anatomia Humana','Biologia Celular e Molecular']),
(2,'Bioquímica',45,15,'Obrigatória',C,['AM03.1','AM02.1'],{'CS03':1,'CS14':1},['Química Geral e Inorgânica']),
(2,'Farmacobotânica',30,15,'Obrigatória',T,['AM03.2','CF07.2'],{'TI01':1},['Biologia Celular e Molecular']),
(2,'Bioestatística',45,0,'Obrigatória',T,['AM02.4'],{'TI07':1},['Matemática e Física Aplicadas à Farmácia']),
(2,'Psicologia e Comunicação em Saúde',20,0,'Obrigatória',C,['AM01.1','AM04.7'],{'CS01':1,'CS11':2},[]),
(2,'ACEx I · Educação em saúde na comunidade',0,0,'ACEx','',[],{},[],80),
# 3º
(3,'Química Orgânica II',30,15,'Obrigatória',T,['AM02.1'],{'TI01':1},['Química Orgânica I']),
(3,'Fisiologia Humana II',30,15,'Obrigatória',C,['AM03.3'],{'CS03':1},['Fisiologia Humana I']),
(3,'Microbiologia',30,15,'Obrigatória',C,['AM03.4'],{'CS14':1},['Biologia Celular e Molecular']),
(3,'Imunologia',30,15,'Obrigatória',C,['AM03.1','AM03.5'],{'CS14':1},['Bioquímica']),
(3,'Físico-Química',30,15,'Obrigatória',T,['AM02.1','AM02.2'],{'TI01':1},['Matemática e Física Aplicadas à Farmácia']),
(3,'Saúde Coletiva e Epidemiologia',45,0,'Obrigatória',C,['AM04.1','AM04.6','CF01.3'],{'CS06':2,'CS10.1':1},['Bioestatística']),
(3,'Estágio I · Farmácia Universitária',0,0,'Estágio','',[],{},[],60,'AF'),
# 4º
(4,'Química Analítica',30,15,'Obrigatória',T,['AM02.1','CF05'],{'TI01':2,'TI03':1},['Química Orgânica II']),
(4,'Parasitologia',30,15,'Obrigatória',C,['AM03.4'],{'CS14':1},['Microbiologia']),
(4,'Patologia Geral',30,0,'Obrigatória',C,['AM03.3'],{'CS04':1},['Fisiologia Humana II']),
(4,'Farmacologia I',45,0,'Obrigatória',C,['CF02.1'],{'CS02':1,'CS09':1},['Fisiologia Humana II','Bioquímica']),
(4,'Genética e Biologia Molecular',30,15,'Obrigatória',T,['CF08.1','CF08.2'],{'TI02':1,'TI03':1},['Bioquímica']),
(4,'Políticas de Saúde e Assistência Farmacêutica no SUS',45,0,'Obrigatória',G,['AM04.4','AM04.2','CF01.1'],{'GS01':2,'GS02':2,'GS03':1,'GS04':2,'GS05':2},['Introdução às Ciências Farmacêuticas e ao SUS']),
(4,'Estágio II · Atenção Primária à Saúde',0,0,'Estágio','',[],{},[],60,'AF'),
(4,'ACEx II · Uso racional de medicamentos',0,0,'ACEx','',[],{},[],80),
# 5º
(5,'Farmacologia II',45,0,'Obrigatória',C,['CF02.1','CF02.3'],{'CS02':2,'CS09':2},['Farmacologia I']),
(5,'Farmacognosia',30,30,'Obrigatória',T,['CF03.2','CF03.3'],{'TI01':2,'TI06':2},['Farmacobotânica','Química Orgânica II']),
(5,'Química Farmacêutica e Medicinal',45,15,'Obrigatória',T,['CF03.1'],{'TI01':2},['Química Orgânica II']),
(5,'Bioquímica Clínica',30,15,'Obrigatória',C,['CF07.4'],{'CS03':2,'CS14':2},['Bioquímica']),
(5,'Microbiologia Clínica',30,15,'Obrigatória',C,['CF07.1'],{'CS14':2},['Microbiologia']),
(5,'Semiologia e Propedêutica Aplicada à Farmácia Clínica',30,15,'Obrigatória',C,['CF02.2'],{'CS01':2,'CS05':2,'CS11':2},['Patologia Geral','Farmacologia I']),
(5,'Estágio III · Análises Clínicas I',0,0,'Estágio','',[],{},[],90,'AC'),
# 6º
(6,'Farmacoterapia I',45,0,'Obrigatória',C,['CF02.1','CF02.3','CF02.4'],{'CS02':2,'CS08':1,'CS09':2},['Farmacologia II']),
(6,'Farmacotécnica I',30,15,'Obrigatória',T,['CF04.1'],{'TI01':2,'TI10':1},['Físico-Química','Química Farmacêutica e Medicinal']),
(6,'Hematologia Clínica',30,15,'Obrigatória',C,['CF07.5'],{'CS14':2},['Bioquímica Clínica']),
(6,'Parasitologia e Imunologia Clínica',30,15,'Obrigatória',C,['CF07.6','CF07.3'],{'CS14':2},['Parasitologia','Imunologia']),
(6,'Farmácia Clínica e Cuidado Farmacêutico',45,15,'Obrigatória',C,['CF02.4','CF02.6','CF01.2'],{'CS02':2,'CS07':2,'CS10.6':2,'CS10.5':2,'CS15':2},['Semiologia e Propedêutica Aplicada à Farmácia Clínica','Farmacologia II']),
(6,'Deontologia e Legislação Farmacêutica',30,0,'Obrigatória',G,['CF06.1','CF06.2','AM04.5'],{'GS10.1':1,'GS02':2},[]),
(6,'Estágio IV · Farmácia Comunitária',0,0,'Estágio','',[],{},[],90,'AF'),
(6,'ACEx III · Rastreamento em saúde',0,0,'ACEx','',[],{},[],80),
# 7º
(7,'Farmacotécnica II',30,30,'Obrigatória',T,['CF04.1','CF04.2','CF03.4'],{'TI01':3,'TI05':2,'TI10':2,'TI09':2,'TI08':1,'TI11':1},['Farmacotécnica I']),
(7,'Farmacoterapia II',30,15,'Obrigatória',C,['CF02.3','AM00.1'],{'CS02':3,'CS12':3,'CS08':3,'CS03':3},['Farmacoterapia I']),
(7,'Cuidado Farmacêutico em Condições Crônicas',30,30,'Obrigatória',C,['CF02.4','CF02.6','CF02.7'],{'CS02':3,'CS07':3,'CS10.7':3,'CS10.4':2,'CS04':2,'CS10.6':3},['Farmácia Clínica e Cuidado Farmacêutico']),
(7,'Biotecnologia Farmacêutica',30,15,'Obrigatória',T,['CF13'],{'TI02':2,'TI03':2},['Genética e Biologia Molecular']),
(7,'Cosmetologia',30,0,'Obrigatória',T,['CF04.2'],{'TI05':2},['Farmacotécnica I']),
(7,'Gestão da Assistência Farmacêutica',45,0,'Obrigatória',G,['CF10','CF01.1','AM04.2','CF01.4','CF15.3'],{'GS05':3,'GS06':2,'GS08':2,'GS03':3,'GS01':3,'GS02':3,'GS07':2,'GS09':2,'GS10.2':2,'GS11':2,'GS12':2},['Políticas de Saúde e Assistência Farmacêutica no SUS']),
(7,'Estágio V · Análises Clínicas II',0,0,'Estágio','',[],{},[],90,'AC'),
# 8º
(8,'Tecnologia Farmacêutica',45,15,'Obrigatória',T,['CF04.2','CF04.3'],{'TI01':3,'TI10':3,'TI11':3,'TI08':3,'TI09':3,'TI02':3},['Farmacotécnica II']),
(8,'Controle de Qualidade',30,15,'Obrigatória',T,['CF05','CF12'],{'TI01':3,'TI03':3,'TI04':1,'TI05':3,'TI06':3},['Química Analítica','Farmacotécnica II']),
(8,'Cuidado Farmacêutico na Atenção Primária',30,15,'Obrigatória',C,['CF02.6','CF01.2','AM04.8'],{'CS10.1':3,'CS10.2':3,'CS10.3':3,'CS13':3,'CS12':2,'CS11':3,'CS01':3,'CS05':3,'CS15':3,'CS17':2},['Cuidado Farmacêutico em Condições Crônicas']),
(8,'Bromatologia e Análise de Alimentos',30,15,'Obrigatória',T,['CF12','CF11.3'],{'TI04':3},['Química Analítica']),
(8,'Farmácia Hospitalar e Terapia Nutricional',45,15,'Obrigatória',C,['CF11.1','CF11.3','CF01.5','CF11.2'],{'CS09':3,'CS16':3,'CS04':3,'CS10.8':3,'CS10.4':3,'CS10.5':3},['Cuidado Farmacêutico em Condições Crônicas']),
(8,'Estágio VI · Farmácia Hospitalar',0,0,'Estágio','',[],{},[],120,'AF'),
(8,'ACEx IV · Farmácia na escola',0,0,'ACEx','',[],{},[],80),
# 9º
(9,'Toxicologia',30,15,'Obrigatória',C,['CF02.5','CF09'],{'CS04':2,'CS14':3},['Farmacologia II']),
(9,'Análises Clínicas Integradas',30,15,'Obrigatória',C,['CF07.4','CF07.5','CF07.7'],{'CS14':3,'CS03':3,'CS06':3},['Hematologia Clínica','Microbiologia Clínica']),
(5,'Saúde Digital',30,0,'Obrigatória',T,['AM02.5','CF14','AM04.7'],{'TI07':2,'TI12.1':2,'TI12.2':2},['Bioestatística']),
(9,'Inteligência Artificial Aplicada às Ciências Farmacêuticas',30,0,'Obrigatória',T,['AM02.5','AM02.4','CF14'],{'TI07':3,'TI12.1':3,'TI12.2':3},['Saúde Digital','Bioestatística']),
(9,'Empreendedorismo e Gestão de Empresas Farmacêuticas',45,0,'Obrigatória',G,['CF15.1','CF15.2','AM00.2','AM00.3'],{'GS09':3,'GS07':2,'GS12':3,'GS10.2':3,'GS10.1':3},['Gestão da Assistência Farmacêutica']),
(9,'Trabalho de Conclusão de Curso I',30,0,'Obrigatória',T,['AM00.1'],{'TI07':2},['Metodologia Científica']),
(9,'Estágio VII · Indústria Farmacêutica e Cosmética',0,0,'Estágio','',[],{},[],150,'AF'),
(9,'Estágio VIII · Análises Toxicológicas e de Alimentos',0,0,'Estágio','',[],{},[],60,'AC'),
# 10º
(10,'Práticas Integrativas e Complementares',30,0,'Obrigatória',C,['AM04.9','CF03.3'],{'CS17':3},[]),
(10,'Gestão da Qualidade em Serviços de Saúde',30,10,'Obrigatória',G,['AM04.3','CF15.4'],{'GS06':3,'GS11':3,'GS08':3,'GS04':3,'GS07':3},['Gestão da Assistência Farmacêutica']),
(10,'Trabalho de Conclusão de Curso II',30,0,'Obrigatória',T,['AM00.1'],{'TI07':3},['Trabalho de Conclusão de Curso I']),
(10,'Estágio IX · Especificidades Institucionais e Regionais',0,0,'Estágio','',[],{},[],80,'IR'),
(10,'ACEx V · Projeto integrador com a comunidade',0,0,'ACEx','',[],{},[],80),
(10,'Atividades Complementares',0,0,'Atividades complementares','',[],{},[],120),
]
BANK=[
('Farmácia Oncológica','Eletiva',C,30,0,['CF11.2'],{'CS02':3,'CS10.4':3}),
('Fitoterapia Clínica','Eletiva',C,30,0,['CF03.3'],{'CS16':3}),
('Homeopatia','Eletiva',T,30,0,['CF03.4'],{'TI01':2}),
('Ciência de Dados em Saúde','Eletiva',T,30,0,['AM02.4','AM02.5'],{'TI07':3}),
('Toxicologia Forense e Análises Toxicológicas','Eletiva',C,15,15,['CF09'],{'CS14':3}),
('Marketing e Gestão Comercial Farmacêutica','Eletiva',G,30,0,['CF15.2'],{'GS09':3}),
('Nutrição Clínica e Suplementação','Eletiva',C,30,0,['CF11.3'],{'CS16':3}),
('Língua Brasileira de Sinais (Libras)','Optativa','',30,0,['AM04.7'],{}),
('Farmácia Estética e Dermocosméticos','Eletiva',C,30,0,['CF04.2'],{'CS15':3}),
('Cuidado Farmacêutico em Saúde Mental','Eletiva',C,30,0,['CF02.4','CF02.6'],{'CS02':3,'CS10.7':3}),
('Cuidado Farmacêutico à Pessoa Idosa','Eletiva',C,30,0,['CF02.4','CF02.7'],{'CS10.6':3,'CS04':3}),
('Pesquisa Clínica e Assuntos Regulatórios','Eletiva',T,30,0,['CF13','CF14'],{'TI02':3,'TI03':3}),
]
import random
random.seed(7)
ids={}
def mid(name):
    if name not in ids: ids[name]='ex'+str(len(ids)+1).zfill(3)
    return ids[name]
periods=[{'id':f'p{i:02d}','number':i,'requiredTargetHours':0,'requiredTargetApplies':False,'courses':[]} for i in range(1,11)]
for row in D:
    per,name,t,p,typ,ax,meio,comps,pre=row[:9]
    tot=row[9] if len(row)>9 else t+p
    scen=row[10] if len(row)>10 else ''
    c={'id':mid(name),'name':name,'type':typ,'axis':ax,'theoryHours':t,'practiceHours':p,'totalHours':tot,'prerequisites':[mid(x) for x in pre],
       'competencies':[f'{k}:{v}' for k,v in comps.items()],'meio':meio,'scenario':scen,'notes':'','conteudo':'','pendencias':[]}
    periods[per-1]['courses'].append(c)
bank=[]
for name,typ,ax,t,p,meio,comps in BANK:
    bank.append({'id':mid(name),'name':name,'type':typ,'axis':ax,'theoryHours':t,'practiceHours':p,'totalHours':t+p,'prerequisites':[],
       'competencies':[f'{k}:{v}' for k,v in comps.items()],'meio':meio,'notes':'','conteudo':'','pendencias':[]})
# ementas e pendências de exemplo
for pr in periods:
    for c in pr['courses']:
        if c['name']=='Farmácia Clínica e Cuidado Farmacêutico':
            c['notes']='Fundamentos da farmácia clínica e do cuidado farmacêutico. Processo de cuidado centrado no paciente. Conciliação de medicamentos e revisão da farmacoterapia. Documentação clínica.'
            c['pendencias']=[{'id':'pd1','text':'Exemplo (apague ao adaptar): Revisar a ementa com a área de Farmacologia para evitar sobreposição de conteúdos.','ts':'2026-11-18T14:30:00.000Z'}]
        if c['name']=='Saúde Digital':
            c['pendencias']=[{'id':'pd2','text':'Exemplo (apague ao adaptar): Definir com o NDE a carga horária prática em laboratório de informática e telessaúde.','ts':'2026-12-02T10:05:00.000Z'}]
trails=[{'id':'tr1','name':'Clínica e hospitalar','desc':'Para quem pretende atuar no cuidado ao paciente, na atenção primária e em hospitais.','items':[{'courseId':mid('Farmácia Oncológica'),'period':9},{'courseId':mid('Nutrição Clínica e Suplementação'),'period':8},{'courseId':mid('Fitoterapia Clínica'),'period':10},{'courseId':mid('Língua Brasileira de Sinais (Libras)'),'period':6},{'courseId':mid('Cuidado Farmacêutico em Saúde Mental'),'period':8},{'courseId':mid('Cuidado Farmacêutico à Pessoa Idosa'),'period':9}]},
        {'id':'tr2','name':'Inovação, indústria e tecnologia','desc':'Para quem pretende atuar em pesquisa, desenvolvimento, indústria e saúde digital.','items':[{'courseId':mid('Ciência de Dados em Saúde'),'period':9},{'courseId':mid('Homeopatia'),'period':7},{'courseId':mid('Marketing e Gestão Comercial Farmacêutica'),'period':10},{'courseId':mid('Farmácia Estética e Dermocosméticos'),'period':8},{'courseId':mid('Pesquisa Clínica e Assuntos Regulatórios'),'period':9},{'courseId':mid('Toxicologia Forense e Análises Toxicológicas'),'period':10}]}]
st={'schema':'ppc-v5','course':{'name':'Farmácia (PPC modelo)','institution':'','totalTargetHours':4000,'requiredTargetHours':2500,'electiveTargetHours':180,'internshipTargetHours':800,'acexPercent':10,'activitiesPercent':3,'versionDate':'2026-12-20','versionStatus':'em elaboração','checklist':{'farmacia_universitaria':True,'estagio_sus':True,'colegiado':True,'nomenclatura':True}},
    'periods':periods,'electiveBank':bank,'trails':trails}
# estatísticas
req=sum(c['totalHours'] for p in periods for c in p['courses'] if c['type']=='Obrigatória')
ax={}
for p in periods:
    for c in p['courses']:
        if c['type']=='Obrigatória': ax[c['axis']]=ax.get(c['axis'],0)+c['totalHours']
est={}
for p in periods:
    for c in p['courses']:
        if c['type']=='Estágio': est[c['scenario']]=est.get(c['scenario'],0)+c['totalHours']
den=sum(c['totalHours'] for p in periods for c in p['courses'] if c['type']!='Estágio')
cf=sum(c['totalHours'] for p in periods for c in p['courses'] if c['type']!='Estágio' and any(m.startswith('CF') for m in c['meio']))
print('req',req,'axes',ax,'est',est,'cf',cf,den,round(cf/den*100,1))
print('per period',[sum(c['totalHours'] for c in p['courses']) for p in periods])
out='/* PPC modelo do DCN Farmácia: ponto de partida para o NDE, conforme a Res. CNE/CES nº 6/2017.\n   Inclui disciplinas estratégicas para a formação clínica e digital do farmacêutico:\n   Farmacoterapia I e II, Farmácia Clínica e Cuidado Farmacêutico, Semiologia e Propedêutica\n   Aplicada à Farmácia Clínica, Saúde Digital e Inteligência Artificial Aplicada às Ciências\n   Farmacêuticas. Gerado por tools/gen_exemplo.py; não representa nenhuma instituição. */\nconst DCN_EXEMPLO='+json.dumps({'format':'dcn-farmacia','formatVersion':1,'ppc':st},ensure_ascii=False)+';\n'
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets','js','exemplo.js'),'w',encoding='utf-8').write(out)
