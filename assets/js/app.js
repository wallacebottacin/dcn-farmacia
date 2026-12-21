'use strict';
/* DCN Farmácia · lógica da aplicação
   Copyright (C) 2025-2026 Wallace Entringer Bottacin
   Licença GPL-3.0-or-later, com termo adicional de atribuição (ver LICENSE e NOTICE.md).

   SUMÁRIO DO CÓDIGO
    1. Constantes e referenciais DCN (Res. CNE/CES nº 6/2017)
    2. Estado da aplicação (S) e funções auxiliares
    3. Modelo de dados e normalização (tolerante a dados antigos)
    4. Metas, totalizações de carga horária e verificação de conformidade
    5. Persistência: rascunho no navegador + arquivo do PPC (.csv, abre no Excel)
    6. Renderização das abas: PPC · Painel DCN · Caminho Formativo · Trilhas · Pendências · Relatório
    7. Modal de disciplina: CH, tipo, eixo, competências (fim/meio), pré-requisitos, ementa
    8. Versionamento por data, guia de primeiros passos e ajuda contextual
    9. Interações: arrastar e soltar, atalhos, delegação de eventos
   10. Robustez: captura global de erros, cópia de segurança do rascunho
   11. Inicialização

   MODELO DE DADOS (estado global S)
   S={
     course:{name, institution, totalTargetHours, requiredTargetHours,
             electiveTargetHours (CH mínima de eletivas para integralizar; os
             cálculos usam ESTE campo, e não a soma do banco),
             internshipTargetHours, acexPercent, activitiesPercent,
             versionDate, versionStatus, checklist:{chave:true}},
     periods:[{id, number, requiredTargetHours, requiredTargetApplies, editorOpen, courses:[Disciplina]}],
     electiveBank:[Disciplina],      (eletivas/optativas e outros componentes sem período fixo)
     trails:[{id, name, desc, items:[{courseId, period}]}]
   }
   Disciplina={id, name, type, axis, theoryHours, practiceHours, totalHours,
     prerequisites:[id], competencies:[código-fim], compLevels:{código:1..3 (Bloom)},
     meio:[código-meio], scenario (cenário do estágio: AF | AC | IR),
     notes (ementa), conteudo (conteúdo programático), pendencias:[{id,text,ts}], editorOpen}
*/
/* ═══════════ CONSTANTES ═════════════════════════════════════ */
const SCHEMA='ppc-v5',FORMAT='dcn-farmacia',FORMAT_VERSION=1;
const STORAGE='dcnfarmacia_v1',LEGACY=['ppc_v6','ppc_v5','ppc_v5_state','ppc_manager_v4'];
const TYPES=['Obrigatória','Eletiva','Optativa','Estágio','Atividades complementares','ACEx'];
const AXES=['Cuidado em Saúde','Tecnologia e Inovação em Saúde','Gestão em Saúde'];
const NO_AXIS=new Set(['Estágio','ACEx','Atividades complementares']);
const DCN_EXCL=new Set(['Estágio','ACEx','Atividades complementares']);
const DCN_TGTS={'Cuidado em Saúde':50,'Tecnologia e Inovação em Saúde':40,'Gestão em Saúde':10};
/* Art. 8º, § 3º: cenários de prática do estágio e percentuais de referência */
const SCENARIOS={
  AF:{label:'Fármacos, cosméticos, medicamentos e assistência farmacêutica',short:'Fármacos e AF',pct:60,ref:'Art. 8º, § 3º, I'},
  AC:{label:'Análises clínicas, genéticas e toxicológicas e alimentos',short:'Análises e alimentos',pct:30,ref:'Art. 8º, § 3º, II'},
  IR:{label:'Especificidades institucionais e regionais',short:'Institucionais e regionais',pct:10,ref:'Art. 8º, § 3º, III'}
};
const CSV_BASE_HEADERS=['schema','record_type','course_name','total_target_hours','required_target_hours','elective_target_hours','internship_target_hours','acex_percent','activities_percent','period_id','period_number','period_required_target_hours','period_target_applies','discipline_id','scope','name','type','axis','trail_id','theory_hours','practice_hours','total_hours','prerequisite_ids','notes','trail_name','competency_codes','meio_codes','version_date','version_status','conteudo','pendencias','trail_items'];
const CSV_HEADERS=CSV_BASE_HEADERS.concat(['internship_scenario','checklist_json','institution']);
const COL=Object.fromEntries(CSV_HEADERS.map((h,i)=>[h,i]));
/* ═══ COMPETÊNCIAS DCN · Res. CNE/CES nº 6/2017, Art. 5º ═════════════════════
   Codificação: por alínea/inciso. Quando uma alínea reúne mais de uma
   competência, o código-mãe agrega subcódigos (.1, .2…) · apenas os
   subcódigos (folhas) são atribuíveis às disciplinas.
   WHITE LABEL: para outro curso, basta substituir este bloco (e AXES/DCN_TGTS). */
const COMPETENCIES={
'Cuidado em Saúde':{prefix:'CS',groups:[
 {label:'Art. 5º, § 2º · Identificar e analisar as necessidades de saúde; planejar, executar e acompanhar ações em saúde',items:[
  {code:'CS01',ref:'I',text:'Acolhimento do indivíduo, verificação das necessidades, realização da anamnese farmacêutica e registro das informações referentes ao cuidado em saúde'},
  {code:'CS02',ref:'II',text:'Avaliação e manejo da farmacoterapia, com base em raciocínio clínico (necessidade, prescrição, efetividade, segurança, comodidade, acesso, adesão e custo)'},
  {code:'CS03',ref:'III',text:'Solicitação, realização e interpretação de exames clínico-laboratoriais e toxicológicos; verificação e avaliação de parâmetros fisiológicos, bioquímicos e farmacocinéticos, para acompanhamento farmacoterapêutico e provisão de outros serviços farmacêuticos'},
  {code:'CS04',ref:'IV',text:'Investigação de riscos relacionados à segurança do paciente, visando ao desenvolvimento de ações preventivas e corretivas'},
  {code:'CS05',ref:'V',text:'Identificação de situações de alerta para o encaminhamento a outro profissional ou serviço de saúde'},
  {code:'CS06',ref:'VI',text:'Planejamento, coordenação e realização de diagnóstico situacional de saúde, com base em estudos epidemiológicos, demográficos, farmacoepidemiológicos, farmacoeconômicos, clínico-laboratoriais e socioeconômicos'},
  {code:'CS07',ref:'VII',text:'Elaboração e aplicação de plano de cuidado farmacêutico, pactuado com o paciente e/ou cuidador e articulado com a equipe interprofissional de saúde'},
  {code:'CS08',ref:'VIII',text:'Prescrição de terapias farmacológicas e não farmacológicas e de outras intervenções relativas ao cuidado em saúde, conforme legislação específica'},
  {code:'CS09',ref:'IX',text:'Dispensação de medicamentos, considerando o acesso e o seu uso seguro e racional'},
  {code:'CS10',ref:'X',text:'Provisão de serviços farmacêuticos',subs:[
   {code:'CS10.1',text:'Rastreamento em saúde'},
   {code:'CS10.2',text:'Educação em saúde'},
   {code:'CS10.3',text:'Manejo de problemas de saúde autolimitados'},
   {code:'CS10.4',text:'Monitorização terapêutica de medicamentos'},
   {code:'CS10.5',text:'Conciliação de medicamentos'},
   {code:'CS10.6',text:'Revisão da farmacoterapia'},
   {code:'CS10.7',text:'Acompanhamento farmacoterapêutico'},
   {code:'CS10.8',text:'Gestão da clínica'}]},
  {code:'CS11',ref:'XI',text:'Esclarecimento ao indivíduo e, quando necessário, ao seu cuidador, sobre condição de saúde, tratamento, exames clínico-laboratoriais e outros aspectos do processo de cuidado'},
  {code:'CS12',ref:'XII',text:'Busca, seleção, organização, interpretação e divulgação de informações que orientem a tomada de decisões baseadas em evidências científicas'},
  {code:'CS13',ref:'XIII',text:'Promoção e educação em saúde, envolvendo o indivíduo, a família e a comunidade, identificando necessidades de aprendizagem e promovendo ações educativas'},
  {code:'CS14',ref:'XIV',text:'Realização e interpretação de exames clínico-laboratoriais e toxicológicos, para fins de complementação de diagnóstico e prognóstico'},
  {code:'CS15',ref:'XV',text:'Prescrição, orientação, aplicação e acompanhamento, visando ao uso adequado de cosméticos e outros produtos para a saúde'},
  {code:'CS16',ref:'XVI',text:'Orientação sobre o uso seguro e racional de alimentos (incluindo parenterais, enterais e suplementos) e de plantas medicinais e fitoterápicos de eficácia comprovada'},
  {code:'CS17',ref:'XVII',text:'Prescrição, aplicação e acompanhamento das práticas integrativas e complementares'}]}]},
'Tecnologia e Inovação em Saúde':{prefix:'TI',groups:[
 {label:'Art. 5º, § 4º, I · Pesquisar, desenvolver, inovar, produzir, controlar e garantir a qualidade de:',items:[
  {code:'TI01',ref:'I.a',text:'Fármacos, medicamentos e insumos'},
  {code:'TI02',ref:'I.b',text:'Biofármacos, biomedicamentos, imunobiológicos, hemocomponentes, hemoderivados e outros produtos biotecnológicos e biológicos'},
  {code:'TI03',ref:'I.c',text:'Reagentes químicos, bioquímicos e outros produtos para diagnóstico'},
  {code:'TI04',ref:'I.d',text:'Alimentos, preparações parenterais e enterais, suplementos alimentares e dietéticos'},
  {code:'TI05',ref:'I.e',text:'Cosméticos, saneantes e domissanitários'},
  {code:'TI06',ref:'I.f',text:'Outros produtos relacionados à saúde'}]},
 {label:'Art. 5º, § 4º, II · Pesquisar, desenvolver, inovar, fiscalizar, gerenciar e garantir a qualidade de tecnologias de processos e serviços aplicados à saúde:',items:[
  {code:'TI07',ref:'II.a',text:'Tecnologias relacionadas a processos, práticas e serviços de saúde'},
  {code:'TI08',ref:'II.b',text:'Sustentabilidade do meio ambiente e minimização de riscos'},
  {code:'TI09',ref:'II.c',text:'Avaliação da infraestrutura necessária à adequação de instalações e equipamentos'},
  {code:'TI10',ref:'II.d',text:'Avaliação e implantação de procedimentos adequados de embalagem e de rotulagem'},
  {code:'TI11',ref:'II.e',text:'Administração da logística de armazenamento e de transporte'},
  {code:'TI12',ref:'II.f',text:'Tecnologia de informação e compartilhamento de conhecimentos',subs:[
   {code:'TI12.1',text:'Incorporação de tecnologia de informação'},
   {code:'TI12.2',text:'Orientação e compartilhamento de conhecimentos com a equipe de trabalho'}]}]}]},
'Gestão em Saúde':{prefix:'GS',groups:[
 {label:'Art. 5º, § 6º, I · Identificar e registrar os problemas e as necessidades de saúde:',items:[
  {code:'GS01',ref:'I.a',text:'Conhecer e compreender as políticas públicas de saúde, aplicando-as de forma articulada nas diferentes instâncias'},
  {code:'GS02',ref:'I.b',text:'Conhecer e compreender a organização dos serviços e do sistema de saúde'},
  {code:'GS03',ref:'I.c',text:'Conhecer e compreender a gestão da informação'},
  {code:'GS04',ref:'I.d',text:'Participar das instâncias consultivas e deliberativas de políticas de saúde'}]},
 {label:'Art. 5º, § 6º, II · Elaborar, implementar, acompanhar e avaliar plano de intervenção, processos e projetos:',items:[
  {code:'GS05',ref:'II.a',text:'Conhecer e avaliar os diferentes modelos de gestão em saúde'},
  {code:'GS06',ref:'II.b',text:'Conhecer e aplicar ferramentas, programas e indicadores que visem à qualidade e à segurança dos serviços prestados'},
  {code:'GS07',ref:'II.c',text:'Propor ações baseadas em evidências científicas, fundamentadas em realidades socioculturais, econômicas e políticas'},
  {code:'GS08',ref:'II.d',text:'Estabelecer e avaliar planos de intervenção e processos de trabalho'},
  {code:'GS09',ref:'II.e',text:'Conhecer e compreender as bases da administração e da gestão das empresas farmacêuticas'}]},
 {label:'Art. 5º, § 6º, III · Promover o desenvolvimento de pessoas e equipes:',items:[
  {code:'GS10',ref:'III.a',text:'Legislação trabalhista, definição de funções e integração das pessoas',subs:[
   {code:'GS10.1',text:'Conhecer a legislação que rege as relações com os trabalhadores'},
   {code:'GS10.2',text:'Atuar na definição de funções e na sua integração com os objetivos da organização do serviço'}]},
  {code:'GS11',ref:'III.b',text:'Desenvolver a avaliação participativa das ações e dos serviços em saúde'},
  {code:'GS12',ref:'III.c',text:'Selecionar, capacitar e gerenciar pessoas, visando à implantação e à otimização de projetos, processos e planos de ação'}]}]}
};
/* Índice code → {axis,text,ref,parent,hasSubs}; apenas folhas são atribuíveis */
const COMP_INDEX={};
Object.entries(COMPETENCIES).forEach(([ax,def])=>{
  def.groups.forEach(g=>g.items.forEach(it=>{
    COMP_INDEX[it.code]={axis:ax,text:it.text,ref:it.ref,parent:null,hasSubs:!!it.subs};
    (it.subs||[]).forEach(s=>{COMP_INDEX[s.code]={axis:ax,text:s.text,ref:it.ref,parent:it.code,hasSubs:false};});
  }));
});
function leafCompCodes(ax){
  const out=[],def=COMPETENCIES[ax];if(!def)return out;
  def.groups.forEach(g=>g.items.forEach(it=>{if(it.subs)it.subs.forEach(s=>out.push(s.code));else out.push(it.code);}));
  return out;
}
/* ═══ NÍVEIS BLOOM (atividades-fim) ══════════════════════════
   N1 Conhecer (lembrar/compreender) · N2 Aplicar (aplicar/analisar)
   · N3 Dominar (avaliar/criar). Competência plena = atinge N3. */
const BLOOM={1:{tag:'N1',nome:'Conhecer',desc:'lembrar / compreender'},
             2:{tag:'N2',nome:'Aplicar',desc:'aplicar / analisar'},
             3:{tag:'N3',nome:'Dominar',desc:'avaliar / criar'}};
const BLOOM_CLR={1:'#103f4c',2:'#906814',3:'#2a7264'};

/* ═══ ATIVIDADES-MEIO · Art. 6º, parágrafo único ══════════════
   Duas famílias independentes (inclusive para estatística):
   AM = caput + incisos I a IV · CF = inciso V (Ciências Farmacêuticas, alíneas "a" a "o").
   Subcódigos = unidades temáticas; apenas folhas são atribuíveis.
   Sem restrição de eixo: qualquer disciplina pode receber códigos-meio. */
const MEIO_FAMILIES=[
{key:'AM',label:'Áreas de Conhecimento · Art. 6º, caput e incisos I a IV',items:[
 {code:'AM00',ref:'caput',text:'Pesquisa, gestão e empreendedorismo (transversais)',subs:[
  {code:'AM00.1',text:'Pesquisa'},
  {code:'AM00.2',text:'Gestão'},
  {code:'AM00.3',text:'Empreendedorismo'}]},
 {code:'AM01',ref:'I',text:'Ciências Humanas e Sociais Aplicadas',subs:[
  {code:'AM01.1',text:'Ciências humanas e sociais aplicadas'},
  {code:'AM01.2',text:'Ética e bioética'},
  {code:'AM01.3',text:'Determinantes sociais da saúde (fatores sociais, econômicos, políticos, culturais, de gênero e de orientação sexual, étnico-raciais, psicológicos e comportamentais, ambientais) no processo saúde-doença do indivíduo e da população'}]},
 {code:'AM02',ref:'II',text:'Ciências Exatas, aplicadas às ciências farmacêuticas',subs:[
  {code:'AM02.1',text:'Ciências químicas'},
  {code:'AM02.2',text:'Ciências físicas'},
  {code:'AM02.3',text:'Matemática'},
  {code:'AM02.4',text:'Estatística'},
  {code:'AM02.5',text:'Tecnologia de informação'}]},
 {code:'AM03',ref:'III',text:'Ciências Biológicas',subs:[
  {code:'AM03.1',text:'Bases moleculares e celulares'},
  {code:'AM03.2',text:'Organização estrutural de protistas, fungos e vegetais de interesse farmacêutico'},
  {code:'AM03.3',text:'Processos fisiológicos, patológicos e fisiopatológicos da estrutura e função de tecidos, órgãos, sistemas e aparelhos, dentro dos ciclos de vida'},
  {code:'AM03.4',text:'Agentes infecciosos e parasitários'},
  {code:'AM03.5',text:'Fatores de risco e de proteção para o desenvolvimento de doenças'}]},
 {code:'AM04',ref:'IV',text:'Ciências da Saúde',subs:[
  {code:'AM04.1',text:'Saúde coletiva'},
  {code:'AM04.2',text:'Organização e gestão de pessoas, de serviços e do sistema de saúde'},
  {code:'AM04.3',text:'Programas e indicadores de qualidade e segurança dos serviços'},
  {code:'AM04.4',text:'Políticas de saúde'},
  {code:'AM04.5',text:'Legislação sanitária'},
  {code:'AM04.6',text:'Epidemiologia'},
  {code:'AM04.7',text:'Comunicação'},
  {code:'AM04.8',text:'Educação em saúde'},
  {code:'AM04.9',text:'Práticas integrativas e complementares'}]}]},
{key:'CF',label:'Ciências Farmacêuticas · Art. 6º, inciso V (alíneas "a" a "o")',items:[
 {code:'CF01',ref:'V.a',text:'Assistência farmacêutica e vigilâncias',subs:[
  {code:'CF01.1',text:'Assistência farmacêutica em todos os níveis de atenção à saúde'},
  {code:'CF01.2',text:'Serviços farmacêuticos'},
  {code:'CF01.3',text:'Farmacoepidemiologia'},
  {code:'CF01.4',text:'Farmacoeconomia'},
  {code:'CF01.5',text:'Farmacovigilância, hemovigilância e tecnovigilância'}]},
 {code:'CF02',ref:'V.b',text:'Farmacologia, clínica e cuidado',subs:[
  {code:'CF02.1',text:'Farmacologia e farmacologia clínica'},
  {code:'CF02.2',text:'Semiologia farmacêutica'},
  {code:'CF02.3',text:'Terapias farmacológicas e não farmacológicas'},
  {code:'CF02.4',text:'Farmácia clínica'},
  {code:'CF02.5',text:'Toxicologia'},
  {code:'CF02.6',text:'Serviços clínico-farmacêuticos e procedimentos dirigidos ao paciente, família e comunidade'},
  {code:'CF02.7',text:'Cuidados farmacêuticos e segurança do paciente'}]},
 {code:'CF03',ref:'V.c',text:'Química farmacêutica e produtos naturais',subs:[
  {code:'CF03.1',text:'Química farmacêutica e medicinal'},
  {code:'CF03.2',text:'Farmacognosia e química de produtos naturais'},
  {code:'CF03.3',text:'Fitoterapia'},
  {code:'CF03.4',text:'Homeopatia'}]},
 {code:'CF04',ref:'V.d',text:'Farmacotécnica e tecnologia farmacêutica',subs:[
  {code:'CF04.1',text:'Farmacotécnica'},
  {code:'CF04.2',text:'Tecnologia farmacêutica, processos e operações magistrais e industriais (alopáticos, homeopáticos, fitoterápicos, cosméticos, radiofármacos, alimentos e outros produtos para a saúde)'},
  {code:'CF04.3',text:'Planejamento e desenvolvimento de insumos, fármacos, medicamentos e cosméticos'}]},
 {code:'CF05',ref:'V.e',text:'Controle e garantia da qualidade de produtos, processos e serviços farmacêuticos'},
 {code:'CF06',ref:'V.f',text:'Deontologia e legislação',subs:[
  {code:'CF06.1',text:'Deontologia farmacêutica'},
  {code:'CF06.2',text:'Legislação sanitária e profissional'}]},
 {code:'CF07',ref:'V.g',text:'Análises clínicas',subs:[
  {code:'CF07.1',text:'Microbiologia clínica'},
  {code:'CF07.2',text:'Botânica aplicada'},
  {code:'CF07.3',text:'Imunologia clínica'},
  {code:'CF07.4',text:'Bioquímica clínica'},
  {code:'CF07.5',text:'Hematologia clínica'},
  {code:'CF07.6',text:'Parasitologia clínica'},
  {code:'CF07.7',text:'Citopatologia clínica'}]},
 {code:'CF08',ref:'V.h',text:'Genética e biologia molecular',subs:[
  {code:'CF08.1',text:'Genética'},
  {code:'CF08.2',text:'Biologia molecular'}]},
 {code:'CF09',ref:'V.i',text:'Análises toxicológicas (processos e técnicas das diversas áreas da toxicologia)'},
 {code:'CF10',ref:'V.j',text:'Gestão de serviços farmacêuticos'},
 {code:'CF11',ref:'V.k',text:'Farmácia hospitalar e especialidades',subs:[
  {code:'CF11.1',text:'Farmácia hospitalar'},
  {code:'CF11.2',text:'Farmácia em oncologia'},
  {code:'CF11.3',text:'Terapia nutricional'}]},
 {code:'CF12',ref:'V.l',text:'Análises de água, alimentos, medicamentos, cosméticos, saneantes e domissanitários'},
 {code:'CF13',ref:'V.m',text:'P&D para inovação, produção, avaliação, controle e garantia da qualidade de insumos e produtos para a saúde (fármacos, biofármacos, imunobiológicos, hemoderivados, diagnóstico, alimentos e demais), incluindo farmacogenética/farmacogenômica e aspectos regulatórios'},
 {code:'CF14',ref:'V.n',text:'P&D para inovação, produção, avaliação, controle, garantia da qualidade e aspectos regulatórios em processos e serviços de assistência farmacêutica e de atenção à saúde'},
 {code:'CF15',ref:'V.o',text:'Gestão e empreendedorismo',subs:[
  {code:'CF15.1',text:'Projetos e processos'},
  {code:'CF15.2',text:'Empreendimentos farmacêuticos'},
  {code:'CF15.3',text:'Assistência farmacêutica e estabelecimentos de saúde'},
  {code:'CF15.4',text:'Serviços farmacêuticos'}]}]}
];
/* Índice code → {family,text,ref,parent,hasSubs} */
const MEIO_INDEX={};
MEIO_FAMILIES.forEach(f=>f.items.forEach(it=>{
  MEIO_INDEX[it.code]={family:f.key,text:it.text,ref:it.ref||'',parent:null,hasSubs:!!it.subs};
  (it.subs||[]).forEach(s=>{MEIO_INDEX[s.code]={family:f.key,text:s.text,ref:it.ref||'',parent:it.code,hasSubs:false};});
}));
function leafMeioCodes(famKey){
  const out=[];
  MEIO_FAMILIES.filter(f=>!famKey||f.key===famKey).forEach(f=>f.items.forEach(it=>{
    if(it.subs)it.subs.forEach(s=>out.push(s.code));else out.push(it.code);
  }));
  return out;
}

/* ═══════════ INTEGRIDADE DOS REFERENCIAIS ═══════════════════
   Os referenciais normativos (DCN) são dados de referência, não de
   trabalho: congelados em profundidade para impedir alteração
   acidental em tempo de execução. */
function deepFreeze(o){
  Object.getOwnPropertyNames(o).forEach(k=>{
    const v=o[k];
    if(v&&typeof v==='object'&&!Object.isFrozen(v))deepFreeze(v);
  });
  return Object.freeze(o);
}
[COMPETENCIES,COMP_INDEX,MEIO_FAMILIES,MEIO_INDEX,BLOOM,BLOOM_CLR,DCN_TGTS,TYPES,AXES].forEach(deepFreeze);

/* ═══════════ CAPTURA GLOBAL DE ERROS ════════════════════════
   Nenhum erro inesperado deve passar em silêncio nem derrubar a
   sessão: registra no console (diagnóstico) e avisa o usuário,
   lembrando que o rascunho permanece salvo. */
let _lastErrToast=0;
function _reportError(kind,detail){
  try{console.error(`[${APP.nome} v${APP.versao}] ${kind}:`,detail);}catch(_){}
  const now=Date.now();
  if(now-_lastErrToast>10000){ /* no máximo 1 aviso a cada 10 s */
    _lastErrToast=now;
    try{toast('⚠ Ocorreu um erro inesperado. Seu rascunho continua salvo · se persistir, exporte o CSV e recarregue a página.','warn');}catch(_){}
  }
}
function _storageGet(key){
  try{return window.localStorage?.getItem(key)||null;}
  catch(e){_reportError('Falha ao ler o rascunho local',e);return null;}
}
window.addEventListener('error',e=>_reportError('Erro não tratado',e.error||e.message));
window.addEventListener('unhandledrejection',e=>_reportError('Promessa rejeitada',e.reason));

/* Mapa código-fim → [{c:disciplina, lvl:nível Bloom}] (períodos + banco) */
function compCoverage(){
  const cov={};
  allCourses().forEach(c=>{(c.competencies||[]).forEach(code=>{
    (cov[code]=cov[code]||[]).push({c,lvl:(c.compLevels||{})[code]||1});
  });});
  return cov;
}
/* Mapa código-meio → [disciplinas] */
function meioCoverage(){
  const cov={};
  allCourses().forEach(c=>{(c.meio||[]).forEach(code=>{(cov[code]=cov[code]||[]).push(c);});});
  return cov;
}
/* Art. 7º, § 3º · Ciências Farmacêuticas ≥ 50% da CH (exceto estágio) */
function cfStats(){
  const per=allPeriodCourses().filter(c=>c.type!=='Estágio');
  const den=per.reduce((s,c)=>s+n(c.totalHours),0);
  const cfDiscs=per.filter(c=>(c.meio||[]).some(code=>code.startsWith('CF')));
  const num=cfDiscs.reduce((s,c)=>s+n(c.totalHours),0);
  return{num,den,nd:cfDiscs.length,pct:den>0?num/den*100:0};
}
/* Sort: by axis order then alphabetical */
const AXIS_ORD={'Cuidado em Saúde':0,'Tecnologia e Inovação em Saúde':1,'Gestão em Saúde':2};
const AXIS_KEY={'Cuidado em Saúde':'cs','Tecnologia e Inovação em Saúde':'ti','Gestão em Saúde':'gs','':''};
const AX_SHORT={'Cuidado em Saúde':'Cuidado','Tecnologia e Inovação em Saúde':'Tecnologia','Gestão em Saúde':'Gestão'};
const AX_COL={'Cuidado em Saúde':'#2a7264','Tecnologia e Inovação em Saúde':'#9b3927','Gestão em Saúde':'#906814'};
const TBADGE={'Obrigatória':'b-obr','Eletiva':'b-ele','Optativa':'b-opt','Estágio':'b-est','Atividades complementares':'b-atv','ACEx':'b-acex'};
const TCOL={'Obrigatória':'#103f4c','Eletiva':'#6b3d82','Optativa':'#6a7860','Estágio':'#906814','Atividades complementares':'#7a4a2d','ACEx':'#2a7264'};
const PC=['#103f4c','#2a7264','#6b3d82','#906814','#9b3927','#4a6b3a','#2a4a72','#724a2a','#3d6b5a','#5a3d72','#6b5a2a','#4a2a5a'];

/* ═══════════ STATE ══════════════════════════════════════════ */
let S=null,activeTab='ppc',fileHandle=null,dragId=null;
let M={disc:null,pid:null,pqWork:[],compWork:[],compLv:{},meioWork:[],pendWork:[],isNew:false};

/* ═══════════ HELPERS ════════════════════════════════════════ */
const n=v=>{const x=Number(String(v??'').replace(',','.'));return isFinite(x)?x:0;};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>n(v).toLocaleString('pt-BR',{maximumFractionDigits:1});
const signed=v=>{const x=n(v);return`${x>0?'+':''}${fmt(x)}`;};
const uid=()=>'id'+Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);
/* Identificadores vindos de arquivos externos são reduzidos a [A-Za-z0-9_-]:
   eles entram em atributos HTML e em chamadas de eventos, e um arquivo
   compartilhado por terceiros não pode injetar código na página. */
const safeId=v=>String(v??'').replace(/[^A-Za-z0-9_-]/g,'_').slice(0,64);
const pClr=i=>PC[i%PC.length];
const clean=v=>String(v||'').replace(/\s+/g,' ').trim();
const hasV=v=>v!==undefined&&v!==null&&v!=='';
const opts=(arr,cur)=>arr.map(v=>`<option value="${esc(v)}"${v===cur?' selected':''}>${esc(v)}</option>`).join('');
function allPeriodCourses(){return S.periods.flatMap(p=>p.courses);}
function allCourses(){return allPeriodCourses().concat(S.electiveBank);}
function findPeriod(id){return S.periods.find(p=>p.id===id);}
function findCourse(id){return allCourses().find(c=>c.id===id);}
function findPeriodOf(cid){return S.periods.find(p=>p.courses.some(c=>c.id===cid));}
function removeCoursesEverywhere(ids){
  const rm=new Set((ids||[]).filter(Boolean));if(!rm.size||!S)return;
  S.periods.forEach(p=>{p.courses=p.courses.filter(c=>!rm.has(c.id));});
  S.electiveBank=S.electiveBank.filter(c=>!rm.has(c.id));
  S.trails.forEach(t=>{t.items=(t.items||[]).filter(it=>!rm.has(it?.courseId));});
  allCourses().forEach(c=>{c.prerequisites=(c.prerequisites||[]).filter(id=>!rm.has(id));});
}
/* Verdadeiro se "ancId" já depende (direta ou indiretamente) de "id":
   impede pré-requisitos circulares (A exige B, que exige A). */
function dependsOn(id,ancId){
  const byId={};allCourses().forEach(c=>byId[c.id]=c);
  return ancestorsOf(id,byId).has(ancId);
}
function sum(a){return a.reduce((s,v)=>s+v,0);}
function mean(a){return a.length?sum(a)/a.length:0;}
function std(a){if(a.length<2)return 0;const m=mean(a);return Math.sqrt(a.reduce((s,v)=>s+Math.pow(v-m,2),0)/a.length);}
/* Ordenação: eixo e, dentro do eixo, ordem alfabética */
function sortDiscs(a,b){
  const ao=a.axis?AXIS_ORD[a.axis]??3:3, bo=b.axis?AXIS_ORD[b.axis]??3:3;
  if(ao!==bo)return ao-bo;
  return a.name.localeCompare(b.name,'pt-BR');
}

/* ═══════════ MODELO DE DADOS ════════════════════════════════ */
function makeCourse(name='Nova disciplina',th=0,ph=0,total=null,type='Obrigatória',axis=''){
  return{id:uid(),name,type,axis:NO_AXIS.has(type)?'':axis,trailId:'',
    theoryHours:th,practiceHours:ph,totalHours:total??th+ph,prerequisites:[],
    competencies:[],compLevels:{},meio:[],scenario:'',notes:'',conteudo:'',pendencias:[],editorOpen:false};
}
function makePeriod(num,courses=[]){
  return{id:uid(),number:num,requiredTargetHours:0,requiredTargetApplies:true,editorOpen:false,courses};
}
function inferType(name){
  if(/ACEx|extensionistas?|curriculariza[cç][aã]o da extens/i.test(name))return'ACEx';
  if(/atividades?\s*complementares?/i.test(name))return'Atividades complementares';
  if(/est[aá]gio/i.test(name))return'Estágio';
  if(/optativa/i.test(name))return'Optativa';
  if(/eletiva/i.test(name))return'Eletiva';
  return'Obrigatória';
}
/* Valores iniciais de um PPC novo, coerentes com a Res. CNE/CES nº 6/2017:
   4.000 h de referência (Art. 7º, § 1º); estágio de 20% (Art. 8º, § 3º);
   atividades complementares no teto de 3% (Art. 10, § 2º); extensão de 10%
   (Res. CNE/CES nº 7/2018, Art. 4º). As metas fecham exatamente em 4.000 h. */
const DEFAULT_COURSE={name:'Farmácia',institution:'',totalTargetHours:4000,requiredTargetHours:2500,electiveTargetHours:180,
  internshipTargetHours:800,acexPercent:10,activitiesPercent:3};
function newState(name){
  return normalize({schema:SCHEMA,course:{...DEFAULT_COURSE,name:name||DEFAULT_COURSE.name,versionDate:_todayIso(),versionStatus:'em elaboração'},periods:[],electiveBank:[],trails:[]});
}

/* ═══════════ NORMALIZAÇÃO ═══════════════════════════════════ */
function normalize(st){
  if(!st||typeof st!=='object'||Array.isArray(st))st={};
  st.schema=SCHEMA;
  if(!st.course||typeof st.course!=='object'||Array.isArray(st.course))st.course={};
  const c=st.course;
  c.name=clean(c.name)||DEFAULT_COURSE.name;
  c.institution=clean(c.institution);
  ['totalTargetHours','requiredTargetHours','electiveTargetHours','internshipTargetHours','acexPercent','activitiesPercent'].forEach(k=>{
    c[k]=hasV(c[k])?Math.max(0,n(c[k])):DEFAULT_COURSE[k];
  });
  /* Aceita AAAA-MM-DD e também DD/MM/AAAA (data reformatada pelo Excel) */
  const vd=String(c.versionDate??'').trim(),br=vd.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  c.versionDate=/^\d{4}-\d{2}-\d{2}$/.test(vd)?vd:br?`${br[3]}-${br[2].padStart(2,'0')}-${br[1].padStart(2,'0')}`:'';
  c.versionStatus=typeof c.versionStatus==='string'&&c.versionStatus?c.versionStatus:'em elaboração';
  const ck=c.checklist&&typeof c.checklist==='object'&&!Array.isArray(c.checklist)?c.checklist:{};
  c.checklist={};Object.keys(ck).forEach(k=>{if(MANUAL_KEYS.has(k)&&ck[k])c.checklist[k]=true;});
  st.periods=Array.isArray(st.periods)?st.periods.filter(p=>p&&typeof p==='object'&&!Array.isArray(p)):[];
  st.electiveBank=Array.isArray(st.electiveBank)?st.electiveBank.filter(c=>c&&typeof c==='object'&&!Array.isArray(c)):[];
  st.trails=Array.isArray(st.trails)?st.trails.filter(t=>t&&typeof t==='object'&&!Array.isArray(t)):[];
  st.periods.forEach(p=>{p.courses=Array.isArray(p.courses)?p.courses.filter(c=>c&&typeof c==='object'&&!Array.isArray(c)):[];});
  const _allD=st.periods.flatMap(p=>p.courses).concat(st.electiveBank);
  normCourses(_allD);
  /* Identificadores duplicados (p. ex., planilhas montadas à mão) recebem novo id */
  const seenC=new Set();
  _allD.forEach(d=>{if(seenC.has(d.id))d.id=uid();seenC.add(d.id);});
  _allD.forEach(d=>{d.prerequisites=d.prerequisites.filter(id=>id!==d.id&&seenC.has(id));});
  const seenP=new Set();
  st.periods.forEach((p,i)=>{
    p.id=safeId(p.id)||uid();if(seenP.has(p.id))p.id=uid();seenP.add(p.id);
    p.number=Math.max(1,Math.round(n(p.number))||i+1);
    p.requiredTargetHours=Math.max(0,n(p.requiredTargetHours??p.targetHours));
    p.requiredTargetApplies=p.requiredTargetApplies!==false;
    p.editorOpen=Boolean(p.editorOpen);
  });
  /* Numeração contínua 1..n, na ordem dos números informados */
  st.periods.sort((a,b)=>a.number-b.number).forEach((p,i)=>{p.number=i+1;});
  /* Trilhas formativas: obrigatórias + eletivas/optativas sugeridas por período */
  const _eleIds=new Set(_allD.filter(c=>c.type==='Eletiva'||c.type==='Optativa').map(c=>c.id));
  const seenT=new Set();
  st.trails.forEach(t=>{
    t.id=safeId(t.id)||uid();if(seenT.has(t.id))t.id=uid();seenT.add(t.id);
    t.name=typeof t.name==='string'&&clean(t.name)?clean(t.name):'Trilha';
    t.desc=typeof t.desc==='string'?t.desc:'';
    t.items=Array.isArray(t.items)?t.items:[];
    const seen=new Set();
    t.items=t.items.filter(it=>{
      const cid=safeId(it?.courseId);
      if(!cid||!_eleIds.has(cid)||seen.has(cid))return false;
      it.courseId=cid;seen.add(cid);
      it.period=Math.min(Math.max(1,Math.round(n(it.period))||1),Math.max(1,st.periods.length));
      return true;
    });
  });
  return st;
}
function normCourses(cs){
  if(!Array.isArray(cs))return;
  cs.forEach(c=>{
    c.id=safeId(c.id)||uid();c.name=clean(c.name)||'Nova disciplina';
    c.type=TYPES.includes(c.type)?c.type:inferType(c.name);
    if(NO_AXIS.has(c.type))c.axis='';
    else if(!AXES.includes(c.axis))c.axis='';
    c.trailId=typeof c.trailId==='string'?c.trailId:'';
    c.theoryHours=Math.max(0,n(c.theoryHours));c.practiceHours=Math.max(0,n(c.practiceHours));
    const declaredTotal=n(c.totalHours);
    c.totalHours=declaredTotal>0?declaredTotal:c.theoryHours+c.practiceHours;
    c.prerequisites=[...new Set((Array.isArray(c.prerequisites)?c.prerequisites:String(c.prerequisites||'').split('|')).map(v=>safeId(String(v).trim())).filter(Boolean))];
    /* Cenário de prática do estágio (Art. 8º, § 3º); só faz sentido para Estágio */
    c.scenario=c.type==='Estágio'&&SCENARIOS[c.scenario]?c.scenario:'';
    /* Atividades-fim: somente códigos-folha válidos e do próprio eixo da
       disciplina, com nível Bloom 1 a 3 (entradas "CODE:NÍVEL" são aceitas;
       sem nível declarado, assume N1 · base). Tolerante a dados antigos. */
    c.competencies=Array.isArray(c.competencies)?c.competencies:String(c.competencies||'').split('|').filter(Boolean);
    const _lvIn=(c.compLevels&&typeof c.compLevels==='object')?{...c.compLevels}:{};
    c.competencies=c.competencies.map(s=>{
      const m=String(s).split(':');
      if(m[1]&&!isNaN(parseInt(m[1])))_lvIn[m[0]]=parseInt(m[1]);
      return m[0];
    });
    c.competencies=[...new Set(c.competencies.filter(code=>COMP_INDEX[code]&&!COMP_INDEX[code].hasSubs&&COMP_INDEX[code].axis===c.axis))].sort();
    c.compLevels={};
    c.competencies.forEach(code=>{c.compLevels[code]=Math.min(3,Math.max(1,parseInt(_lvIn[code])||1));});
    /* Atividades-meio: códigos-folha válidos, sem restrição de eixo/tipo */
    c.meio=Array.isArray(c.meio)?c.meio:String(c.meio||'').split('|').filter(Boolean);
    c.meio=[...new Set(c.meio.filter(code=>MEIO_INDEX[code]&&!MEIO_INDEX[code].hasSubs))].sort();
    c.notes=typeof c.notes==='string'?c.notes:String(c.notes??'');c.editorOpen=Boolean(c.editorOpen??c.open);
    /* Ementa (notes) já existente; conteúdo programático e pendências (v11) */
    c.conteudo=typeof c.conteudo==='string'?c.conteudo:'';
    if(!Array.isArray(c.pendencias)){
      if(typeof c.pendencias==='string'&&c.pendencias.trim().startsWith('[')){
        try{c.pendencias=JSON.parse(c.pendencias);}catch(e){c.pendencias=[];}
      }else c.pendencias=[];
    }
    c.pendencias=c.pendencias
      .filter(p=>p&&String(p.text||'').trim())
      .map(p=>({id:safeId(p.id)||uid(),text:String(p.text).trim(),ts:typeof p.ts==='string'&&!isNaN(new Date(p.ts))?p.ts:new Date().toISOString()}));
  });
}

/* ═══════════ TARGETS / ACTUALS ══════════════════════════════ */
function targets(){
  const c=S.course,tot=n(c.totalTargetHours),req=n(c.requiredTargetHours),
    ele=n(c.electiveTargetHours),inst=n(c.internshipTargetHours),
    acex=tot*n(c.acexPercent)/100,acts=tot*n(c.activitiesPercent)/100;
  return{tot,req,ele,inst,acex,acts,comp:req+ele,alloc:req+ele+inst+acex+acts};
}
function actuals(){
  const all=allCourses();
  return{
    total:all.filter(c=>c.type!=='Eletiva'&&c.type!=='Optativa').reduce((s,c)=>s+n(c.totalHours),0)+n(S.course.electiveTargetHours),
    required:allPeriodCourses().filter(c=>c.type==='Obrigatória').reduce((s,c)=>s+n(c.totalHours),0),
    elective:allCourses().filter(c=>c.type==='Eletiva'||c.type==='Optativa').reduce((s,c)=>s+n(c.totalHours),0),
    internship:all.filter(c=>c.type==='Estágio').reduce((s,c)=>s+n(c.totalHours),0),
    acex:all.filter(c=>c.type==='ACEx').reduce((s,c)=>s+n(c.totalHours),0),
    activities:all.filter(c=>c.type==='Atividades complementares').reduce((s,c)=>s+n(c.totalHours),0),
  };
}
/* DCN base = disciplines WITH an explicit axis, excluding DCN_EXCL types.
   "Sem eixo" disciplines do NOT contribute to any axis calculation. */
function axisBase(){
  return allPeriodCourses()
    .filter(c=>!DCN_EXCL.has(c.type)&&AXES.includes(c.axis))
    .reduce((s,c)=>s+n(c.totalHours),0);
}
function axisTotal(ax){
  return allPeriodCourses().filter(c=>!DCN_EXCL.has(c.type)&&c.axis===ax).reduce((s,c)=>s+n(c.totalHours),0);
}
function axisTotal_p(p,ax){
  return p.courses.filter(c=>!DCN_EXCL.has(c.type)&&c.axis===ax).reduce((s,c)=>s+n(c.totalHours),0);
}
function axisBase_p(p){
  return p.courses.filter(c=>!DCN_EXCL.has(c.type)&&AXES.includes(c.axis)).reduce((s,c)=>s+n(c.totalHours),0);
}
function periodCurricular(p){
  return p.courses.filter(c=>['Obrigatória','Eletiva','Optativa'].includes(c.type)).reduce((s,c)=>s+n(c.totalHours),0);
}
function periodTotal(p){return p.courses.reduce((s,c)=>s+n(c.totalHours),0);}

/* ═══════════ VERIFICAÇÃO DE CONFORMIDADE ════════════════════
   Itens verificados automaticamente a partir dos dados do PPC e itens
   de verificação documental (marcados pelo NDE). Cada item cita o
   dispositivo da Res. CNE/CES nº 6/2017 que o fundamenta. */
const MANUAL_CHECKS=[
  {key:'estagio_regulamento',art:'Art. 8º, caput e § 1º',title:'Estágios regulamentados e institucionalizados',why:'Os estágios precisam de regulamento próprio, com carga horária, convênios, formas de apresentação, orientação, supervisão e coordenação definidos.'},
  {key:'farmacia_universitaria',art:'Art. 8º, § 5º',title:'Farmácia Universitária como cenário obrigatório de estágio',why:'A Farmácia Universitária (na IES ou conveniada) é cenário obrigatório de estágio para todos os estudantes do curso.'},
  {key:'estagio_sus',art:'Art. 8º, § 4º',title:'Estágios em cenários do SUS, nos diversos níveis de complexidade',why:'Os estágios obrigatórios devem contemplar cenários de prática do Sistema Único de Saúde.'},
  {key:'estagio_orientacao',art:'Art. 8º, § 6º',title:'Orientação por docente farmacêutico e até 10 estudantes por preceptor',why:'O estágio é orientado por docente farmacêutico, com supervisão local por preceptor, na proporção máxima de 10 estudantes por preceptor.'},
  {key:'pratica_sus',art:'Art. 12, § 2º',title:'Práticas integradas ao SUS com até 10 estudantes por docente',why:'As atividades práticas no SUS respeitam a relação máxima de 10 estudantes por docente, com ênfase na atenção básica.'},
  {key:'metodologias_ativas',art:'Art. 11, parágrafo único, I e II',title:'Metodologias ativas centradas no estudante',why:'O PPC prevê metodologias ativas, com critérios coerentes de acompanhamento e avaliação, e participação ativa do estudante.'},
  {key:'integracao_ensino_servico',art:'Art. 11, parágrafo único, V; Art. 16',title:'Integração ensino-serviço-comunidade desde o início do curso',why:'Os cenários de aprendizagem são diversificados e a integração com o serviço começa nos primeiros períodos.'},
  {key:'ativ_comp_regulamento',art:'Art. 10, §§ 1º e 2º',title:'Atividades complementares regulamentadas e validadas por comissão docente',why:'As atividades complementares precisam de regulamento e são validadas por Comissão de Docentes designada pela coordenação.'},
  {key:'tcc_regulamento',art:'Art. 9º, parágrafo único',title:'TCC regulamentado (quando o curso o adota)',why:'O TCC é recomendável; se adotado, precisa de regulamento com carga horária, apresentação, orientação e coordenação.'},
  {key:'avaliacao_competencias',art:'Art. 17, §§ 1º e 2º',title:'Avaliação baseada em competências e alinhada ao Sinaes',why:'A avaliação dos estudantes se baseia em competências, habilidades, atitudes e conhecimentos, e a do curso dialoga com o Sinaes.'},
  {key:'coordenacao_farmaceutico',art:'Art. 13; Art. 15, § 1º',title:'Coordenação exercida por docente farmacêutico do quadro permanente',why:'A coordenação do curso é exercida exclusivamente por docente do quadro permanente graduado em Farmácia.'},
  {key:'docentes_farmaceuticos',art:'Art. 15, § 1º',title:'Componentes específicos de Ciências Farmacêuticas ministrados por farmacêuticos',why:'O ensino dos componentes específicos das ciências farmacêuticas cabe exclusivamente a docentes formados em Farmácia.'},
  {key:'colegiado',art:'Art. 14',title:'Colegiado de Curso regulamentado e institucionalizado',why:'O curso tem colegiado deliberativo, com representatividade dos segmentos, periodicidade de reuniões e registro das decisões.'},
  {key:'tics',art:'Art. 19',title:'Uso de Tecnologias de Informação e Comunicação no ensino',why:'O curso utiliza TICs no processo de ensino-aprendizagem, garantindo acessibilidade e domínio dessas tecnologias.'},
  {key:'nomenclatura',art:'Art. 21, § 3º',title:'Denominação "Farmácia", sem adjetivações',why:'É vedada a oferta com a nomenclatura "Farmácia-Bioquímica" ou qualquer adjetivação que sugira habilitações específicas.'}
];
const MANUAL_KEYS=new Set(MANUAL_CHECKS.map(m=>m.key));
const ST_ICON={ok:'✓',warn:'!',err:'✕',info:'i'};
const ST_LABEL={ok:'Conforme',warn:'Atenção',err:'Não conforme',info:'Recomendação'};
/* Distribuição do estágio por cenário de prática (Art. 8º, § 3º, I a III) */
function scenarioStats(){
  const est=allCourses().filter(c=>c.type==='Estágio');
  const tot=est.reduce((s,c)=>s+n(c.totalHours),0);
  const by={AF:0,AC:0,IR:0,'':0};
  est.forEach(c=>{by[SCENARIOS[c.scenario]?c.scenario:'']+=n(c.totalHours);});
  return{tot,by,unclassified:by[''],classified:tot-by['']};
}
function autoChecks(){
  const t=targets(),a=actuals(),base=axisBase(),cf=cfStats(),out=[];
  const push=(key,art,title,status,detail,why)=>out.push({key,art,title,status,detail,why});
  /* Art. 7º, § 1º: carga horária referencial */
  push('ch_total','Art. 7º, § 1º','Carga horária total de referência (4.000 h)',
    t.tot>=4000?'ok':'warn',
    `CH total declarada: ${fmt(t.tot)} h${t.tot<4000?' (abaixo da referência de 4.000 h)':''}. Soma dos componentes: ${fmt(a.total)} h.`,
    'A DCN fixa 4.000 horas como carga horária referencial do bacharelado em Farmácia.');
  /* Art. 7º, § 2º: eixos 50/40/10 */
  if(base>0){
    const diffs=AXES.map(ax=>({ax,pct:axisTotal(ax)/base*100,tgt:DCN_TGTS[ax]}));
    const worst=Math.max(...diffs.map(d=>Math.abs(d.pct-d.tgt)));
    push('eixos','Art. 7º, § 2º','Distribuição da CH entre os eixos (50% / 40% / 10%)',
      worst<=1?'ok':worst<=5?'warn':'err',
      diffs.map(d=>`${AX_SHORT[d.ax]} ${d.pct.toFixed(1)}% (meta ${d.tgt}%)`).join(' · ')+`. Base: ${fmt(base)} h de disciplinas com eixo, sem estágio, ACEx e atividades complementares.`,
      'Excetuados o estágio e as atividades complementares, a CH se distribui em 50% Cuidado, 40% Tecnologia e Inovação e 10% Gestão em Saúde.');
  }else push('eixos','Art. 7º, § 2º','Distribuição da CH entre os eixos (50% / 40% / 10%)','warn','Nenhuma disciplina com eixo definido nos períodos.','Excetuados o estágio e as atividades complementares, a CH se distribui em 50% Cuidado, 40% Tecnologia e Inovação e 10% Gestão em Saúde.');
  /* Art. 7º, § 3º: Ciências Farmacêuticas */
  push('cf50','Art. 7º, § 3º','Ciências Farmacêuticas em pelo menos 50% da CH (sem estágio)',
    cf.den===0?'warn':cf.pct>=50?'ok':'err',
    cf.den===0?'Nenhuma disciplina em período.':`${cf.pct.toFixed(1)}% (${fmt(cf.num)} h de ${fmt(cf.den)} h em disciplinas com código CF).`,
    'Os conteúdos de Ciências Farmacêuticas (Art. 6º, V) devem somar no mínimo metade da CH do curso, excluído o estágio.');
  /* Art. 8º, § 3º: estágio mínimo 20% */
  const minEst=t.tot*0.2;
  push('estagio20','Art. 8º, § 3º','Estágio com pelo menos 20% da CH total',
    a.internship>=minEst-0.5&&a.internship>0?'ok':'err',
    `Estágio cadastrado: ${fmt(a.internship)} h. Mínimo: ${fmt(minEst)} h (20% de ${fmt(t.tot)} h).`,
    'Os estágios curriculares correspondem a no mínimo 20% da carga horária total do curso.');
  /* Art. 8º, § 2º: início até o 3º semestre */
  const estP=S.periods.slice().sort((x,y)=>x.number-y.number).find(p=>p.courses.some(c=>c.type==='Estágio'));
  push('estagio_inicio','Art. 8º, § 2º','Estágio iniciado até o 3º semestre e distribuído ao longo do curso',
    !estP?'err':estP.number<=3?'ok':'err',
    estP?`Primeiro estágio no ${estP.number}º período. Períodos com estágio: ${S.periods.filter(p=>p.courses.some(c=>c.type==='Estágio')).map(p=>p.number+'º').join(', ')}.`:'Nenhum componente do tipo Estágio está alocado em período.',
    'Os estágios são desenvolvidos em complexidade crescente, distribuídos ao longo do curso, e iniciados no máximo no terceiro semestre.');
  /* Art. 8º, § 3º, I a III: cenários */
  const sc=scenarioStats();
  if(sc.tot>0){
    const parts=Object.entries(SCENARIOS).map(([k,v])=>({k,v,pct:sc.tot?sc.by[k]/sc.tot*100:0}));
    const worst=Math.max(...parts.map(p=>Math.abs(p.pct-p.v.pct)));
    push('estagio_cenarios','Art. 8º, § 3º, I a III','Estágio distribuído nos cenários 60% / 30% / 10%',
      sc.unclassified>0?'warn':worst<=2?'ok':'warn',
      (sc.unclassified>0?`${fmt(sc.unclassified)} h de estágio sem cenário definido (edite cada estágio e informe o cenário). `:'')+parts.map(p=>`${p.v.short} ${p.pct.toFixed(1)}% (meta ${p.v.pct}%)`).join(' · '),
      'O estágio se distribui em 60% fármacos, cosméticos, medicamentos e assistência farmacêutica; 30% análises clínicas, genéticas, toxicológicas e alimentos; 10% especificidades institucionais e regionais.');
  }else push('estagio_cenarios','Art. 8º, § 3º, I a III','Estágio distribuído nos cenários 60% / 30% / 10%','err','Nenhum estágio cadastrado.','O estágio se distribui em 60% fármacos, cosméticos, medicamentos e assistência farmacêutica; 30% análises clínicas, genéticas, toxicológicas e alimentos; 10% especificidades institucionais e regionais.');
  /* Art. 10: atividades complementares até 3% */
  const maxAc=t.tot*0.03;
  push('ativ_comp','Art. 10, caput e § 2º','Atividades complementares previstas, até 3% da CH total',
    a.activities<=0?'err':a.activities<=maxAc+0.5?'ok':'err',
    `Cadastradas: ${fmt(a.activities)} h. Teto: ${fmt(maxAc)} h (3% de ${fmt(t.tot)} h).`,
    'O PPC deve prever atividades complementares como requisito para a formação, limitadas a 3% da carga horária total.');
  /* Art. 9º: TCC recomendável */
  const tcc=allCourses().some(c=>/\bTCC\b|trabalho de conclus/i.test(c.name));
  push('tcc','Art. 9º','Trabalho de Conclusão de Curso (recomendável)',tcc?'ok':'info',
    tcc?'Há componente de TCC cadastrado.':'Nenhum componente com "TCC" ou "Trabalho de Conclusão" no nome.',
    'A DCN recomenda o TCC, sob orientação docente, conforme regulamentação da IES.');
  /* Art. 5º: competências */
  const cov=compCoverage();let leaves=0,any=0,full=0;
  AXES.forEach(ax=>leafCompCodes(ax).forEach(code=>{leaves++;const e=cov[code]||[];if(e.length)any++;if(e.some(x=>x.lvl===3))full++;}));
  push('competencias','Art. 5º, §§ 2º, 4º e 6º','Todas as competências dos três eixos desenvolvidas no currículo',
    any===leaves?(full===leaves?'ok':'warn'):'err',
    `${any} de ${leaves} competências contempladas; ${full} atingem o nível N3 (Dominar).`,
    'O perfil do egresso exige desenvolver todas as competências descritas para Cuidado, Tecnologia e Inovação e Gestão em Saúde.');
  /* Art. 6º: áreas de conhecimento */
  const mcov=meioCoverage(),ml=leafMeioCodes(),mok=ml.filter(c=>mcov[c]?.length).length;
  push('areas','Art. 6º, parágrafo único','Todas as áreas de conhecimento contempladas',
    mok===ml.length?'ok':'warn',`${mok} de ${ml.length} áreas e unidades temáticas contempladas.`,
    'A formação integra ciências humanas e sociais, exatas, biológicas, da saúde e farmacêuticas, além de pesquisa, gestão e empreendedorismo.');
  /* Norma complementar: extensão */
  const minAcex=t.tot*0.10;
  push('extensao','Res. CNE/CES nº 7/2018, Art. 4º','Atividades de extensão com pelo menos 10% da CH (norma complementar)',
    a.acex>=minAcex-0.5&&a.acex>0?'ok':'warn',
    `ACEx cadastradas: ${fmt(a.acex)} h. Mínimo: ${fmt(minAcex)} h. Se a extensão estiver distribuída dentro de disciplinas, registre-a como componente ACEx para que seja contada.`,
    'A curricularização da extensão, regulada por outra resolução, exige no mínimo 10% da carga horária curricular.');
  /* Coerência interna (não é exigência da DCN, mas evita erros no PPC) */
  const viol=[];
  S.periods.forEach(p=>p.courses.forEach(c=>(c.prerequisites||[]).forEach(pr=>{
    const pp=findPeriodOf(pr);if(pp&&pp.number>=p.number)viol.push(c.name);
  })));
  push('prerequisitos','Coerência interna','Pré-requisitos em períodos anteriores',viol.length?'warn':'ok',
    viol.length?`${viol.length} disciplina(s) com pré-requisito no mesmo período ou depois: ${[...new Set(viol)].slice(0,5).join('; ')}${viol.length>5?'…':''}.`:'Nenhum conflito de ordem entre pré-requisitos.',
    'Um pré-requisito precisa ser cursado antes da disciplina que depende dele.');
  const diff=t.alloc-t.tot;
  push('metas','Coerência interna','Metas de carga horária fecham com a CH total',Math.abs(diff)<1?'ok':'warn',
    Math.abs(diff)<1?'Obrigatórias, eletivas, estágio, ACEx e atividades complementares somam exatamente a CH total.':`As metas somam ${fmt(t.alloc)} h, ${signed(diff)} h em relação à CH total de ${fmt(t.tot)} h.`,
    'As metas de cada componente devem somar a carga horária total declarada no PPC.');
  return out;
}
function checkSummary(){
  const au=autoChecks(),ck=S.course.checklist||{};
  const cnt={ok:0,warn:0,err:0,info:0};au.forEach(c=>cnt[c.status]++);
  const man=MANUAL_CHECKS.filter(m=>ck[m.key]).length;
  return{auto:au,cnt,manDone:man,manTot:MANUAL_CHECKS.length};
}

/* ═══════════ PERSISTÊNCIA ═══════════════════════════════════
   Três camadas, da mais automática para a mais portátil:
   1. Rascunho no navegador (localStorage): salvo a cada alteração,
      sem nenhuma ação do usuário;
   2. Arquivo do PPC (.csv) no computador: separado por ponto e vírgula,
      em UTF-8 com BOM, abre em colunas no Excel em português e volta a
      ser aberto pela ferramenta (inclusive depois de salvo pelo Excel).
      Em Chrome e Edge fica sincronizado a cada alteração; nos demais
      navegadores, é baixado sob demanda. Retrocompatível com o Gestor PPC;
   3. Planilha resumida de disciplinas, só para leitura e reuniões.
   O formato .json continua aceito na abertura, para quem já o usa. */
let _lastSaved=null,fileKind='csv';

function _updateSavedBadge(){
  const el=document.getElementById('hdrSub');if(!el||!S)return;
  const t=_lastSaved?_lastSaved.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'-';
  const fk=fileHandle?` · arquivo "${fileHandle.name}" sincronizado`:' · salvo neste navegador';
  el.textContent=`${S.periods.length} períodos · ${t}${fk}`;
}
function saveState(){
  if(!S)return;
  try{
    localStorage.setItem(STORAGE,JSON.stringify(S));
    _lastSaved=new Date();
    _updateSavedBadge();
  }catch(e){
    const el=document.getElementById('hdrSub');
    if(el)el.textContent=`${S.periods.length} períodos · ⚠ não foi possível salvar no navegador: baixe o arquivo do PPC`;
    _reportError('Falha no salvamento automático local',e);
  }
}
let _fileSaveTimer=null;
function saveToFile(){
  if(!fileHandle)return;
  clearTimeout(_fileSaveTimer);
  _fileSaveTimer=setTimeout(async()=>{
    if(!fileHandle)return;
    try{
      const w=await fileHandle.createWritable();
      await w.write(serialize(fileKind));
      await w.close();
      _updateSavedBadge();
    }catch(e){
      fileHandle=null;
      toast('⚠ O arquivo deixou de estar acessível. Use Arquivo › Salvar no computador para reconectar.','warn');
      _updateSavedBadge();
    }
  },800);
}
function serialize(kind){return kind==='csv'?'\uFEFF'+toCsv():toProjectJson();}
function toProjectJson(){
  return JSON.stringify({format:FORMAT,formatVersion:FORMAT_VERSION,
    app:{nome:APP.nome,versao:APP.versao,url:APP.url},savedAt:new Date().toISOString(),ppc:S},null,1);
}
function _backupDraft(){
  try{const cur=_storageGet(STORAGE);if(cur)localStorage.setItem(STORAGE+'_backup',cur);}catch(_){}
}
function loadDraft(){
  /* Ordem de recuperação: rascunho atual, cópia da sessão anterior
     (gravada na inicialização) e chaves das versões antigas do sistema. */
  for(const k of[STORAGE,STORAGE+'_backup',...LEGACY]){
    const raw=_storageGet(k);
    if(raw){try{S=normalize(JSON.parse(raw));return true;}catch(e){_reportError(`Rascunho ilegível em "${k}", tentando a próxima origem`,e);}}
  }
  return false;
}
function hasDraft(){return[STORAGE,STORAGE+'_backup',...LEGACY].some(k=>_storageGet(k));}
function saveAndRender(){saveState();saveToFile();render();}
setInterval(()=>{if(S)saveState();},30000);
window.addEventListener('beforeunload',()=>{if(S)saveState();});
/* Duas abas editando o mesmo rascunho sobrescrevem uma à outra: avisa */
window.addEventListener('storage',e=>{
  if(e.key===STORAGE&&S)toast('⚠ Este PPC foi alterado em outra aba. Para não perder alterações, mantenha o DCN Farmácia aberto em uma única aba.','warn');
});

/* ═══════════ ARQUIVOS: nomes, download, abertura ════════════ */
function fileBase(){
  const nm=String(S?.course?.name||'Farmacia').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  return`PPC-${nm||'Farmacia'}`;
}
function stamp(){const d=new Date();return`${_todayIso()}_${String(d.getHours()).padStart(2,'0')}h${String(d.getMinutes()).padStart(2,'0')}`;}
function downloadBlob(text,name,mime){
  const blob=new Blob([text],{type:mime});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function downloadProject(){
  if(window.lcEvento)lcEvento('dcn-exportacao-csv','DCN Farmácia: projeto exportado em CSV');
  downloadBlob('\uFEFF'+toCsv(),`${fileBase()}_${stamp()}.csv`,'text/csv;charset=utf-8');
  toast('Arquivo do PPC (.csv) baixado. Ele abre no Excel e contém todo o trabalho: guarde-o em local seguro.');
}
function downloadCsv(){downloadProject();}
function downloadJson(){if(window.lcEvento)lcEvento('dcn-exportacao-json','DCN Farmácia: projeto exportado em JSON');downloadBlob(toProjectJson(),`${fileBase()}_${stamp()}.json`,'application/json;charset=utf-8');toast('Cópia em .json baixada.');}
/* Planilha legível (uma linha por disciplina), com ponto e vírgula e
   BOM UTF-8, que o Excel em português abre corretamente em colunas. */
function toSheet(){
  const q=v=>{const s=String(v??'');return/[";\n\r]/.test(s)?`"${s.replaceAll('"','""')}"`:s;};
  const hd=['Período','Disciplina','Tipo','Eixo','CH teórica','CH prática','CH total','Pré-requisitos','Atividades-fim (Art. 5º)','Atividades-meio (Art. 6º)','Ciências Farmacêuticas','Cenário do estágio','Ementa','Pendências'];
  const rows=[hd.map(q).join(';')];
  const line=(c,loc)=>rows.push([loc,c.name,c.type,c.axis||'Sem eixo',c.theoryHours,c.practiceHours,c.totalHours,
    (c.prerequisites||[]).map(id=>findCourse(id)?.name).filter(Boolean).join(' | '),
    (c.competencies||[]).map(k=>`${k} (${BLOOM[(c.compLevels||{})[k]||1].tag})`).join(' | '),
    (c.meio||[]).join(' | '),(c.meio||[]).some(k=>k.startsWith('CF'))?'Sim':'Não',
    c.scenario?SCENARIOS[c.scenario].label:'',c.notes||'',(c.pendencias||[]).map(p=>p.text).join(' | ')].map(q).join(';'));
  S.periods.slice().sort((a,b)=>a.number-b.number).forEach(p=>p.courses.slice().sort(sortDiscs).forEach(c=>line(c,`${p.number}º`)));
  S.electiveBank.slice().sort(sortDiscs).forEach(c=>line(c,'Banco'));
  return rows.join('\r\n');
}
function downloadSheet(){
  if(window.lcEvento)lcEvento('dcn-exportacao-planilha','DCN Farmácia: planilha de disciplinas exportada');
  downloadBlob('\uFEFF'+toSheet(),`${fileBase()}_disciplinas_${stamp()}.csv`,'text/csv;charset=utf-8');
  toast('Planilha de disciplinas exportada (abre no Excel).');
}
async function linkFile(){
  if(!window.showSaveFilePicker){downloadProject();return;}
  try{
    const h=await window.showSaveFilePicker({suggestedName:`${fileBase()}.csv`,id:'dcnfarmacia-arquivo',
      types:[{description:'Arquivo do PPC (planilha CSV)',accept:{'text/csv':['.csv']}}]});
    const w=await h.createWritable();await w.write(serialize('csv'));await w.close();
    fileHandle=h;fileKind='csv';_updateSavedBadge();
    toast('Arquivo salvo. A partir de agora, cada alteração é gravada nele automaticamente.');
  }catch(e){if(e.name!=='AbortError'){downloadProject();}}
}
async function openFile(){
  if(!window.showOpenFilePicker){document.getElementById('hiddenFilePick').click();return;}
  clearTimeout(_fileSaveTimer);_fileSaveTimer=null;
  const prevHandle=fileHandle;fileHandle=null;
  try{
    const[handle]=await window.showOpenFilePicker({id:'dcnfarmacia-arquivo',multiple:false,
      types:[{description:'Arquivo do PPC (.csv ou .json)',accept:{'text/csv':['.csv'],'application/json':['.json']}}]});
    const file=await handle.getFile();
    const text=await readFileText(file);
    importText(text,file.name);
    let perm='denied';
    try{perm=await handle.requestPermission({mode:'readwrite'});}catch(_){}
    fileHandle=perm==='granted'?handle:null;
    fileKind=/\.json$/i.test(file.name)?'json':'csv';
    showApp();
    toast(fileHandle?'PPC aberto. Alterações serão gravadas automaticamente neste arquivo.':'PPC aberto. Ele continua salvo neste navegador; use Arquivo › Salvar no computador para gravar um arquivo.');
  }catch(e){
    fileHandle=prevHandle;
    if(e.name!=='AbortError')alert('Não foi possível abrir o arquivo.\n\n'+e.message);
  }
}
/* O Excel no Windows pode salvar o CSV em Windows-1252 em vez de UTF-8:
   lê como UTF-8 estrito e, se falhar, decodifica como Windows-1252. */
async function readFileText(file){
  const buf=await file.arrayBuffer();
  try{return new TextDecoder('utf-8',{fatal:true}).decode(buf);}
  catch(_){return new TextDecoder('windows-1252').decode(buf);}
}
async function handleFile(e){
  const f=e.target.files[0];if(!f)return;
  e.target.value='';
  try{const text=await readFileText(f);fileHandle=null;importText(text,f.name);showApp();toast('PPC aberto. Ele fica salvo neste navegador automaticamente.');}
  catch(err){alert('Não foi possível abrir o arquivo.\n\n'+err.message);}
}
/* Ponto único de entrada de dados externos: identifica o formato,
   valida ANTES de substituir o trabalho atual e guarda cópia do rascunho. */
function importText(text,filename=''){
  if(typeof text!=='string'||!text.trim())throw new Error('O arquivo está vazio.');
  if(text.charCodeAt(0)===0xFEFF)text=text.slice(1);
  let raw;
  if(/^\s*[\[{]/.test(text)){
    let obj;try{obj=JSON.parse(text);}catch(e){throw new Error('O arquivo .json está corrompido ou incompleto.');}
    raw=obj&&obj.format===FORMAT&&obj.ppc?obj.ppc:obj;
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||!(Array.isArray(raw.periods)||Array.isArray(raw.electiveBank)))
      throw new Error('Este .json não é um arquivo de PPC do DCN Farmácia.');
  }else{
    raw=csvToState(text);
  }
  const nP=(raw.periods||[]).length,nB=(raw.electiveBank||[]).length;
  if(!nP&&!nB&&!raw._hasCourseRow)
    throw new Error('Nenhum período ou disciplina foi reconhecido. Confirme se o arquivo foi gerado pelo DCN Farmácia (ou pelo antigo Gestor PPC).');
  delete raw._hasCourseRow;
  const next=normalize(raw);
  _backupDraft();
  S=next;G={disc:null,comp:'',meio:'',trail:''};
  saveState();
  return S;
}

/* ═══════════ CSV completo (retrocompatível) ═════════════════ */
/* Separador ";" e vírgula decimal: o padrão do Excel em português */
const CSV_SEP=';';
function csvE(v){
  if(typeof v==='number')v=String(v).replace('.',',');
  const s=String(v??'');return/[";,\n\r]/.test(s)?`"${s.replaceAll('"','""')}"`:s;
}
function csvRow(obj){const row=new Array(CSV_HEADERS.length).fill('');Object.entries(obj).forEach(([k,v])=>{if(COL[k]!==undefined)row[COL[k]]=v??'';});return row.map(csvE).join(CSV_SEP);}
function toCsv(){
  const c=S.course;
  const compSer=d=>(d.competencies||[]).map(code=>`${code}:${(d.compLevels||{})[code]||1}`).join('|');
  const pendSer=d=>(d.pendencias&&d.pendencias.length)?JSON.stringify(d.pendencias):'';
  const courseCols={schema:SCHEMA,course_name:c.name,total_target_hours:c.totalTargetHours,required_target_hours:c.requiredTargetHours,elective_target_hours:c.electiveTargetHours,internship_target_hours:c.internshipTargetHours,acex_percent:c.acexPercent,activities_percent:c.activitiesPercent};
  const disc=d=>({discipline_id:d.id,name:d.name,type:d.type,axis:d.axis,trail_id:d.trailId||'',theory_hours:d.theoryHours,practice_hours:d.practiceHours,total_hours:d.totalHours,prerequisite_ids:d.prerequisites.join('|'),notes:d.notes,competency_codes:compSer(d),meio_codes:(d.meio||[]).join('|'),conteudo:d.conteudo||'',pendencias:pendSer(d),internship_scenario:d.scenario||''});
  const rows=[CSV_HEADERS.join(CSV_SEP)];
  rows.push(csvRow({...courseCols,record_type:'course',version_date:c.versionDate||'',version_status:c.versionStatus||'',checklist_json:JSON.stringify(c.checklist||{}),institution:c.institution||''}));
  (S.trails||[]).forEach(t=>rows.push(csvRow({schema:SCHEMA,record_type:'trail',course_name:c.name,trail_id:t.id,notes:t.desc||'',trail_name:t.name,trail_items:(t.items||[]).map(it=>`${it.courseId}:${it.period}`).join('|')})));
  S.periods.slice().sort((a,b)=>a.number-b.number).forEach(p=>{
    const pc={...courseCols,period_id:p.id,period_number:p.number,period_required_target_hours:p.requiredTargetHours,period_target_applies:p.requiredTargetApplies?'1':'0'};
    rows.push(csvRow({...pc,scope:'period'}));
    p.courses.slice().sort(sortDiscs).forEach(d=>rows.push(csvRow({...pc,...disc(d),scope:'discipline'})));
  });
  S.electiveBank.slice().sort(sortDiscs).forEach(d=>rows.push(csvRow({...courseCols,...disc(d),scope:'elective_bank'})));
  return rows.join('\r\n');
}
/* Aceita vírgula (padrão) ou ponto e vírgula (CSV salvo de novo pelo
   Excel em português); o separador é detectado na linha de cabeçalho. */
function parseCsv(text){
  const firstLine=text.slice(0,(text.indexOf('\n')+1||text.length+1)-1);
  const d=(firstLine.split(';').length>firstLine.split(',').length)?';':',';
  const rows=[];let row=[],f='',q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i],nx=text[i+1];
    if(q){if(c==='"'&&nx==='"'){f+='"';i++;}else if(c==='"')q=false;else f+=c;}
    else if(c==='"')q=true;
    else if(c===d){row.push(f);f='';}
    else if(c==='\n'){row.push(f.replace(/\r$/,''));rows.push(row);row=[];f='';}
    else f+=c;
  }
  if(q)throw new Error('CSV inválido: há uma aspa aberta sem fechamento.');
  if(f||row.length){row.push(f.replace(/\r$/,''));rows.push(row);}
  return rows;
}
function csvToState(text){
  const rows=parseCsv(text).filter(r=>r.some(c=>String(c).trim()));
  if(!rows.length)throw new Error('O arquivo está vazio ou não pôde ser lido como CSV.');
  const hdr=rows[0].map(c=>String(c).trim());
  return hdr.includes('record_type')?importV4(rows):importLegacy(rows);
}
function importV4(rows){
  const hdr=rows[0].map(c=>String(c).trim()),idx=Object.fromEntries(hdr.map((v,i)=>[v,i]));
  const next={schema:SCHEMA,course:{},periods:[],electiveBank:[],trails:[]};
  const cell=(row,key)=>idx[key]===undefined?'':String(row[idx[key]]??'');
  const pmap=new Map();
  rows.slice(1).forEach(row=>{
    const type=cell(row,'record_type').trim();
    if(type==='course'){
      let checklist={};try{const cj=cell(row,'checklist_json');if(cj)checklist=JSON.parse(cj);}catch(_){}
      next.course={name:cell(row,'course_name'),institution:cell(row,'institution'),totalTargetHours:cell(row,'total_target_hours'),requiredTargetHours:cell(row,'required_target_hours'),electiveTargetHours:cell(row,'elective_target_hours'),internshipTargetHours:cell(row,'internship_target_hours'),acexPercent:cell(row,'acex_percent'),activitiesPercent:cell(row,'activities_percent'),
        versionDate:cell(row,'version_date'),versionStatus:cell(row,'version_status'),checklist};
      next._hasCourseRow=true;
      return;
    }
    if(type==='trail'){
      const items=cell(row,'trail_items').split('|').filter(Boolean).map(s=>{
        const i=s.lastIndexOf(':');
        return{courseId:i>0?s.slice(0,i):s,period:i>0?n(s.slice(i+1))||1:1};
      });
      next.trails.push({id:cell(row,'trail_id')||uid(),name:cell(row,'trail_name')||'Trilha',desc:cell(row,'notes'),items});
      return;
    }
    if(type)return; /* registros de versões antigas (professores, atribuições, regras) são ignorados */
    const pid=cell(row,'period_id');
    if(pid&&!pmap.has(pid)){
      const p={id:pid,number:n(cell(row,'period_number')),requiredTargetHours:n(cell(row,'period_required_target_hours')),requiredTargetApplies:cell(row,'period_target_applies')!=='0',editorOpen:false,courses:[]};
      pmap.set(pid,p);next.periods.push(p);
    }
    const scope=cell(row,'scope').trim();
    if(scope!=='discipline'&&scope!=='elective_bank')return;
    const d={id:cell(row,'discipline_id')||uid(),name:cell(row,'name'),type:cell(row,'type'),axis:cell(row,'axis'),trailId:'',theoryHours:cell(row,'theory_hours'),practiceHours:cell(row,'practice_hours'),totalHours:cell(row,'total_hours'),
      prerequisites:cell(row,'prerequisite_ids').split('|').filter(Boolean),competencies:cell(row,'competency_codes').split('|').filter(Boolean),meio:cell(row,'meio_codes').split('|').filter(Boolean),
      notes:cell(row,'notes'),conteudo:cell(row,'conteudo'),pendencias:cell(row,'pendencias'),scenario:cell(row,'internship_scenario'),editorOpen:false};
    if(scope==='elective_bank')next.electiveBank.push(d);
    else pmap.get(pid)?.courses.push(d);
  });
  return next;
}
/* Planilha antiga (sem record_type): blocos "1º PERÍODO" seguidos de
   linhas "nome, CH teórica, CH prática, CH total". */
function importLegacy(rows){
  const next={schema:SCHEMA,course:{},periods:[],electiveBank:[],trails:[]};
  let cur=null;
  rows.forEach(row=>{
    const nm=clean(row[0]);if(!nm)return;
    const m=nm.match(/^(\d+)[ºo°]?\s*PER/i);
    if(m){cur={id:uid(),number:n(m[1]),requiredTargetHours:0,requiredTargetApplies:true,editorOpen:false,courses:[]};next.periods.push(cur);return;}
    if(!cur||/^Total/i.test(nm))return;
    const tot=n(row[3]);if(!tot)return;
    const type=inferType(nm);
    const d=makeCourse(nm,n(row[1]),n(row[2]),tot,type,'');
    if(type==='Eletiva'||/Optativas?\/?\s*Eletivas?/i.test(nm))next.electiveBank.push(d);
    else cur.courses.push(d);
  });
  return next;
}

/* ═══════════ RENDERIZAÇÃO ═══════════════════════════════════ */
const VIEWS={ppc:'ppcView',dash:'dashView',graph:'graphView',trails:'trailsView',pend:'pendView',report:'reportView',guide:'guideView'};
function render(){
  if(!S)return;
  document.getElementById('hdrTitle').textContent=`Curso de ${S.course.name}${S.course.institution?' · '+S.course.institution:''}`;
  _updateSavedBadge();
  renderCoursePanel();
  renderPeriods();
  renderElectiveBank();
  applyDiscFilter();
  renderVersionBanner();
  if(activeTab==='dash')renderDashboard();
  if(activeTab==='graph')renderGraph();
  if(activeTab==='trails')renderTrails();
  if(activeTab==='pend')renderPend();
  if(activeTab==='report')renderReport();
  if(activeTab==='guide')renderGuide();
  Object.entries(VIEWS).forEach(([k,id])=>{const el=document.getElementById(id);if(el)el.hidden=activeTab!==k;});
  const _pc=document.getElementById('pendCount');
  if(_pc){const np=allCourses().reduce((s,c)=>s+(c.pendencias||[]).length,0);_pc.textContent=np?` (${np})`:'';}
  const _cc=document.getElementById('confCount');
  if(_cc){const cs=checkSummary();_cc.textContent=cs.cnt.err?` (${cs.cnt.err})`:'';_cc.title=cs.cnt.err?`${cs.cnt.err} item(ns) não conforme(s)`:'';}
  document.querySelectorAll('.tab').forEach(t=>{const on=t.dataset.tab===activeTab;t.classList.toggle('active',on);t.setAttribute('aria-selected',String(on));});
  if(activeTab==='ppc') requestAnimationFrame(initStickyObserver);
}
/* ═══════════ FAIXA DE VERSÃO ════════════════════════════════ */
function fmtDate(iso){
  const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m?`${m[3]}/${m[2]}/${m[1]}`:String(iso||'');
}
function _todayIso(){
  const d=new Date();
  return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function renderVersionBanner(){
  const el=document.getElementById('versionBanner');if(!el||!S)return;
  const d=S.course.versionDate,st=S.course.versionStatus||'em elaboração';
  const today=_todayIso();
  let extra='';
  if(d&&d<today){
    extra=` <span class="vhint">· versão de outro dia: para guardar o registro dela antes de continuar, <button class="btn btn-xs" onclick="duplicateVersion()">🗓 registrar nova versão de hoje</button></span>`;
  }
  el.innerHTML=(d
    ?`Versão de <strong>${fmtDate(d)}</strong> · <strong>${esc(st)}</strong>`
    :`<span class="vwarn">⚠ Versão sem data: informe a data em "Configurações do curso" para identificar impressões e arquivos.</span>`)+extra;
  const fv=document.getElementById('footVersion');
  if(fv)fv.textContent=d?` · PPC versão de ${fmtDate(d)}, ${st}.`:'';
}
/* ═══════════ VERSIONAMENTO POR DATA ═════════════════════════
   O seletor de arquivos só abre durante um clique do usuário e
   window.confirm() consome esse gesto; por isso a confirmação usa
   um modal próprio, e o seletor é aberto no botão do modal. */
function duplicateVersion(){
  if(!S)return;
  const iso=_todayIso();
  const atual=S.course.versionDate?`versão de <strong>${fmtDate(S.course.versionDate)}</strong>`:'versão <strong>sem data</strong>';
  document.getElementById('dupBody').innerHTML=`<p>Registrar uma nova versão do PPC com a data de hoje (<strong>${fmtDate(iso)}</strong>)?</p>
<ul style="margin:0 0 10px 20px">
  <li>A ${atual} fica preservada como registro, sem novas alterações${fileHandle?' (o arquivo atual deixa de ser alterado)':' (será baixado um arquivo com ela)'};</li>
  <li>A edição continua na nova versão, datada de hoje e marcada como "em elaboração".</li>
</ul>
<p style="font-size:12.5px;color:var(--muted)">Esse histórico de versões costuma ser útil para as atas do NDE e do Colegiado.</p>`;
  document.getElementById('dupModal').classList.add('on');
}
function closeDup(){document.getElementById('dupModal').classList.remove('on');}
async function dupVersionGo(){
  closeDup();
  if(!S)return;
  const iso=_todayIso();
  const prevDate=S.course.versionDate,prevStatus=S.course.versionStatus,prevHandle=fileHandle;
  clearTimeout(_fileSaveTimer);_fileSaveTimer=null;
  if(prevHandle){
    fileHandle=null;
    S.course.versionDate=iso;S.course.versionStatus='em elaboração';
    try{
      const ext=fileKind==='csv'?'csv':'json';
      const o={suggestedName:`${fileBase()}_${iso}.${ext}`,startIn:prevHandle,
        types:[ext==='csv'?{description:'CSV',accept:{'text/csv':['.csv']}}:{description:'Arquivo do PPC (DCN Farmácia)',accept:{'application/json':['.json']}}]};
      fileHandle=await window.showSaveFilePicker(o);
      const w=await fileHandle.createWritable();await w.write(serialize(fileKind));await w.close();
      saveState();render();
      toast('Nova versão criada. O arquivo anterior foi preservado sem alterações.');
    }catch(e){
      S.course.versionDate=prevDate;S.course.versionStatus=prevStatus;fileHandle=prevHandle;
      if(e.name!=='AbortError')alert('Não foi possível criar a nova versão.\n\n'+e.message);
      render();
    }
  }else{
    downloadProject(); /* registro da versão anterior */
    S.course.versionDate=iso;S.course.versionStatus='em elaboração';
    saveState();render();
    toast('Versão anterior baixada como registro. A edição continua na versão de hoje.');
  }
}
/* ═══════════ STICKY PERIOD HEADERS ══════════════════════════ */
let _stickyObs=null;

function setStickyOffset(){
  // Measure actual rendered heights so the period header sticks exactly below the fixed bars
  const hh=document.querySelector('.app-hdr')?.getBoundingClientRect().height||62;
  const th=document.querySelector('.tab-bar')?.getBoundingClientRect().height||46;
  const offset=Math.round(hh+th);
  document.documentElement.style.setProperty('--sticky-top',`${offset}px`);
  return offset;
}

function initStickyObserver(){
  if(_stickyObs){_stickyObs.disconnect();_stickyObs=null;}
  const stickyTop=setStickyOffset();

  _stickyObs=new IntersectionObserver(entries=>{
    entries.forEach(e=>{
      const ph=e.target.nextElementSibling;
      if(!ph||!ph.classList.contains('ph'))return;
      const aboveViewport=!e.isIntersecting&&e.boundingClientRect.top<stickyTop;
      ph.classList.toggle('is-stuck',aboveViewport);
    });
  },{rootMargin:`-${stickyTop}px 0px 0px 0px`,threshold:0});

  document.querySelectorAll('.ph-sentinel').forEach(s=>_stickyObs.observe(s));
}

window.addEventListener('resize',()=>{ setStickyOffset(); if(_stickyObs) initStickyObserver(); });

// Click on "above bar" scrolls to top of that period
document.addEventListener('click',function(e){
  const bar=e.target.closest('[data-scroll-to]');
  if(!bar)return;
  const pid=bar.dataset.scrollTo;
  const card=document.querySelector(`.pcard[data-period-id="${pid}"]`);
  if(!card)return;
  const hh=document.querySelector('.app-hdr')?.offsetHeight||62;
  const th=document.querySelector('.tab-bar')?.offsetHeight||46;
  const y=card.getBoundingClientRect().top+window.scrollY-(hh+th+10);
  window.scrollTo({top:y,behavior:'smooth'});
},{capture:true});

function renderCoursePanel(){
  const t=targets(),a=actuals();
  document.getElementById('coursePanelTitle').textContent=`${S.course.name} · ${S.periods.length} períodos`;
  const diff=t.alloc-t.tot;
  window._kpiInfo=window._kpiInfo||{};
  window._kpiInfo['alloc']=
    `<h4>Soma Alocada</h4>`+
    `<p>É a soma das <strong>metas</strong> dos componentes do PPC:</p>`+
    `<p style="font-family:var(--mono);font-size:11px;background:rgba(255,255,255,.12);padding:8px 10px;border-radius:5px;line-height:1.8">`+
      `Obrigatórias ${fmt(t.req)}h<br>+ Elet./Opt. (CH mín.) ${fmt(t.ele)}h<br>+ Estágio ${fmt(t.inst)}h<br>+ ACEx ${fmt(t.acex)}h<br>+ Ativ. Comp. ${fmt(t.acts)}h<br>= <strong>${fmt(t.alloc)}h</strong>`+
    `</p>`+
    `<p>O texto <strong>"vs CH base"</strong> compara essa soma com a <strong>CH Total Base</strong> (${fmt(t.tot)}h), que você declara como 100% do curso.</p>`+
    `<p>${Math.abs(diff)<1?'Quando o resultado é <strong>0h</strong>, as metas fecham exatamente com o total declarado (✓ Balanceado).':(diff<0?`Faltam <strong>${fmt(Math.abs(diff))}h</strong> para as metas atingirem a CH Total Base: há carga ainda não distribuída entre os componentes.`:`As metas somam <strong>${fmt(diff)}h</strong> além da CH Total Base: os componentes excedem o total declarado; ajuste as metas ou a CH base.`)}</p>`+
    `<p style="font-size:12px;opacity:.7;margin-top:6px">As disciplinas eletivas e optativas entram aqui pela <strong>CH mínima</strong> definida no PPC, não pela soma das disciplinas cadastradas.</p>`;
  window._kpiInfo['ele']=
    `<h4>Eletivas / Optativas · CH para integralização</h4>`+
    `<p>O valor exibido (<strong>${fmt(t.ele)}h</strong>) vem do campo específico <strong>“CH Mín. Elet./Opt. (h)”</strong> em Editar configurações · é a carga horária de eletivas/optativas que o estudante precisa cumprir para se formar.</p>`+
    `<p>Ele <strong>não</strong> é o somatório do banco: o banco pode ofertar muito mais horas (atualmente <strong>${fmt(a.elective)}h</strong> cadastradas) sem alterar a exigência de integralização.</p>`+
    `<p style="font-size:12px;opacity:.7">Todos os cálculos de CH total do curso usam este campo, e não a soma do banco.</p>`;
  document.getElementById('kpiRow').innerHTML=[
    kpi('CH Total Base',`${fmt(t.tot)}h`,`${S.periods.length} períodos`,Math.abs(a.total-t.tot)<1?'on':''),
    kpi('Obrigatórias',`${fmt(a.required)}h`,`Meta: ${fmt(t.req)}h`,a.required>=t.req?'on':'off'),
    kpi('Elet./Opt. p/ integralizar',`${fmt(t.ele)}h`,`Banco/períodos: ${fmt(a.elective)}h cadastradas`,'','ele'),
    kpi('Estágio',`${fmt(a.internship)}h`,`Meta configurada: ${fmt(t.inst)}h`,Math.abs(a.internship-t.inst)<1?'on':''),
    kpi('ACEx',`${fmt(a.acex)}h`,`${fmt(t.acex)}h · ${fmt(n(S.course.acexPercent))}% da base`,''),
    kpi('Soma Alocada',`${fmt(t.alloc)}h`,Math.abs(diff)<1?'✓ Balanceado':`${signed(diff)}h vs CH base`,Math.abs(diff)<1?'on':'off','alloc'),
  ].join('');
  Object.entries(COURSE_FIELDS).forEach(([id,k])=>{const el=document.getElementById(id);if(el&&document.activeElement!==el)el.value=S.course[k]??'';});
}
function kpi(lbl,val,sub,st,infoKey){
  const info=infoKey?` <button class="info-btn" onclick="showKpiInfo(this,'${infoKey}')" title="O que \u00e9 isto?">\u24d8</button>`:'';
  return`<div class="kpi${st?' '+st:''}"><div class="lbl">${esc(lbl)}${info}</div><div class="val val-xs" style="font-family:var(--serif)">${esc(val)}</div><div class="kpi-sub">${esc(sub)}</div></div>`;
}
function showKpiInfo(btn,key){showInfo(btn,(window._kpiInfo||{})[key]||'<p>Sem dados.</p>');}

function renderPeriods(){
  const root=document.getElementById('periodsList');root.innerHTML='';
  S.periods.sort((a,b)=>a.number-b.number).forEach((p,i)=>{
    p.courses.sort(sortDiscs);
    const el=document.createElement('div');el.className='pcard';el.dataset.periodId=p.id;
    const color=pClr(i),chA=periodTotal(p),chC=periodCurricular(p);
    const tgt=p.requiredTargetHours,ap=p.requiredTargetApplies;
    let pill='',pillCls='ppill';
    if(ap&&tgt>0){const d=chC-tgt;if(Math.abs(d)<1){pill='✓ Meta';pillCls+=' ok';}else if(d>0){pill=`▲ +${d}h`;pillCls+=' ov';}else{pill=`▼ ${Math.abs(d)}h`;pillCls+=' un';}}
    el.innerHTML=`<div class="pcard-strip" style="background:${color}"></div>
<div class="ph-sentinel"></div>
<div class="ph">
  <div class="ph-inner">
    <div class="ph-main" data-ptoggle="${p.id}">
      <div class="pnum" style="background:${color}">${p.number}</div>
      <div class="ptitle">${p.number}º Período</div>
      <div class="ppills">
        ${ap&&tgt>0?`<span class="ppill" style="border-color:${color}40;background:${color}10;color:${color}">Meta: ${fmt(tgt)}h</span>`:''}
        <span class="ppill" style="border-color:${color}40;background:${color}10;color:${color}">${fmt(chA)}h total</span>
        ${pill?`<span class="${pillCls}">${pill}</span>`:''}
      </div>
      <span class="pchev${p.editorOpen?' open':''}">▾</span>
    </div>
    <div class="ph-acts">
      <button class="btn btn-ico btn-g" data-adddisc="${p.id}" title="Adicionar disciplina" aria-label="Adicionar disciplina ao ${p.number}º período">＋</button>
      <button class="btn btn-ico btn-g" data-pcfg="${p.id}" title="Configurar" aria-label="Configurar ${p.number}º período">⚙</button>
      <button class="btn btn-ico btn-g" data-pmup="${p.id}" title="Mover acima" aria-label="Mover ${p.number}º período para cima">↑</button>
      <button class="btn btn-ico btn-g" data-pmdown="${p.id}" title="Mover abaixo" aria-label="Mover ${p.number}º período para baixo">↓</button>
      <button class="btn btn-ico btn-g" data-pdelete="${p.id}" title="Excluir" aria-label="Excluir ${p.number}º período" style="color:var(--err)">✕</button>
    </div>
  </div>
  <div class="ph-above-bar" data-scroll-to="${p.id}" title="Clique para voltar ao início deste período">
    ↑ Conteúdo acima neste período · clique para voltar ao topo
  </div>
</div>`;
    // pcard-body wraps config + table + footer + add-button
    const pcBody=document.createElement('div');pcBody.className='pcard-body';
    pcBody.innerHTML=`<div class="pcfg" id="pcfg_${p.id}" ${p.editorOpen?'':'hidden'}>
  <div class="pcfg-row">
    <div class="fld">
      <label class="flbl" for="ptgt_${p.id}">Meta CH Curricular do Período (Obrig.+Elet.+Opt.) em horas</label>
      <input class="fi" type="number" value="${p.requiredTargetHours}" id="ptgt_${p.id}" min="0" step="any" ${!p.requiredTargetApplies?'disabled':''} onchange="onPtgt('${p.id}',this.value)">
    </div>
    <label class="pcfg-cb"><input type="checkbox" id="ptna_${p.id}" ${!p.requiredTargetApplies?'checked':''} onchange="onPtNA('${p.id}',this.checked)"> Sem meta</label>
  </div>
</div>`;
    el.appendChild(pcBody);
    // Discipline table
    const dw=document.createElement('div');dw.className='dt-wrap';dw.dataset.periodDrop=p.id;
    if(p.courses.length){
      const tbl=document.createElement('table');tbl.className='dtbl';
      tbl.innerHTML=`<thead><tr><th style="width:5px;padding:0"></th><th>Disciplina / Pré-requisitos</th><th class="r" style="min-width:52px">Teo.</th><th class="r" style="min-width:52px">Prát.</th><th class="r" style="min-width:64px">Total</th><th style="min-width:96px">Eixo</th><th style="min-width:82px">Tipo</th><th class="r" style="min-width:76px">Ações</th></tr></thead>`;
      const tb=document.createElement('tbody');
      p.courses.forEach(d=>{
        const ak=AXIS_KEY[d.axis]??'';
        const tr=document.createElement('tr');tr.dataset.ax=ak;tr.dataset.courseId=d.id;tr.setAttribute('draggable','true');
        tr.innerHTML=`<td class="typ" style="background:${TCOL[d.type]??'#aaa'}"></td>
<td><div class="dname" role="button" tabindex="0" aria-label="Abrir ${esc(d.name)}">${esc(d.name)}</div>${buildPqChips(d,i)}${compChips(d)}</td>
<td class="dch">${d.theoryHours>0?d.theoryHours+'h':' - '}</td>
<td class="dch">${d.practiceHours>0?d.practiceHours+'h':' - '}</td>
<td class="dcht">${d.totalHours}h</td>
<td>${d.type==='Estágio'?scenarioBadge(d):axisBadge(d.axis)}</td><td>${typeBadge(d.type)}</td>
<td class="dacol"><button class="btn btn-ico btn-g" data-editdisc="${d.id}" data-epid="${p.id}" title="Editar disciplina" aria-label="Editar ${esc(d.name)}">✎</button><button class="btn btn-ico btn-g" data-deldisc="${d.id}" style="color:var(--err)" title="Excluir disciplina" aria-label="Excluir ${esc(d.name)}">✕</button></td>`;
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);dw.appendChild(tbl);
    }else{
      dw.innerHTML='<div class="empty-p">Nenhuma disciplina. Clique em ＋ para adicionar.</div>';
    }
    pcBody.appendChild(dw);
    // Footer
    const ft=document.createElement('div');ft.className='pftr';
    const tyStats=Object.entries(p.courses.reduce((m,c)=>{m[c.type]=(m[c.type]||0)+n(c.totalHours);return m;},{}))
      .map(([t,h])=>`<span class="pts"><span class="ptdot" style="background:${TCOL[t]??'#aaa'}"></span><span class="ptch">${h}h</span> <span style="font-size:12px;color:var(--faint)">${{'Obrigatória':'Obr.','Eletiva':'Elet.','Optativa':'Opt.','Estágio':'Est.','Atividades complementares':'A.C.','ACEx':'ACEx'}[t]||t}</span></span>`).join('');
    ft.innerHTML=`<span class="pftr-tot">Total: <strong>${fmt(chA)}h</strong>${ap&&tgt>0?` · Curricular: <strong>${fmt(chC)}h</strong>`:''}</span><div class="ptype-sum">${tyStats}</div>`;
    pcBody.appendChild(ft);
    const ab=document.createElement('button');ab.className='add-row';ab.dataset.adddisc=p.id;ab.innerHTML='＋ Adicionar disciplina neste período';
    pcBody.appendChild(ab);
    root.appendChild(el);
  });
}
function buildPqChips(d,pIdx){
  if(!d.prerequisites?.length)return'';
  const chips=d.prerequisites.map(prid=>{
    const prP=S.periods.find(p=>p.courses.some(c=>c.id===prid));
    const prD=findCourse(prid);
    if(!prD)return`<span class="pqc n">[Removida]</span>`;
    const ok=prP&&S.periods.indexOf(prP)<pIdx;
    const nm=prD.name.length>30?prD.name.slice(0,28)+'…':prD.name;
    return`<span class="pqc ${ok?'ok':'err'}">🔒 ${esc(nm)}</span>`;
  }).join('');
  return`<div class="dpq">${chips}</div>`;
}
function compChips(d){
  const fim=d.competencies||[],meio=d.meio||[];
  if(!fim.length&&!meio.length)return'';
  const max=7,codes=[...fim].sort();
  const lvOf=c=>(d.compLevels||{})[c]||1;
  const shown=codes.slice(0,max).map(c=>
    `<span class="b b-comp l${lvOf(c)}" title="${esc(c+' ('+BLOOM[lvOf(c)].tag+' '+BLOOM[lvOf(c)].nome+') · '+(COMP_INDEX[c]?.text||''))}">${c}<small>·${BLOOM[lvOf(c)].tag}</small></span>`).join('');
  const extra=codes.length>max?`<span class="b b-comp" title="${esc(codes.slice(max).map(c=>c+' ('+BLOOM[lvOf(c)].tag+') · '+(COMP_INDEX[c]?.text||'')).join('\n'))}">+${codes.length-max}</span>`:'';
  const meioChip=meio.length?`<span class="b b-meio" title="${esc(meio.map(c=>c+' · '+(MEIO_INDEX[c]?.text||'')).join('\n'))}">📚 ${meio.length} meio</span>`:'';
  return`<div class="comp-chips">${shown}${extra}${meioChip}</div>`;
}
function axisBadge(ax){
  const nm={'Cuidado em Saúde':'Cuidado','Tecnologia e Inovação em Saúde':'Tecnologia','Gestão em Saúde':'Gestão','':'Sem eixo'}[ax]??'Sem eixo';
  const cls={'Cuidado em Saúde':'b-cs','Tecnologia e Inovação em Saúde':'b-ti','Gestão em Saúde':'b-gs','':'b-na'}[ax]||'b-na';
  return`<span class="b ${cls}">${esc(nm)}</span>`;
}
/* Estágio não recebe eixo (Art. 7º, § 2º): mostra o cenário de prática (Art. 8º, § 3º) */
function scenarioBadge(d){
  const sc=SCENARIOS[d.scenario];
  return sc?`<span class="b b-est" title="${esc(sc.label)} · ${sc.ref}">🏥 ${esc(sc.short)} · ${sc.pct}%</span>`:`<span class="b be" title="Informe o cenário de prática do estágio (Art. 8º, § 3º)">🏥 cenário?</span>`;
}
function typeBadge(type){
  const cls=TBADGE[type]||'b-opt';
  const s={'Obrigatória':'Obrig.','Atividades complementares':'A.Comp.','Estágio':'Estágio','Eletiva':'Eletiva','Optativa':'Optativa','ACEx':'ACEx'}[type]||type;
  return`<span class="b ${cls}">${s}</span>`;
}
function renderElectiveBank(){
  const root=document.getElementById('electiveList');
  // Unified view: bank eletivas + all eletivas/optativas from periods
  const bankItems=S.electiveBank.map(d=>({...d,loc:'_bank',locLabel:'Banco'}));
  const periodItems=[];
  S.periods.forEach(p=>{
    p.courses.filter(c=>c.type==='Eletiva'||c.type==='Optativa').forEach(d=>{
      periodItems.push({...d,loc:p.id,locLabel:`${p.number}º Período`});
    });
  });
  const allItems=[...bankItems,...periodItems].sort(sortDiscs);
  if(!allItems.length){root.innerHTML='<div class="empty-p">Nenhuma eletiva ou optativa cadastrada ainda.</div>';return;}
  const tbl=document.createElement('table');tbl.className='dtbl';
  tbl.innerHTML=`<thead><tr><th style="width:5px;padding:0"></th><th>Disciplina</th><th class="r">Total</th><th>Eixo</th><th>Tipo</th><th>Localização</th><th class="r">Ações</th></tr></thead>`;
  const tb=document.createElement('tbody');
  allItems.forEach(d=>{
    const ak=AXIS_KEY[d.axis]??'';
    const tr=document.createElement('tr');tr.dataset.ax=ak;tr.dataset.courseId=d.id;
    const locBadge=d.loc==='_bank'
      ?`<span class="b b-na" style="font-size:11px">📦 Banco</span>`
      :`<span class="b b-obr" style="font-size:11px">📌 ${esc(d.locLabel)}</span>`;
    tr.innerHTML=`<td class="typ" style="background:${TCOL[d.type]??'#aaa'}"></td>
<td><div class="dname" role="button" tabindex="0" aria-label="Abrir ${esc(d.name)}">${esc(d.name)}</div>${compChips(d)}</td>
<td class="dcht">${d.totalHours}h</td>
<td>${d.type==='Estágio'?scenarioBadge(d):axisBadge(d.axis)}</td><td>${typeBadge(d.type)}</td>
<td>${locBadge}</td>
<td class="dacol">
  <button class="btn btn-xs btn-g" data-editdisc="${d.id}" data-epid="${d.loc}" title="Editar / Atribuir a período" style="gap:4px;padding:5px 9px;font-size:12px">✎ Editar / Mover</button>
  <button class="btn btn-ico btn-g" data-deldisc="${d.id}" style="color:var(--err)" title="Excluir disciplina" aria-label="Excluir ${esc(d.name)}">✕</button>
</td>`;
    tb.appendChild(tr);
  });
  tbl.appendChild(tb);root.innerHTML='';root.appendChild(tbl);
}

/* ═══════════ DASHBOARD ══════════════════════════════════════ */
function renderDashboard(){
  const t=targets(),a=actuals(),base=axisBase();
  const nDisc=S.periods.reduce((s,p)=>s+p.courses.length,0)+S.electiveBank.length;
  const instRef=n(S.course.totalTargetHours)*0.20; /* Art. 8º, § 3º: mínimo de 20% da CH total */
  const instDiff=a.internship-t.inst;
  const[instCls,instLbl]=a.internship<instRef-0.5?['be',`▼ abaixo do mínimo DCN`]:Math.abs(instDiff)<1?['bk','✓ Meta atingida']:instDiff>0?['bw',`▲ +${fmt(instDiff)}h na meta`]:['bw',`▼ ${fmt(Math.abs(instDiff))}h da meta`];
  const typeMini=TYPES.map(tp=>{
    const ch=allCourses().filter(c=>c.type===tp).reduce((s,c)=>s+n(c.totalHours),0);
    if(!ch)return'';
    return`<div class="tm-row"><span class="tmd" style="background:${TCOL[tp]}"></span><span class="tml">${tp}</span><span class="tmc">${fmt(ch)}h</span></div>`;
  }).join('');
  /* DCN cards · percentage is against axisBase (only explicitly-axis disciplines) */
  const _dcnMath={};  // keyed by axis short name, built before cards
  const dcnCards=AXES.map(ax=>{
    const cls={'Cuidado em Saúde':'cs','Tecnologia e Inovação em Saúde':'ti','Gestão em Saúde':'gs'}[ax];
    const tgt=DCN_TGTS[ax],axCh=axisTotal(ax),pct=base>0?axCh/base*100:0,diff=pct-tgt;
    const fw=Math.min(pct/(tgt*2)*100,103);
    const fillC=diff>=-0.05?'var(--ok)':'var(--err)';
    const[stCls,stLbl]=diff>=-0.05?(diff>2?['bw',`▲ +${diff.toFixed(1)}pp acima`]:['bk','✓ Conforme DCN']):['be',`▼ ${Math.abs(diff).toFixed(1)}pp abaixo`];
    const n2=allPeriodCourses().filter(c=>!DCN_EXCL.has(c.type)&&c.axis===ax).length;
    const tgtFrac=tgt/100;
    const chDelta=base>0&&tgtFrac<1?(tgtFrac*base-axCh)/(1-tgtFrac):0;
    const simpleDelta=base>0?tgtFrac*base-axCh:0;
    // Store math explanation in dict (avoids JSON-in-HTML quoting issues)
    const axKey=AX_SHORT[ax];
    const verb=chDelta>0?'adicionarmos':'removermos';
    _dcnMath[axKey]=
      `<h4>Como calculamos os ${fmt(Math.abs(chDelta))}h?</h4>`+
      `<p>Queremos que este eixo chegue a <strong>${tgt}%</strong> da base DCN.</p>`+
      `<p>Se ${verb} <strong>X horas</strong>, a base DCN tamb&eacute;m muda por X (mais disciplinas entram no c&aacute;lculo).</p>`+
      `<p>Equa&ccedil;&atilde;o:</p>`+
      `<p style="font-family:monospace;background:rgba(255,255,255,.1);padding:6px 10px;border-radius:5px;font-size:12px">`+
        `(${fmt(axCh)}h + X) / (${fmt(base)}h + X) = ${tgtFrac}`+
      `</p>`+
      `<p>Isolando X:</p>`+
      `<p style="font-family:monospace;background:rgba(255,255,255,.1);padding:6px 10px;border-radius:5px;font-size:12px">`+
        `X = (${tgt}/100 &times; ${fmt(base)}h &minus; ${fmt(axCh)}h) / (1 &minus; ${tgtFrac})<br>`+
        `X = ${fmt(Math.abs(chDelta))}h`+
      `</p>`+
      `<p style="font-size:12px;margin-top:6px;opacity:.65">F&oacute;rmula simples (sem ajuste de base): ${fmt(Math.abs(simpleDelta))}h: subestima a necessidade real.</p>`;
    // Store reference so onclick can look up
    window._dcnMath=window._dcnMath||{};
    window._dcnMath[axKey]=_dcnMath[axKey];
    let chHint='';
    if(base>0&&Math.abs(chDelta)>0.05){
      const action=chDelta>0?'Adicionar':'Remover';
      const isConf=diff>=-0.05;
      const label=isConf
        ? `Para chegar a exatamente ${tgt}%: <strong style="color:var(--sub)">${action} \u2248 ${fmt(Math.abs(chDelta))}h</strong>`
        : `<strong>${action} \u2248 ${fmt(Math.abs(chDelta))}h</strong> para atingir ${tgt}%`;
      chHint=`<div style="margin-top:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">`+
        `<span style="font-size:${isConf?'12':'14'}px;color:var(--${isConf?'muted':'sub'})">${label}</span>`+
        `<button class="info-btn" onclick="showDCNMath(this,'${axKey.replace(/'/g,'\\\'')}')" title="Ver c\u00e1lculo">\u24d8</button>`+
        `</div>`;
    }
    return`<div class="dcnc ${cls}"><div class="dcn-top"><span class="dcn-nm">${esc(AX_SHORT[ax])}</span><span class="dcn-tgt">Meta: ${tgt}%</span></div><div class="dcn-main"><span class="dcn-big">${pct.toFixed(1)}%</span><span class="dcn-sub">${fmt(axCh)}h \u00b7 ${n2} disc.</span></div><div class="pb"><div class="pb-fill" style="width:${fw}%;background:${fillC}"></div><div class="pb-tgt" style="left:50%"></div></div><div class="pb-scale"><span>0%</span><span>${tgt}%</span><span>${tgt*2}%</span></div><span class="b mc-b ${stCls}" style="margin-top:10px">${stLbl}</span>${chHint}</div>`;
  }).join('');
  /* Period table · includes disc count */
  const pRows=S.periods.map((p,i)=>{
    const chA=periodTotal(p),chC=periodCurricular(p),tgtP=p.requiredTargetHours,ap=p.requiredTargetApplies;
    const d=chC-tgtP;
    const dStr=ap&&tgtP>0?`<span style="font-family:var(--mono);color:${d>0?'var(--err)':d<0?'var(--warn)':'var(--ok)'}">${signed(d)}h</span>`:' - ';
    const stEl=ap&&tgtP>0?(Math.abs(d)<1?`<span class="b bk">✓</span>`:d>0?`<span class="b be">▲</span>`:`<span class="b bw">▼</span>`):' - ';
    return`<tr class="prow-link" data-goperiod="${p.id}" title="Abrir este período no PPC"><td><span class="b" style="background:${pClr(i)}18;color:${pClr(i)};border:1px solid ${pClr(i)}40">${p.number}º</span></td><td class="r">${p.courses.length}</td><td class="r">${ap&&tgtP>0?fmt(tgtP)+'h':' - '}</td><td class="r">${fmt(chC)}h</td><td class="r">${dStr}</td><td class="r">${fmt(chA)}h</td><td class="r">${stEl}</td></tr>`;
  }).join('');
  /* Totais da tabela de períodos + ponte de reconciliação com a CH Total do curso */
  const sumDisc=S.periods.reduce((s,p)=>s+p.courses.length,0);
  const sumChC=S.periods.reduce((s,p)=>s+periodCurricular(p),0);
  const sumChA=S.periods.reduce((s,p)=>s+periodTotal(p),0);
  const inPeriodEO=allPeriodCourses().filter(c=>c.type==='Eletiva'||c.type==='Optativa').reduce((s,c)=>s+n(c.totalHours),0);
  const bankNonElec=S.electiveBank.filter(c=>c.type!=='Eletiva'&&c.type!=='Optativa').reduce((s,c)=>s+n(c.totalHours),0);
  /* Axis stats */
  const noAxVals=allPeriodCourses().filter(c=>!DCN_EXCL.has(c.type)&&!AXES.includes(c.axis)).map(c=>n(c.totalHours));
  const noAxCh=sum(noAxVals);
  const axRows=AXES.map(ax=>{
    const vals=allPeriodCourses().filter(c=>!DCN_EXCL.has(c.type)&&c.axis===ax).map(c=>n(c.totalHours));
    const pct=base>0?axisTotal(ax)/base*100:0,tgt=DCN_TGTS[ax],diff=pct-tgt;
    const cls=Math.abs(diff)<2?'bk':Math.abs(diff)<6?'bw':'be';
    return`<tr><td>${axisBadge(ax)}</td><td class="r">${vals.length}</td><td class="r">${fmt(mean(vals))}h</td><td class="r">${fmt(std(vals))}h</td><td class="r">${fmt(sum(vals))}h</td><td class="r"><span class="b ${cls}">${pct.toFixed(1)}% / ${tgt}%</span></td></tr>`;
  }).join('');
  const noAxRow=noAxVals.length?`<tr style="opacity:.7"><td>${axisBadge('')}</td><td class="r">${noAxVals.length}</td><td class="r">${fmt(mean(noAxVals))}h</td><td class="r">${fmt(std(noAxVals))}h</td><td class="r">${fmt(noAxCh)}h</td><td class="r"><span class="b bw">Fora do cálculo</span></td></tr>`:'';
  /* Cobertura geral · atividades-fim (com Bloom) e meio */
  const _cov=compCoverage(),_mcov=meioCoverage();
  let _leavesTot=0,_leavesOk=0,_leavesFull=0;
  AXES.forEach(ax=>{const l=leafCompCodes(ax);_leavesTot+=l.length;
    l.forEach(c=>{const e=_cov[c]||[];if(e.length)_leavesOk++;if(e.some(x=>x.lvl===3))_leavesFull++;});});
  const _orphTot=_leavesTot-_leavesOk;
  /* Ciências Farmacêuticas ≥ 50% (Art. 7º, § 3º) */
  const cf=cfStats();
  window._kpiInfo=window._kpiInfo||{};
  window._kpiInfo['cf50']=
    `<h4>Ciências Farmacêuticas · Art. 7º, § 3º</h4>`+
    `<p>A DCN exige que os conteúdos em <strong>Ciências Farmacêuticas</strong> correspondam a, no mínimo, <strong>50% da carga horária do curso, excetuando o estágio curricular obrigatório</strong>.</p>`+
    `<p>Cálculo: soma da CH das disciplinas alocadas em períodos que possuem ao menos um código <code>CF</code> (atividade-meio do inciso V), dividida pela CH de todas as disciplinas em períodos, excluído o tipo Estágio.</p>`+
    `<p style="font-family:var(--mono);font-size:11px;background:rgba(255,255,255,.12);padding:8px 10px;border-radius:5px">${fmt(cf.num)}h ÷ ${fmt(cf.den)}h = ${cf.pct.toFixed(1)}%</p>`+
    `<p style="font-size:12px;opacity:.7">Marque os códigos CF nas disciplinas (modal → Atividades-Meio) para que entrem neste indicador.</p>`;
  document.getElementById('dashContent').innerHTML=`
${buildConformity(false)}
${buildScenarioCard()}
<div class="mrow">
  <div class="mc"><div class="lbl">CH Total Alocada</div><div class="val val-sm" style="font-family:var(--serif)">${fmt(a.total)}h</div><div class="mc-sub">Base: ${fmt(t.tot)}h · ${t.tot>0?Math.round(a.total/t.tot*100):'0'}%<br><span style="font-size:12px">Elet./Opt. pela CH mín.: ${fmt(t.ele)}h</span></div><span class="b mc-b ${Math.abs(a.total-t.tot)<1?'bk':a.total>t.tot?'be':'bw'}">${Math.abs(a.total-t.tot)<1?'✓ Balanceado':signed(a.total-t.tot)+'h'}</span></div>
  <div class="mc"><div class="lbl">Estágio</div><div class="val val-sm" style="font-family:var(--serif)">${fmt(a.internship)}h</div><div class="mc-sub">Meta: ${fmt(t.inst)}h<br><span style="font-size:12px">Mínimo DCN (20% da CH total, Art. 8º, § 3º): ${fmt(instRef)}h</span></div><span class="b mc-b ${instCls}">${instLbl}</span></div>
  <div class="mc"><div class="lbl">Períodos · Disciplinas</div><div class="val val-sm" style="font-family:var(--serif)">${S.periods.length}<span style="font-size:16px;font-family:var(--serif);color:var(--muted);font-weight:400"> per.</span></div><div class="mc-sub">${nDisc} disciplinas totais<br>Atividades-fim plenas (N3): ${_leavesFull}/${_leavesTot}</div><span class="b mc-b ${_orphTot?'be':(_leavesFull===_leavesTot?'bk':'bw')}">${_orphTot?`○ ${_orphTot} órfã${_orphTot>1?'s':''}`:(_leavesFull===_leavesTot?'✓ Todas plenas':`◐ ${_leavesTot-_leavesFull} sem N3`)}</span></div>
  <div class="mc"><div class="lbl">Ciências Farmacêuticas <button class="info-btn" onclick="showKpiInfo(this,'cf50')" title="O que é isto?">ⓘ</button></div><div class="val val-sm" style="font-family:var(--serif)">${cf.pct.toFixed(1)}%</div><div class="mc-sub">${fmt(cf.num)}h / ${fmt(cf.den)}h (sem estágio) · ${cf.nd} disc. CF<br>Mínimo DCN: 50% (Art. 7º, §3º)</div><span class="b mc-b ${cf.pct>=50?'bk':'be'}">${cf.pct>=50?'✓ Conforme DCN':`▼ ${(50-cf.pct).toFixed(1)}pp abaixo`}</span></div>
  <div class="mc"><div class="lbl">Por Tipo</div><div class="type-mini">${typeMini}</div></div>
</div>
<div class="dcn-wrap">
  <div class="pie-wrap">
    <h3>Eixos DCN</h3>
    ${buildPie(base)}
    <div class="pie-leg">
      ${AXES.map(ax=>`<div class="pie-leg-row"><div class="pie-leg-dot" style="background:${AX_COL[ax]}"></div><span class="pie-leg-nm">${AX_SHORT[ax]}</span><span class="pie-leg-val">${base>0?(axisTotal(ax)/base*100).toFixed(1):0}%</span></div>`).join('')}
      ${noAxCh>0?`<div class="pie-leg-row" style="opacity:.55"><div class="pie-leg-dot" style="background:var(--bd2)"></div><span class="pie-leg-nm" style="font-size:12px">${noAxVals.length} disc. sem eixo (${fmt(noAxCh)}h) · não computa</span></div>`:''}
    </div>
  </div>
  <div class="dcn-cards">${dcnCards}</div>
</div>
${buildMeioSection(_mcov)}
${buildCompSection(_cov)}
<div class="chart-card">
  <div class="chart-h">
    <h3>% de Eixos por Período (base: disciplinas com eixo definido)</h3>
    <div class="cl">${AXES.map(ax=>`<div class="cl-item"><div class="cl-dot" style="background:${AX_COL[ax]}"></div>${AX_SHORT[ax]}</div>`).join('')}</div>
  </div>
  <div class="chart-body">${buildBars()}</div>
</div>
<div class="trow">
  <div class="tcard"><div class="thd">Resumo por Período<span style="font-weight:400;font-size:11px;color:var(--faint);text-transform:none;letter-spacing:0"> · clique em um período para abri-lo no PPC</span></div>
    <table class="dt"><thead><tr><th>Per.</th><th class="r">Nº Disc.</th><th class="r">Meta Curr.</th><th class="r">CH Curr.</th><th class="r">Δ</th><th class="r">CH Total</th><th class="r">Status</th></tr></thead><tbody>${pRows}</tbody><tfoot><tr class="dt-total"><td>Total</td><td class="r">${sumDisc}</td><td class="r"></td><td class="r">${fmt(sumChC)}h</td><td class="r"></td><td class="r">${fmt(sumChA)}h</td><td class="r"></td></tr></tfoot></table>
    <div style="padding:12px 14px 14px"><div style="background:var(--sf3);border:1.5px solid var(--bd);border-radius:var(--r-sm);padding:12px 14px;font-size:13px"><div style="display:flex;justify-content:space-between;gap:12px;color:var(--muted);padding:3px 0"><span>Σ CH Total dos períodos</span><span style="font-family:var(--mono);white-space:nowrap">${fmt(sumChA)}h</span></div>${inPeriodEO>0?`<div style="display:flex;justify-content:space-between;gap:12px;color:var(--muted);padding:3px 0"><span>− Eletivas/optativas em período (carga real)</span><span style="font-family:var(--mono);white-space:nowrap">${fmt(inPeriodEO)}h</span></div>`:''}${bankNonElec>0?`<div style="display:flex;justify-content:space-between;gap:12px;color:var(--muted);padding:3px 0"><span>+ Outras disciplinas no banco</span><span style="font-family:var(--mono);white-space:nowrap">${fmt(bankNonElec)}h</span></div>`:''}<div style="display:flex;justify-content:space-between;gap:12px;color:var(--muted);padding:3px 0"><span>+ CH mínima de eletivas/optativas</span><span style="font-family:var(--mono);white-space:nowrap">${fmt(t.ele)}h</span></div><div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;border-top:1.5px solid var(--bd);margin-top:6px;padding-top:8px;color:var(--ink)"><span style="font-weight:600">CH Total do curso</span><span style="font-family:var(--serif);font-size:18px;font-weight:500;white-space:nowrap">${fmt(a.total)}h</span></div></div><div style="font-size:11px;color:var(--faint);margin-top:8px;line-height:1.5">Eletivas e optativas entram pela CH mínima do PPC, não pela carga real; as que estão no banco não aparecem nos períodos acima.</div></div>
  </div>
  <div class="tcard"><div class="thd">Estatísticas por Eixo · Ref. DCN</div>
    <table class="dt"><thead><tr><th>Eixo</th><th class="r">N</th><th class="r">Média</th><th class="r">DP</th><th class="r">Total</th><th class="r">Real / Meta</th></tr></thead><tbody>${axRows}${noAxRow}</tbody></table>
  </div>
</div>`;
}

/* ═══════════ CONFORMIDADE: painel e itens documentais ═══════ */
function buildConformity(print){
  const cs=checkSummary(),ck=S.course.checklist||{};
  const rows=cs.auto.map(c=>`<details class="conf-item st-${c.status}"${print?' open':''}>
  <summary><span class="conf-ic" aria-label="${ST_LABEL[c.status]}">${ST_ICON[c.status]}</span><span class="conf-t">${esc(c.title)}</span><span class="conf-art">${esc(c.art)}</span></summary>
  <div class="conf-d"><p>${esc(c.detail)}</p><p class="conf-why"><strong>Por quê:</strong> ${esc(c.why)}</p></div>
</details>`).join('');
  const man=MANUAL_CHECKS.map(m=>print
    ?`<div class="conf-man"><span class="conf-box">${ck[m.key]?'☑':'☐'}</span><span><strong>${esc(m.title)}</strong> <span class="conf-art">${esc(m.art)}</span></span></div>`
    :`<label class="conf-man"><input type="checkbox" data-check="${m.key}"${ck[m.key]?' checked':''}><span><strong>${esc(m.title)}</strong> <span class="conf-art">${esc(m.art)}</span><br><small>${esc(m.why)}</small></span></label>`).join('');
  const pill=(k,cls)=>cs.cnt[k]?`<span class="b ${cls}">${ST_ICON[k]} ${cs.cnt[k]} ${ST_LABEL[k].toLowerCase()}</span>`:'';
  return`<div class="card conf-card">
  <div class="card-h"><h2>✅ Conformidade com a Resolução CNE/CES nº 6/2017</h2>
    <div class="conf-pills">${pill('ok','bk')}${pill('warn','bw')}${pill('err','be')}${pill('info','b-na')}<span class="b b-na">☑ ${cs.manDone}/${cs.manTot} itens documentais</span></div></div>
  <div class="conf-grid">
    <div><h3 class="conf-h">Verificado automaticamente a partir do PPC</h3><p class="conf-hint">Clique em um item para ver o cálculo e o fundamento.</p>${rows}</div>
    <div><h3 class="conf-h">Verificação documental pelo NDE</h3><p class="conf-hint">Itens que dependem de regulamentos, convênios e práticas. Marque quando o PPC ou seus anexos os atenderem; a marcação fica salva no arquivo.</p>${man}</div>
  </div>
</div>`;
}
function buildScenarioCard(){
  const sc=scenarioStats();
  const head=`<div class="card"><div class="card-h"><h2>🏥 Estágio curricular · regra própria do Art. 8º, § 3º</h2></div><div style="padding:14px 22px"><p class="conf-hint">Pela DCN, o estágio fica <strong>fora</strong> da distribuição 50/40/10 dos eixos (Art. 7º, § 2º) e tem distribuição própria: <strong>60%</strong> fármacos, cosméticos, medicamentos e assistência farmacêutica; <strong>30%</strong> análises clínicas, genéticas e toxicológicas e alimentos; <strong>10%</strong> especificidades institucionais e regionais. Ele deve somar no mínimo 20% da CH total (${fmt(n(S.course.totalTargetHours)*0.2)} h) e começar até o 3º semestre.</p>`;
  if(!sc.tot)return head+`<p class="conf-hint" style="color:var(--err)">Nenhum componente do tipo Estágio cadastrado.</p></div></div>`;
  const bars=Object.entries(SCENARIOS).map(([k,v])=>{
    const pct=sc.by[k]/sc.tot*100,d=pct-v.pct;
    return`<div class="sc-row"><span class="sc-l">${esc(v.short)} <small>(${esc(v.ref)})</small></span>
<div class="pb"><div class="pb-fill" style="width:${Math.min(100,pct).toFixed(1)}%;background:${Math.abs(d)<=2?'var(--ok)':'var(--warn)'}"></div><div class="pb-tgt" style="left:${v.pct}%"></div></div>
<span class="sc-v">${pct.toFixed(1)}% <small>meta ${v.pct}% · ${fmt(sc.by[k])}h</small></span></div>`;
  }).join('');
  return head+`<p class="conf-hint">Total de estágio: <strong>${fmt(sc.tot)} h</strong>.</p>${bars}${sc.unclassified?`<p class="conf-hint" style="color:var(--warn)">⚠ ${fmt(sc.unclassified)} h de estágio ainda sem cenário. Abra cada componente do tipo Estágio e escolha o cenário de prática.</p>`:''}</div></div>`;
}
function toggleCheck(key,on){
  if(!MANUAL_KEYS.has(key)||!S)return;
  S.course.checklist=S.course.checklist||{};
  if(on)S.course.checklist[key]=true;else delete S.course.checklist[key];
  saveAndRender();
}

/* ═══════════ RELATÓRIO PARA O NDE (impressão / PDF) ═════════ */
function renderReport(){
  const root=document.getElementById('reportContent');if(!root||!S)return;
  const t=targets(),a=actuals(),base=axisBase(),cf=cfStats();
  const per=S.periods.slice().sort((x,y)=>x.number-y.number);
  const discRow=c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td>${esc(AX_SHORT[c.axis]||'-')}</td><td class="r">${fmt(c.theoryHours)}</td><td class="r">${fmt(c.practiceHours)}</td><td class="r">${fmt(c.totalHours)}</td><td>${(c.competencies||[]).map(k=>`${k}·${BLOOM[(c.compLevels||{})[k]||1].tag}`).join(', ')}</td><td>${(c.meio||[]).join(', ')}</td></tr>`;
  const thead=`<thead><tr><th>Componente</th><th>Tipo</th><th>Eixo</th><th class="r">Teo.</th><th class="r">Prát.</th><th class="r">Total</th><th>Atividades-fim (Art. 5º)</th><th>Atividades-meio (Art. 6º)</th></tr></thead>`;
  const matriz=per.map(p=>`<h3 class="rep-h3">${p.number}º período · ${fmt(periodTotal(p))} h</h3>${p.courses.length?`<table class="rep-t">${thead}<tbody>${p.courses.slice().sort(sortDiscs).map(discRow).join('')}</tbody></table>`:'<p class="rep-muted">Sem componentes.</p>'}`).join('');
  const bank=S.electiveBank.length?`<h3 class="rep-h3">Banco de eletivas, optativas e outros componentes</h3><table class="rep-t">${thead}<tbody>${S.electiveBank.slice().sort(sortDiscs).map(discRow).join('')}</tbody></table>`:'';
  const axes=AXES.map(ax=>`<tr><td>${esc(ax)}</td><td class="r">${fmt(axisTotal(ax))} h</td><td class="r">${base?(axisTotal(ax)/base*100).toFixed(1):'0.0'}%</td><td class="r">${DCN_TGTS[ax]}%</td></tr>`).join('');
  const pend=allCourses().flatMap(c=>(c.pendencias||[]).map(p=>({c,p})));
  const trails=S.trails.map(tr=>`<li><strong>${esc(tr.name)}</strong>${tr.desc?`: ${esc(tr.desc)}`:''} (${tr.items.map(it=>{const c=findCourse(it.courseId);return c?`${esc(c.name)}, ${it.period}º`:'';}).filter(Boolean).join('; ')||'sem eletivas'})</li>`).join('');
  root.innerHTML=`<div class="rep-tools no-print"><button class="btn btn-p" onclick="window.print()">🖨 Imprimir ou salvar em PDF</button><span class="conf-hint">Dica: na janela de impressão, escolha "Salvar como PDF" para anexar o relatório à ata do NDE.</span></div>
<article class="report">
<header class="rep-head">
  <h1>Relatório de adequação do PPC às DCN de Farmácia</h1>
  <p><strong>Curso:</strong> ${esc(S.course.name)}${S.course.institution?` · <strong>Instituição:</strong> ${esc(S.course.institution)}`:''}</p>
  <p><strong>Versão do PPC:</strong> ${S.course.versionDate?fmtDate(S.course.versionDate):'sem data'} (${esc(S.course.versionStatus)}) · <strong>Emitido em:</strong> ${new Date().toLocaleString('pt-BR')}</p>
  <p class="rep-muted">Referência normativa: Resolução CNE/CES nº 6, de 19 de outubro de 2017, que institui as Diretrizes Curriculares Nacionais do Curso de Graduação em Farmácia.</p>
</header>
${buildConformity(true)}
<h2 class="rep-h2">Carga horária</h2>
<table class="rep-t"><thead><tr><th>Componente</th><th class="r">Meta do PPC</th><th class="r">Cadastrado</th><th>Referência DCN</th></tr></thead><tbody>
<tr><td>CH total</td><td class="r">${fmt(t.tot)} h</td><td class="r">${fmt(a.total)} h</td><td>4.000 h referenciais (Art. 7º, § 1º)</td></tr>
<tr><td>Obrigatórias (em períodos)</td><td class="r">${fmt(t.req)} h</td><td class="r">${fmt(a.required)} h</td><td>-</td></tr>
<tr><td>Eletivas e optativas (CH mínima)</td><td class="r">${fmt(t.ele)} h</td><td class="r">${fmt(a.elective)} h ofertadas</td><td>Flexibilização curricular (Art. 12, § 6º, IV)</td></tr>
<tr><td>Estágio curricular</td><td class="r">${fmt(t.inst)} h</td><td class="r">${fmt(a.internship)} h</td><td>Mínimo 20%: ${fmt(t.tot*0.2)} h (Art. 8º, § 3º)</td></tr>
<tr><td>Atividades complementares</td><td class="r">${fmt(t.acts)} h</td><td class="r">${fmt(a.activities)} h</td><td>Máximo 3%: ${fmt(t.tot*0.03)} h (Art. 10, § 2º)</td></tr>
<tr><td>Extensão (ACEx)</td><td class="r">${fmt(t.acex)} h</td><td class="r">${fmt(a.acex)} h</td><td>Mínimo 10% (Res. CNE/CES nº 7/2018)</td></tr>
</tbody></table>
<h2 class="rep-h2">Eixos de formação (Art. 7º, § 2º) e Ciências Farmacêuticas (Art. 7º, § 3º)</h2>
<table class="rep-t"><thead><tr><th>Eixo</th><th class="r">CH</th><th class="r">Percentual</th><th class="r">Meta</th></tr></thead><tbody>${axes}</tbody></table>
<p>Ciências Farmacêuticas: <strong>${cf.pct.toFixed(1)}%</strong> da CH sem estágio (${fmt(cf.num)} h de ${fmt(cf.den)} h); mínimo de 50%.</p>
<h2 class="rep-h2">Matriz curricular</h2>
${matriz}${bank}
${S.trails.length?`<h2 class="rep-h2">Trilhas formativas</h2><ul>${trails}</ul>`:''}
<h2 class="rep-h2">Pendências registradas (${pend.length})</h2>
${pend.length?`<ul>${pend.map(x=>`<li><strong>${esc(x.c.name)}</strong>: ${esc(x.p.text)} <span class="rep-muted">(${fmtDateTime(x.p.ts)})</span></li>`).join('')}</ul>`:'<p class="rep-muted">Nenhuma pendência em aberto.</p>'}
<footer class="rep-foot"><img src="assets/img/labcoral.svg" alt="Lab Coral" width="30" height="24" style="vertical-align:middle;margin-right:6px">Gerado com ${esc(APP.nome)} v${esc(APP.versao)} (${esc(APP.url)}). ${esc(CREDITS.citacao)}</footer>
</article>`;
}

/* ═══════════ GUIA DA DCN (conteúdo também presente na página) ═ */
function renderGuide(){
  const root=document.getElementById('guideContent');if(!root)return;
  if(root.dataset.ready)return;
  const tpl=document.getElementById('guiaTpl');
  root.innerHTML=tpl?tpl.innerHTML:'<p>Guia indisponível.</p>';
  root.insertAdjacentHTML('beforeend','<p><a href="guia/" target="_blank" rel="noopener">Abrir o guia em página própria (para compartilhar ou imprimir)</a></p>');
  root.dataset.ready='1';
}

/* ═══════════ COBERTURA · ATIVIDADES-FIM (Art. 5º) ═══════════
   Plena (✓) somente quando alguma disciplina atinge N3 (Dominar);
   em desenvolvimento (◐) com N1/N2 apenas; órfã (○) sem atribuição. */
function _fimState(entries){
  if(!entries||!entries.length)return'no';
  return entries.some(e=>e.lvl===3)?'ok':'part';
}
function _bloomTrail(entries){
  const has=l=>(entries||[]).some(e=>e.lvl===l);
  return`<span class="lv-trail">${[1,2,3].map(l=>`<i class="lvd${has(l)?' on l'+l:''}" title="${BLOOM[l].tag} ${BLOOM[l].nome}${has(l)?'':' · ausente'}">${l}</i>`).join('')}</span>`;
}
function buildCompSection(cov){
  const cards=AXES.map(ax=>{
    const def=COMPETENCIES[ax];if(!def)return'';
    const cls={'Cuidado em Saúde':'cs','Tecnologia e Inovação em Saúde':'ti','Gestão em Saúde':'gs'}[ax]||'';
    const leaves=leafCompCodes(ax);
    let any=0,full=0;
    leaves.forEach(c=>{const e=cov[c]||[];if(e.length)any++;if(e.some(x=>x.lvl===3))full++;});
    const orph=leaves.length-any;
    const pct=leaves.length?full/leaves.length*100:0;
    let rows='';
    def.groups.forEach(g=>{
      rows+=`<div class="cov-group">${esc(g.label)}</div>`;
      g.items.forEach(it=>{
        if(it.subs){
          const subFull=it.subs.filter(s=>_fimState(cov[s.code])==='ok').length;
          const subAny=it.subs.filter(s=>cov[s.code]?.length).length;
          const st=subFull===it.subs.length?'ok':subAny>0?'part':'no';
          rows+=covRow(it.code,it.text,st,false,`${subFull}/${it.subs.length} plenas`,'');
          it.subs.forEach(s=>{rows+=covRow(s.code,s.text,_fimState(cov[s.code]),true,(cov[s.code]||[]).length||0,_bloomTrail(cov[s.code]));});
        }else{
          rows+=covRow(it.code,it.text,_fimState(cov[it.code]),false,(cov[it.code]||[]).length||0,_bloomTrail(cov[it.code]));
        }
      });
    });
    return`<div class="cov-card ${cls}">
  <div class="cov-h"><span class="dcn-nm">${esc(AX_SHORT[ax])}</span><span class="b ${orph?'be':(full===leaves.length?'bk':'bw')}">${full}/${leaves.length} plenas (N3)${orph?` · ${orph} órfã${orph>1?'s':''}`:''}</span></div>
  <div class="cov-pb"><div class="pb"><div class="pb-fill" style="width:${pct.toFixed(1)}%;background:${orph?'var(--err)':(full===leaves.length?'var(--ok)':'var(--warn)')}"></div></div></div>
  <div class="cov-list">${rows}</div>
</div>`;
  }).join('');
  return`<div class="card">
  <div class="card-h"><h2>🎯 Atividades-Fim · Competências dos Eixos · Art. 5º <span style="font-weight:400;font-size:12px;color:var(--muted);text-transform:none">· ○ órfã · ◐ em desenvolvimento (sem N3) · ✓ plena (N3) · 1·2·3 = níveis Bloom presentes · clique para detalhes</span></h2></div>
  <div style="padding:16px 18px"><div class="cov-grid">${cards}</div></div>
</div>`;
}
/* ═══════════ COBERTURA · ATIVIDADES-MEIO (Art. 6º) ══════════ */
function buildMeioSection(mcov){
  const cards=MEIO_FAMILIES.map(f=>{
    const leaves=leafMeioCodes(f.key);
    const done=leaves.filter(c=>mcov[c]?.length).length;
    const orph=leaves.length-done;
    const pct=leaves.length?done/leaves.length*100:0;
    let rows='';
    f.items.forEach(it=>{
      if(it.subs){
        const subOk=it.subs.filter(s=>mcov[s.code]?.length).length;
        const st=subOk===it.subs.length?'ok':subOk>0?'part':'no';
        rows+=covRow(it.code,it.text,st,false,`${subOk}/${it.subs.length}`,'');
        it.subs.forEach(s=>{rows+=covRow(s.code,s.text,mcov[s.code]?.length?'ok':'no',true,(mcov[s.code]||[]).length||0,'');});
      }else{
        rows+=covRow(it.code,it.text,mcov[it.code]?.length?'ok':'no',false,(mcov[it.code]||[]).length||0,'');
      }
    });
    return`<div class="cov-card meio-${f.key.toLowerCase()}">
  <div class="cov-h"><span class="dcn-nm">${esc(f.label)}</span><span class="b ${orph?'be':'bk'}">${done}/${leaves.length} contempladas${orph?` · ${orph} órfã${orph>1?'s':''}`:''}</span></div>
  <div class="cov-pb"><div class="pb"><div class="pb-fill" style="width:${pct.toFixed(1)}%;background:${orph?'var(--warn)':'var(--ok)'}"></div></div></div>
  <div class="cov-list">${rows}</div>
</div>`;
  }).join('');
  return`<div class="card">
  <div class="card-h"><h2>📚 Atividades-Meio · Áreas de Conhecimento · Art. 6º, parágrafo único <span style="font-weight:400;font-size:12px;color:var(--muted);text-transform:none">· a base que sustenta as atividades-fim · ✓ contemplada · ◐ parcial · ○ órfã · clique para detalhes</span></h2></div>
  <div style="padding:16px 18px"><div class="cov-grid g2">${cards}</div></div>
</div>`;
}
function covRow(code,text,st,indent,countInfo,trail){
  const ic=st==='ok'?'✓':st==='part'?'◐':'○';
  const cnt=typeof countInfo==='number'
    ?(countInfo?`<span class="cov-cnt">${countInfo} disc.</span>`:'')
    :(countInfo?`<span class="cov-cnt">${countInfo}</span>`:'');
  return`<div class="cov-item ${st}${indent?' sub':''}" data-covcode="${code}" role="button" tabindex="0" title="${esc(text)}"><span class="cov-ic">${ic}</span><span class="comp-code${COMP_INDEX[code]?'':' meio'}">${code}</span><span class="cov-txt">${esc(text)}</span>${trail||''}${cnt}</div>`;
}
function showCompInfo(el,code){
  let body='';
  if(COMP_INDEX[code]){
    const meta=COMP_INDEX[code],cov=compCoverage();
    body=`<h4>${code}${meta.ref?` · inciso ${esc(meta.ref)}`:''} · ${esc(AX_SHORT[meta.axis]||meta.axis)} · atividade-fim</h4><p>${esc(meta.text)}</p>`;
    if(meta.hasSubs){
      const def=COMPETENCIES[meta.axis];let subs=[];
      def.groups.forEach(g=>g.items.forEach(it=>{if(it.code===code)subs=it.subs||[];}));
      body+=`<p><strong>Subcompetências:</strong></p>`+subs.map(s=>{
        const e=cov[s.code]||[];
        const st=_fimState(e);
        return`<p style="margin-bottom:5px">${st==='ok'?'✓':st==='part'?'◐':'○'} <code>${s.code}</code> ${esc(s.text)}${e.length?` · <em>${esc(e.map(x=>x.c.name+' ('+BLOOM[x.lvl].tag+')').join('; '))}</em>`:' · <em>órfã</em>'}</p>`;
      }).join('');
    }else{
      const e=cov[code]||[];
      if(e.length){
        body+=`<p><strong>Desenvolvida por ${e.length} disciplina(s):</strong></p>`+
          [...e].sort((a,b)=>a.lvl-b.lvl).map(x=>`<p style="margin-bottom:4px">• ${esc(x.c.name)}${x.c.totalHours?` <span style="opacity:.6">(${x.c.totalHours}h)</span>`:''} · <strong>${BLOOM[x.lvl].tag} ${BLOOM[x.lvl].nome}</strong></p>`).join('');
        if(!e.some(x=>x.lvl===3))body+=`<p style="color:#ffd9a0;margin-top:6px">◐ Em desenvolvimento: nenhuma disciplina atinge <strong>N3 Dominar</strong> · a competência não se consolida.</p>`;
      }else{
        body+=`<p style="color:#ffb3a0"><strong>Competência órfã</strong> · nenhuma disciplina a contempla no PPC atual.</p>`;
      }
    }
  }else if(MEIO_INDEX[code]){
    const meta=MEIO_INDEX[code],mcov=meioCoverage();
    body=`<h4>${code}${meta.ref?` · ${esc(meta.ref)}`:''} · atividade-meio (Art. 6º)</h4><p>${esc(meta.text)}</p>`;
    if(meta.hasSubs){
      let subs=[];
      MEIO_FAMILIES.forEach(f=>f.items.forEach(it=>{if(it.code===code)subs=it.subs||[];}));
      body+=`<p><strong>Unidades temáticas:</strong></p>`+subs.map(s=>{
        const ds=mcov[s.code]||[];
        return`<p style="margin-bottom:5px">${ds.length?'✓':'○'} <code>${s.code}</code> ${esc(s.text)}${ds.length?` · <em>${esc(ds.map(d=>d.name).join('; '))}</em>`:' · <em>órfã</em>'}</p>`;
      }).join('');
    }else{
      const ds=mcov[code]||[];
      body+=ds.length
        ?`<p><strong>Contemplada por ${ds.length} disciplina(s):</strong></p>`+ds.map(d=>`<p style="margin-bottom:4px">• ${esc(d.name)}${d.totalHours?` <span style="opacity:.6">(${d.totalHours}h)</span>`:''}</p>`).join('')
        :`<p style="color:#ffb3a0"><strong>Área órfã</strong> · nenhuma disciplina a contempla no PPC atual.</p>`;
    }
  }else return;
  showInfo(el,body);
}

/* ═══════════ CAMINHO FORMATIVO (GRAFO) ══════════════════════
   Colunas = períodos; nós = disciplinas; arestas = pré-requisitos.
   Foco por disciplina (cadeia completa de ancestrais), por
   atividade-fim (com nível Bloom em cada disciplina-alvo) ou por
   atividade-meio. */
let G={disc:null,comp:'',meio:'',trail:''};
function ancestorsOf(id,byId){
  const seen=new Set(),stack=[id];
  while(stack.length){
    const cur=stack.pop(),c=byId[cur];if(!c)continue;
    (c.prerequisites||[]).forEach(p=>{if(byId[p]&&!seen.has(p)){seen.add(p);stack.push(p);}});
  }
  return seen;
}
function renderGraph(){
  const root=document.getElementById('graphContent');if(!root||!S)return;
  const periods=S.periods.slice().sort((a,b)=>a.number-b.number);
  const hasAny=periods.some(p=>p.courses.length)||S.electiveBank.length>0;
  let compOpts='<option value="">Focar uma atividade-fim…</option>';
  AXES.forEach(ax=>{
    const def=COMPETENCIES[ax];if(!def)return;
    compOpts+=`<optgroup label="${esc(AX_SHORT[ax])} (Art. 5º)">`;
    def.groups.forEach(g=>g.items.forEach(it=>{
      (it.subs||[it]).forEach(s=>{compOpts+=`<option value="${s.code}"${G.comp===s.code?' selected':''}>${s.code} · ${esc(s.text.slice(0,72))}</option>`;});
    }));
    compOpts+='</optgroup>';
  });
  let meioOpts='<option value="">Focar uma atividade-meio…</option>';
  MEIO_FAMILIES.forEach(f=>{
    meioOpts+=`<optgroup label="${esc(f.label)}">`;
    f.items.forEach(it=>{(it.subs||[it]).forEach(s=>{meioOpts+=`<option value="${s.code}"${G.meio===s.code?' selected':''}>${s.code} · ${esc(s.text.slice(0,72))}</option>`;});});
    meioOpts+='</optgroup>';
  });
  let trailOpts='<option value="">Visualizar uma trilha formativa…</option>'+
    S.trails.map(t=>`<option value="${t.id}"${G.trail===t.id?' selected':''}>🧭 ${esc(t.name)}</option>`).join('');
  root.innerHTML=`<div class="card">
  <div class="card-h"><h2>🌿 Caminho Formativo <span style="font-weight:400;font-size:12px;color:var(--muted);text-transform:none">· clique = iluminar trajetória · arraste o fundo = rolar a tela · arraste um nó = mover de período · botão direito = editar · Esc = limpar foco</span></h2></div>
  <div class="gctl">
    <select class="fs" id="gCompSel" aria-label="Focar atividade-fim">${compOpts}</select>
    <select class="fs" id="gMeioSel" aria-label="Focar atividade-meio">${meioOpts}</select>
    ${S.trails.length?`<select class="fs" id="gTrailSel" aria-label="Visualizar trilha formativa">${trailOpts}</select>`:''}
    <button class="btn btn-sm" id="gClear">✕ Limpar foco</button>
    <div class="spacer"></div>
    <div class="cl">${AXES.map(ax=>`<div class="cl-item"><div class="cl-dot" style="background:${AX_COL[ax]}"></div>${AX_SHORT[ax]}</div>`).join('')}<div class="cl-item"><div class="cl-dot" style="background:var(--bd2)"></div>Sem eixo</div>${G.trail?`<div class="cl-item"><div class="cl-dot" style="background:#6b3d82"></div>Eletiva da trilha (tracejada = sugestão)</div>`:''}</div>
  </div>
  <div class="gwrap" id="gWrap">${hasAny?buildGraphSvg(periods):'<div class="empty-p">Nenhuma disciplina cadastrada ainda.</div>'}</div>
  <div class="gpanel" id="gPanel">${buildGraphPanel()}</div>
</div>`;
  document.getElementById('gCompSel')?.addEventListener('change',function(){G.comp=this.value;G.meio='';G.disc=null;G.trail='';renderGraph();});
  document.getElementById('gMeioSel')?.addEventListener('change',function(){G.meio=this.value;G.comp='';G.disc=null;G.trail='';renderGraph();});
  document.getElementById('gTrailSel')?.addEventListener('change',function(){G.trail=this.value;G.comp='';G.meio='';G.disc=null;renderGraph();});
  document.getElementById('gClear')?.addEventListener('click',()=>{G={disc:null,comp:'',meio:'',trail:''};renderGraph();});
}
function buildGraphSvg(periods){
  const nodeW=178,nodeH=42,colGap=66,rowGap=12,topPad=40,leftPad=14;
  const byId={};allCourses().forEach(c=>byId[c.id]=c);
  /* Trilha em foco: eletivas do banco são exibidas (tracejadas) no período sugerido */
  const trail=G.trail?S.trails.find(t=>t.id===G.trail):null;
  const trailIds=new Set(trail?trail.items.map(i=>i.courseId):[]);
  const ghostPer={};
  if(trail){
    const perNums=new Set(periods.map(p=>p.number));
    trail.items.forEach(it=>{if(perNums.has(it.period))ghostPer[it.courseId]=it.period;});
  }
  const bankAll=S.electiveBank.slice().sort(sortDiscs);
  const ghosts=trail?bankAll.filter(c=>ghostPer[c.id]!==undefined):[];
  const pos={};let maxRows=1;
  periods.forEach((p,pi)=>{
    const cs=p.courses.slice().sort(sortDiscs);
    const extra=ghosts.filter(c=>ghostPer[c.id]===p.number);
    const col=[...cs,...extra];
    maxRows=Math.max(maxRows,col.length);
    col.forEach((c,ci)=>{pos[c.id]={x:leftPad+pi*(nodeW+colGap),y:topPad+ci*(nodeH+rowGap),c,ghost:extra.includes(c)};});
  });
  /* Coluna final: banco de eletivas/optativas e demais componentes fora de período */
  const bank=bankAll.filter(c=>ghostPer[c.id]===undefined);
  if(bank.length){
    maxRows=Math.max(maxRows,bank.length);
    bank.forEach((c,ci)=>{pos[c.id]={x:leftPad+periods.length*(nodeW+colGap),y:topPad+ci*(nodeH+rowGap),c};});
  }
  const nCols=periods.length+(bank.length?1:0);
  const W=leftPad*2+nCols*(nodeW+colGap)-colGap;
  const yFoot=topPad+maxRows*(nodeH+rowGap)+10;
  const H=yFoot+44;
  /* Layout publicado para o drag & drop entre colunas */
  window._gLayout={leftPad,nodeW,colGap,nCols,hasBank:bank.length>0,periodIds:periods.map(p=>p.id)};
  /* Fundos de coluna (realce do alvo durante o arrasto) */
  let colbg='';
  for(let i=0;i<nCols;i++){
    colbg+=`<rect id="gcolbg_${i}" x="${(leftPad+i*(nodeW+colGap)-colGap/2).toFixed(1)}" y="6" width="${nodeW+colGap}" height="${H-12}" rx="10" fill="transparent" pointer-events="none"/>`;
  }
  /* Rodapé de cada coluna: somatório de CH (espelha o Resumo por Período) */
  let footer='';
  periods.forEach((p,pi)=>{
    const x=leftPad+pi*(nodeW+colGap);
    const chA=periodTotal(p),chC=periodCurricular(p),tgt=p.requiredTargetHours,ap=p.requiredTargetApplies;
    footer+=`<line x1="${x}" y1="${yFoot}" x2="${x+nodeW}" y2="${yFoot}" stroke="${pClr(pi)}" stroke-width="2" opacity=".55"/>`;
    footer+=`<text x="${x+nodeW/2}" y="${yFoot+17}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${pClr(pi)}" font-family="Instrument Serif">Σ ${fmt(chA)}h</text>`;
    if(ap&&tgt>0){
      const dd=chC-tgt;
      const cor=Math.abs(dd)<1?'#2a7264':dd>0?'#9b3927':'#906814';
      footer+=`<text x="${x+nodeW/2}" y="${yFoot+32}" text-anchor="middle" font-size="9.5" fill="${cor}" font-family="Inter">Curr. ${fmt(chC)}h · Meta ${fmt(tgt)}h · ${signed(dd)}h</text>`;
    }else{
      footer+=`<text x="${x+nodeW/2}" y="${yFoot+32}" text-anchor="middle" font-size="9.5" fill="#5d6166" font-family="Inter">Curricular: ${fmt(chC)}h</text>`;
    }
  });
  if(bank.length){
    const x=leftPad+periods.length*(nodeW+colGap);
    const chB=bank.reduce((s,c)=>s+n(c.totalHours),0);
    footer+=`<line x1="${x}" y1="${yFoot}" x2="${x+nodeW}" y2="${yFoot}" stroke="#5d6166" stroke-width="2" opacity=".55"/>`;
    footer+=`<text x="${x+nodeW/2}" y="${yFoot+17}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#5d6166" font-family="Instrument Serif">Σ ${fmt(chB)}h</text>`;
    footer+=`<text x="${x+nodeW/2}" y="${yFoot+32}" text-anchor="middle" font-size="9.5" fill="#5d6166" font-family="Inter">${bank.length} componente${bank.length>1?'s':''} no banco</text>`;
  }
  /* Conjuntos de foco */
  let hi=null;const targets=new Set();
  if(G.disc&&byId[G.disc]){
    hi=ancestorsOf(G.disc,byId);hi.add(G.disc);targets.add(G.disc);
  }else if(G.comp){
    hi=new Set();
    Object.values(byId).forEach(c=>{if((c.competencies||[]).includes(G.comp)){targets.add(c.id);hi.add(c.id);ancestorsOf(c.id,byId).forEach(a=>hi.add(a));}});
    if(!targets.size)hi=null;
  }else if(G.meio){
    hi=new Set();
    Object.values(byId).forEach(c=>{if((c.meio||[]).includes(G.meio)){targets.add(c.id);hi.add(c.id);ancestorsOf(c.id,byId).forEach(a=>hi.add(a));}});
    if(!targets.size)hi=null;
  }
  let edges='';
  Object.values(byId).forEach(c=>{
    (c.prerequisites||[]).forEach(pr=>{
      const a=pos[pr],b=pos[c.id];if(!a||!b)return;
      const x1=a.x+nodeW,y1=a.y+nodeH/2,x2=b.x,y2=b.y+nodeH/2,mx=(x1+x2)/2;
      const on=hi&&hi.has(c.id)&&hi.has(pr);
      edges+=`<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${on?'var(--brand)':'var(--bd2)'}" stroke-width="${on?2.4:1.4}" opacity="${hi?(on?0.95:0.1):0.55}" marker-end="url(#${on?'arrH':'arr'})"/>`;
    });
  });
  let labels='';
  periods.forEach((p,pi)=>{
    labels+=`<text x="${leftPad+pi*(nodeW+colGap)+nodeW/2}" y="22" text-anchor="middle" font-size="13" font-weight="700" fill="${pClr(pi)}" font-family="Inter">${p.number}º Período</text>`;
  });
  if(bank.length){
    labels+=`<text x="${leftPad+periods.length*(nodeW+colGap)+nodeW/2}" y="22" text-anchor="middle" font-size="13" font-weight="700" fill="#5d6166" font-family="Inter">Banco · Elet./Opt./Outros</text>`;
  }
  let nodes='';
  Object.values(pos).forEach(({x,y,c,ghost})=>{
    const axc=AX_COL[c.axis]||'#b5a898';
    const inTrail=trail&&trailIds.has(c.id);
    const isT=targets.has(c.id)||inTrail;
    let inHi=!hi||hi.has(c.id);
    if(!hi&&trail)inHi=inTrail||!['Eletiva','Optativa'].includes(c.type);
    const nm=c.name.length>26?c.name.slice(0,25)+'…':c.name;
    let badge='';
    if(targets.has(c.id)&&G.comp){
      const l=(c.compLevels||{})[G.comp]||1;
      badge=`<rect x="${x+nodeW-36}" y="${y-9}" width="33" height="17" rx="8" fill="${BLOOM_CLR[l]}"/><text x="${x+nodeW-19.5}" y="${y+3.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff" font-family="Inter">${BLOOM[l].tag}</text>`;
    }
    if(ghost){
      badge+=`<rect x="${x+nodeW-62}" y="${y-9}" width="59" height="17" rx="8" fill="#6b3d82"/><text x="${x+nodeW-32.5}" y="${y+3.5}" text-anchor="middle" font-size="9" font-weight="700" fill="#fff" font-family="Inter">sugerida</text>`;
    }
    const stroke=G.disc===c.id?'var(--brand)':(inTrail?'#6b3d82':axc);
    const sw=G.disc===c.id?2.6:(isT?2.2:1.4);
    nodes+=`<g data-gnode="${c.id}" opacity="${inHi?1:0.16}">
<title>${esc(c.name)} · ${c.totalHours}h${c.axis?' · '+esc(c.axis):''}${ghost?' · eletiva do banco · sugerida neste período pela trilha':''}</title>
<rect x="${x}" y="${y}" width="${nodeW}" height="${nodeH}" rx="9" fill="${isT?'#fffdf6':'var(--sf)'}" stroke="${stroke}" stroke-width="${sw}"${ghost?' stroke-dasharray="6,4"':''}/>
<rect x="${x}" y="${y}" width="4.5" height="${nodeH}" rx="2" fill="${inTrail?'#6b3d82':axc}"/>
<text x="${x+12}" y="${y+17}" font-size="11.5" font-weight="600" fill="var(--ink)" font-family="Inter">${esc(nm)}</text>
<text x="${x+12}" y="${y+32}" font-size="9.5" fill="var(--muted)" font-family="Inter">${c.totalHours}h · ${esc({'Obrigatória':'Obrig.','Atividades complementares':'A.Comp.'}[c.type]||c.type)}${(c.competencies||[]).length?` · 🎯${c.competencies.length}`:''}${(c.meio||[]).length?` · 📚${c.meio.length}`:''}</text>
${badge}</g>`;
  });
  return`<svg viewBox="0 0 ${W} ${H}" style="width:${W}px;min-width:100%" xmlns="http://www.w3.org/2000/svg">
<defs>
<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#cdc4b8"/></marker>
<marker id="arrH" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#103f4c"/></marker>
</defs>${colbg}${edges}${labels}${nodes}${footer}</svg>`;
}
/* ── Interações do grafo: arrastar e soltar entre colunas, edição por
      botão direito e Esc para limpar o foco. Toda movimentação passa por
      saveAndRender(), repercutindo automaticamente nas abas PPC e Dashboard. ── */
function moveCourseAnywhere(cid,target){
  const disc=findCourse(cid);if(!disc)return;
  const fromP=findPeriodOf(cid);
  const fromBank=!fromP&&S.electiveBank.some(c=>c.id===cid);
  if(target==='_bank'){
    if(fromBank)return;
    if(fromP)fromP.courses=fromP.courses.filter(c=>c.id!==cid);
    S.electiveBank.push(disc);
    saveAndRender();toast(`"${disc.name}" movida para o Banco.`);
    return;
  }
  const toP=findPeriod(target);if(!toP)return;
  if(fromP&&fromP.id===toP.id)return;
  const toPi=S.periods.indexOf(toP);
  const viols=(disc.prerequisites||[]).filter(prid=>{
    const rp=S.periods.find(p=>p.courses.some(c=>c.id===prid));
    return rp&&S.periods.indexOf(rp)>=toPi;
  });
  if(viols.length&&!confirm('⚠ Pré-requisito(s) em conflito com o período de destino. Mover mesmo assim?'))return;
  if(fromP)fromP.courses=fromP.courses.filter(c=>c.id!==cid);
  else S.electiveBank=S.electiveBank.filter(c=>c.id!==cid);
  toP.courses.push(disc);
  saveAndRender();toast(`"${disc.name}" movida para o ${toP.number}º Período.`);
}
let _gDrag=null,_gSquelch=false;
function _gColFromEvent(e,d){
  const L=window._gLayout;if(!L)return -1;
  const svgX=(e.clientX-d.rect.left)*d.scale;
  const i=Math.floor((svgX-L.leftPad+L.colGap/2)/(L.nodeW+L.colGap));
  return Math.max(0,Math.min(L.nCols-1,i));
}
function _gHighlight(i){
  document.querySelectorAll('[id^="gcolbg_"]').forEach(r=>r.setAttribute('fill','transparent'));
  if(i>=0){const r=document.getElementById('gcolbg_'+i);if(r)r.setAttribute('fill','rgba(16,63,76,.08)');}
}
document.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  const g=e.target.closest('#gWrap [data-gnode]');if(!g)return;
  const svg=g.ownerSVGElement;if(!svg)return;
  const rect=svg.getBoundingClientRect(),vb=svg.viewBox.baseVal;
  _gDrag={id:g.dataset.gnode,el:g,rect,scale:vb.width/rect.width,sx:e.clientX,sy:e.clientY,moved:false};
});
document.addEventListener('pointermove',e=>{
  if(!_gDrag)return;
  const dx=e.clientX-_gDrag.sx,dy=e.clientY-_gDrag.sy;
  if(!_gDrag.moved){
    if(Math.hypot(dx,dy)<6)return;
    _gDrag.moved=true;
  }
  e.preventDefault();
  _gDrag.el.setAttribute('transform',`translate(${(dx*_gDrag.scale).toFixed(1)},${(dy*_gDrag.scale).toFixed(1)})`);
  _gHighlight(_gColFromEvent(e,_gDrag));
});
document.addEventListener('pointerup',e=>{
  if(!_gDrag)return;
  const d=_gDrag;_gDrag=null;
  _gHighlight(-1);
  if(!d.moved)return; /* clique simples → foco, tratado no handler de clique */
  _gSquelch=true;setTimeout(()=>{_gSquelch=false;},60);
  d.el.removeAttribute('transform');
  const L=window._gLayout;if(!L)return;
  const i=_gColFromEvent(e,d);if(i<0)return;
  const target=i<L.periodIds.length?L.periodIds[i]:'_bank';
  moveCourseAnywhere(d.id,target);
});
document.addEventListener('contextmenu',e=>{
  const g=e.target.closest('#gWrap [data-gnode]');if(!g)return;
  e.preventDefault();
  openDiscModal(g.dataset.gnode,findPeriodOf(g.dataset.gnode)?.id||'_bank');
});
function buildGraphPanel(){
  const byId={};allCourses().forEach(c=>byId[c.id]=c);
  const perOf=c=>findPeriodOf(c.id)?.number??99; /* banco ordena por último */
  const perLbl=c=>{const p=findPeriodOf(c.id);return p?`${p.number}º`:'Banco';};
  if(G.trail){
    const t=S.trails.find(x=>x.id===G.trail);
    if(t){
      const its=t.items.map(it=>({c:findCourse(it.courseId),per:it.period})).filter(x=>x.c);
      const ch=its.reduce((s,x)=>s+n(x.c.totalHours),0);
      const min=n(S.course.electiveTargetHours);
      return`<div class="gp-h">🧭 Trilha formativa: ${esc(t.name)} <span style="color:var(--muted);font-weight:400">· obrigatórias do curso + ${its.length} eletiva${its.length===1?'':'s'}/optativa${its.length===1?'':'s'} sugerida${its.length===1?'':'s'}</span></div>
${t.desc?`<p style="margin-bottom:10px;color:var(--sub)">${esc(t.desc)}</p>`:''}
<div class="gp-lbl">Eletivas/optativas sugeridas · ${fmt(ch)}h ${ch>=min?'· ✓ atinge a':'· ▼ abaixo da'} CH mínima de ${fmt(min)}h</div>
<ul class="gp-chain">${its.length?its.sort((a,b)=>a.per-b.per||a.c.name.localeCompare(b.c.name,'pt-BR')).map(x=>`<li><strong>${x.per}º período (sugestão)</strong> · ${esc(x.c.name)} <span style="color:var(--faint)">(${x.c.totalHours}h · ${esc(x.c.type)}${findPeriodOf(x.c.id)?'':' · Banco'})</span></li>`).join(''):'<li><em>Nenhuma eletiva incluída nesta trilha ainda · cadastre na aba Trilhas Formativas.</em></li>'}</ul>
<p style="font-size:12px;color:var(--faint);margin-top:8px">Nós tracejados no grafo são eletivas do banco posicionadas no período sugerido pela trilha. O estudante pode combinar trilhas livremente.</p>`;
    }
  }
  if(G.disc&&byId[G.disc]){
    const d=byId[G.disc];
    const anc=[...ancestorsOf(G.disc,byId)].map(id=>byId[id]).filter(Boolean)
      .sort((a,b)=>perOf(a)-perOf(b)||a.name.localeCompare(b.name,'pt-BR'));
    const fim=(d.competencies||[]).map(code=>{
      const l=(d.compLevels||{})[code]||1;
      return`<span class="b b-comp l${l}" title="${esc(COMP_INDEX[code]?.text||'')}">${code}<small>·${BLOOM[l].tag}</small></span>`;
    }).join(' ')||'<em style="color:var(--faint)">nenhuma atribuída</em>';
    const meio=(d.meio||[]).map(code=>`<span class="b b-meio" title="${esc(MEIO_INDEX[code]?.text||'')}">${code}</span>`).join(' ')||'<em style="color:var(--faint)">nenhuma atribuída</em>';
    const chain=anc.length?anc.map(c=>`<li><strong>${perLbl(c)}</strong> · ${esc(c.name)} <span style="color:var(--faint)">(${c.totalHours}h${(c.competencies||[]).length?` · 🎯 ${c.competencies.map(k=>k+'·'+BLOOM[(c.compLevels||{})[k]||1].tag).join(' ')}`:''}${(c.meio||[]).length?` · 📚 ${c.meio.join(' ')}`:''})</span></li>`).join(''):'<li><em>Sem pré-requisitos · disciplina de entrada no currículo.</em></li>';
    return`<div class="gp-h">📍 ${esc(d.name)} <span style="color:var(--muted);font-weight:400">· ${findPeriodOf(d.id)?perLbl(d)+' período':'Banco de eletivas/optativas'} · ${d.totalHours}h · ${esc(d.type)}${d.axis?` · ${esc(AX_SHORT[d.axis])}`:''}</span></div>
<div class="gp-grid">
  <div><div class="gp-lbl">🎯 Atividades-fim desenvolvidas (Art. 5º)</div><div class="comp-chips" style="margin:0">${fim}</div></div>
  <div><div class="gp-lbl">📚 Atividades-meio (Art. 6º)</div><div class="comp-chips" style="margin:0">${meio}</div></div>
</div>
<div class="gp-lbl" style="margin-top:12px">🌿 Caminho formativo até aqui · ${anc.length} disciplina${anc.length===1?'':'s'} na cadeia de pré-requisitos</div>
<ul class="gp-chain">${chain}</ul>`;
  }
  if(G.comp&&COMP_INDEX[G.comp]){
    const cov=compCoverage();
    const e=cov[G.comp]||[];
    const byLvl=[1,2,3].map(l=>{
      const ds=e.filter(x=>x.lvl===l).sort((a,b)=>perOf(a.c)-perOf(b.c));
      return`<div><div class="gp-lbl" style="color:${BLOOM_CLR[l]}">${BLOOM[l].tag} ${BLOOM[l].nome} <small style="text-transform:none;letter-spacing:0">(${BLOOM[l].desc})</small></div>${ds.length?ds.map(x=>`<div>• ${esc(x.c.name)} <span style="color:var(--faint)">(${perLbl(x.c)})</span></div>`).join(''):'<div style="color:var(--faint)"><em>nenhuma disciplina neste nível</em></div>'}</div>`;
    }).join('');
    return`<div class="gp-h">🎯 ${G.comp} · ${esc(COMP_INDEX[G.comp].text)} <span style="color:var(--muted);font-weight:400">· atividade-fim · ${esc(AX_SHORT[COMP_INDEX[G.comp].axis]||'')}</span></div>
<div class="gp-grid g3">${byLvl}</div>
${e.length&&!e.some(x=>x.lvl===3)?'<p style="color:var(--warn);font-size:12.5px;margin-top:8px">◐ Progressão incompleta: a competência não atinge N3 Dominar em nenhuma disciplina.</p>':''}
${!e.length?'<p style="color:var(--err);font-size:12.5px;margin-top:8px">○ Competência órfã no PPC atual.</p>':''}`;
  }
  if(G.meio&&MEIO_INDEX[G.meio]){
    const mcov=meioCoverage();
    const ds=(mcov[G.meio]||[]).slice().sort((a,b)=>perOf(a)-perOf(b));
    return`<div class="gp-h">📚 ${G.meio} · ${esc(MEIO_INDEX[G.meio].text)} <span style="color:var(--muted);font-weight:400">· atividade-meio (Art. 6º)</span></div>
${ds.length?ds.map(c=>`<div>• ${esc(c.name)} <span style="color:var(--faint)">(${perLbl(c)} · ${c.totalHours}h)</span></div>`).join(''):'<p style="color:var(--err);font-size:12.5px">○ Área órfã no PPC atual.</p>'}`;
  }
  return`<div style="color:var(--faint);font-size:13px">Clique em uma disciplina no grafo, ou foque uma atividade-fim / atividade-meio acima, para destacar o caminho formativo correspondente.</div>`;
}

/* ═══════════ PIE CHART ══════════════════════════════════════ */
function buildPie(base){
  const sz=170,cx=sz/2,cy=sz/2,r=68,ri=42;
  const slices=AXES.map(ax=>({ch:axisTotal(ax),c:AX_COL[ax]})).filter(s=>s.ch>0);
  const total=sum(slices.map(s=>s.ch));
  if(!total)return`<svg width="${sz}" height="${sz}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--bd)"/><circle cx="${cx}" cy="${cy}" r="${ri}" fill="var(--sf)"/><text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle" font-size="13" fill="var(--faint)">Sem dados</text></svg>`;
  let angle=-Math.PI/2,paths='';
  slices.forEach(s=>{
    const frac=s.ch/total,a=frac*Math.PI*2;
    if(a<0.002)return;
    if(Math.abs(a-Math.PI*2)<0.002){paths+=`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${s.c}"/>`;return;}
    const x1=cx+r*Math.cos(angle),y1=cy+r*Math.sin(angle);
    const x2=cx+r*Math.cos(angle+a),y2=cy+r*Math.sin(angle+a);
    paths+=`<path d="M${cx},${cy}L${x1.toFixed(2)},${y1.toFixed(2)}A${r},${r} 0 ${a>Math.PI?1:0},1 ${x2.toFixed(2)},${y2.toFixed(2)}Z" fill="${s.c}" stroke="var(--sf)" stroke-width="2.5"/>`;
    angle+=a;
  });
  return`<svg width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}">${paths}<circle cx="${cx}" cy="${cy}" r="${ri}" fill="var(--sf)"/><text x="${cx}" y="${cy-6}" text-anchor="middle" font-size="10" fill="var(--muted)" font-weight="600" font-family="Inter">base DCN</text><text x="${cx}" y="${cy+10}" text-anchor="middle" font-family="Instrument Serif" font-size="14" fill="var(--sub)" font-weight="500">${fmt(total)}h</text></svg>`;
}

/* ═══════════ BAR CHART ═══════════════════════════════════════ */
function buildBars(){
  const periods=S.periods.sort((a,b)=>a.number-b.number);
  if(!periods.length)return`<p style="color:var(--faint);font-size:14px;padding:16px 0">Nenhum período cadastrado.</p>`;
  const W=800,H=220,pL=38,pR=14,pT=16,pB=38,bH=H-pT-pB;
  const bStep=(W-pL-pR)/periods.length,bW=Math.min(46,bStep*.55);
  let svg='',grid='',xLbls='';
  [0,25,50,75,100].forEach(pct=>{
    const y=pT+bH*(1-pct/100);
    grid+=`<line x1="${pL}" y1="${y.toFixed(1)}" x2="${W-pR}" y2="${y.toFixed(1)}" stroke="var(--bd)" stroke-width="${pct===0?1.5:1}" stroke-dasharray="${pct>0?'4,4':''}"/>`;
    grid+=`<text x="${pL-5}" y="${y.toFixed(1)}" text-anchor="end" dominant-baseline="middle" font-size="9" fill="var(--faint)" font-family="'JetBrains Mono',monospace">${pct}%</text>`;
  });
  /* DCN target lines */
  [[50,AX_COL['Cuidado em Saúde']],[40,AX_COL['Tecnologia e Inovação em Saúde']],[10,AX_COL['Gestão em Saúde']]].forEach(([pct,c])=>{
    const y=pT+bH*(1-pct/100);
    grid+=`<line x1="${pL}" y1="${y.toFixed(1)}" x2="${W-pR}" y2="${y.toFixed(1)}" stroke="${c}" stroke-width="1.5" stroke-dasharray="6,3" opacity=".4"/>`;
  });
  periods.forEach((p,i)=>{
    const base=axisBase_p(p);
    const x=pL+i*bStep+(bStep-bW)/2;
    xLbls+=`<text x="${(x+bW/2).toFixed(1)}" y="${H-pB+17}" text-anchor="middle" font-size="12" fill="var(--muted)" font-family="Inter">${p.number}º</text>`;
    if(!base){return;}
    const segs=[
      {p:axisTotal_p(p,'Cuidado em Saúde')/base*100,c:AX_COL['Cuidado em Saúde']},
      {p:axisTotal_p(p,'Tecnologia e Inovação em Saúde')/base*100,c:AX_COL['Tecnologia e Inovação em Saúde']},
      {p:axisTotal_p(p,'Gestão em Saúde')/base*100,c:AX_COL['Gestão em Saúde']},
    ].filter(s=>s.p>0.2);
    let y=pT;
    segs.forEach(s=>{
      const h=s.p/100*bH;
      svg+=`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bW}" height="${h.toFixed(1)}" fill="${s.c}" rx="2"/>`;
      if(h>18&&s.p>7)svg+=`<text x="${(x+bW/2).toFixed(1)}" y="${(y+h/2).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="9" fill="rgba(255,255,255,.9)" font-weight="600" font-family="Inter">${Math.round(s.p)}%</text>`;
      y+=h;
    });
  });
  return`<svg width="100%" viewBox="0 0 ${W} ${H}" style="height:${H}px;overflow:visible">${grid}${svg}${xLbls}</svg>`;
}

/* ═══════════ PERIOD ACTIONS ══════════════════════════════════ */
function onPtgt(pid,val){const p=findPeriod(pid);if(p){p.requiredTargetHours=Math.max(0,n(val));saveAndRender();}}
function onPtNA(pid,checked){
  const p=findPeriod(pid);if(!p)return;
  p.requiredTargetApplies=!checked;
  const inp=document.getElementById(`ptgt_${pid}`);if(inp)inp.disabled=checked;
  saveAndRender();
}
function addPeriod(){const p=makePeriod(S.periods.length+1);S.periods.push(p);saveAndRender();toast('Período adicionado.');}
function removePeriod(pid){
  const p=findPeriod(pid);if(!p)return;
  if(!confirm(p.courses.length?`Excluir "${p.number}º Período" e ${p.courses.length} disciplina(s)?`:`Excluir "${p.number}º Período"?`))return;
  const rmIds=p.courses.map(c=>c.id);
  const removedNumber=p.number;
  removeCoursesEverywhere(rmIds);
  S.periods=S.periods.filter(x=>x.id!==pid);
  S.periods.forEach((p,i)=>p.number=i+1);
  const maxSuggestedPeriod=Math.max(1,S.periods.length);
  S.trails.forEach(t=>t.items.forEach(it=>{
    const suggested=Math.max(1,Math.round(n(it.period))||1);
    it.period=Math.min(maxSuggestedPeriod,suggested>removedNumber?suggested-1:suggested);
  }));
  saveAndRender();toast('Período excluído.');
}
function movePeriod(pid,dir){
  const i=S.periods.findIndex(p=>p.id===pid);if(i<0)return;
  const j=i+dir;if(j<0||j>=S.periods.length)return;
  [S.periods[i],S.periods[j]]=[S.periods[j],S.periods[i]];
  S.periods.forEach((p,k)=>p.number=k+1);
  saveAndRender();
}
function moveCourse(cid,toPid){
  const fromP=findPeriodOf(cid);if(!fromP||fromP.id===toPid)return;
  const toP=findPeriod(toPid);if(!toP)return;
  const toPi=S.periods.indexOf(toP);
  const disc=fromP.courses.find(c=>c.id===cid);if(!disc)return;
  const viols=disc.prerequisites.filter(prid=>{const rp=S.periods.find(p=>p.courses.some(c=>c.id===prid));return rp&&S.periods.indexOf(rp)>=toPi;});
  if(viols.length&&!confirm('⚠ Pré-requisito(s) em conflito com destino. Mover mesmo assim?'))return;
  fromP.courses=fromP.courses.filter(c=>c.id!==cid);
  toP.courses.push(disc);
  saveAndRender();toast(`Movida para ${toP.number}º Período.`);
}

/* ═══════════ DISC MODAL ══════════════════════════════════════ */
function openDiscModal(courseId,periodId){
  const isNew=!courseId;
  const d=courseId?findCourse(courseId):makeCourse('',0,0,0,periodId==='_bank'?'Eletiva':'Obrigatória','');
  M={disc:{...d},pid:periodId,pqWork:[...(d.prerequisites||[])],compWork:[...(d.competencies||[])],compLv:{...(d.compLevels||{})},meioWork:[...(d.meio||[])],pendWork:(d.pendencias||[]).map(p=>({...p})),isNew};
  document.getElementById('discModalTitle').textContent=isNew?'Nova Disciplina':'Editar Disciplina';
  buildModalBody();
  document.getElementById('discModal').classList.add('on');
}
function buildModalBody(){
  const d=M.disc,pid=M.pid;
  const noAxis=NO_AXIS.has(d.type);
  const axisOpts=`<option value="">Sem eixo</option>`+AXES.map(ax=>`<option value="${esc(ax)}"${d.axis===ax?' selected':''}>${esc(ax)}</option>`).join('');
  const pOpts=S.periods.map(p=>`<option value="${p.id}"${p.id===pid?' selected':''}>${p.number}º Período</option>`).join('');
  const bankOpt=`<option value="_bank"${'_bank'===pid?' selected':''}>Banco de Eletivas</option>`;
  document.getElementById('discModalBody').innerHTML=`
<div class="fld mfull"><label class="flbl" for="mName">Nome da Disciplina *</label><input class="fi" id="mName" value="${esc(d.name)}" placeholder="Ex: Farmacologia I" autofocus></div>
<div class="mg3">
  <div class="fld"><label class="flbl" for="mTeo">CH Teórica (h)</label><input class="fi" type="number" id="mTeo" min="0" step="15" value="${d.theoryHours}" oninput="mCalc()"></div>
  <div class="fld"><label class="flbl" for="mPra">CH Prática (h)</label><input class="fi" type="number" id="mPra" min="0" step="15" value="${d.practiceHours}" oninput="mCalc()"></div>
  <div class="fld"><label class="flbl" for="mTot">CH Total (h)</label><input class="fi" type="number" id="mTot" min="0" step="any" value="${d.totalHours}" ${n(d.theoryHours)+n(d.practiceHours)>0?'readonly':''} aria-describedby="mTotHint"></div>
</div>
<div class="fhint" id="mTotHint" style="margin-top:-6px">A CH total é a soma de teórica e prática. Para estágio, ACEx e atividades complementares sem essa divisão, deixe teórica e prática em 0 e digite a CH total.</div>
<div class="mg2">
  <div class="fld"><label class="flbl" for="mType">Tipo *</label><select class="fs" id="mType" onchange="mTypeChg()">${opts(TYPES,d.type)}</select></div>
  <div class="fld">
    <label class="flbl" for="mAxis">Eixo <span id="mAxisNote" style="font-size:11px;color:var(--faint);font-weight:400;text-transform:none">${noAxis?'(N/A para este tipo)':''}</span></label>
    <select class="fs" id="mAxis" ${noAxis?'disabled':''} onchange="renderCompPicker()">${axisOpts}</select>
    <div class="fhint" id="mAxisHint">${d.type==='Estágio'?'O estágio fica fora dos eixos 50/40/10 (Art. 7º, § 2º) e segue regra própria: 60/30/10 por cenário de prática (Art. 8º, § 3º). Informe o cenário abaixo.':noAxis?'ACEx e atividades complementares não pertencem a eixos (Art. 7º, § 2º).':'Eletivas e Optativas podem ficar sem eixo.'}</div>
  </div>
</div>
${pid?`<div class="fld"><label class="flbl" for="mPeriod">Período / Banco</label><select class="fs" id="mPeriod">${pOpts}${bankOpt}</select><div class="fhint">O banco reúne eletivas e optativas ofertadas sem período fixo (flexibilização curricular, Art. 12, § 6º, IV).</div></div>`:''}
<div class="fld" id="mScenWrap" ${d.type==='Estágio'?'':'hidden'}><label class="flbl" for="mScen">Cenário de prática do estágio <button type="button" class="info-btn" onclick="showHelp(this,'cenario')" aria-label="Ajuda sobre cenários do estágio">ⓘ</button></label><select class="fs" id="mScen"><option value="">Não informado</option>${Object.entries(SCENARIOS).map(([k,v])=>`<option value="${k}"${d.scenario===k?' selected':''}>${esc(v.label)} (${v.pct}%)</option>`).join('')}</select><div class="fhint">Art. 8º, § 3º: 60% fármacos, cosméticos, medicamentos e AF · 30% análises clínicas, genéticas, toxicológicas e alimentos · 10% especificidades institucionais e regionais.</div></div>
<div class="msep"></div>
<div>
  <div class="pq-ttl">📚 Atividades-Meio · Áreas de Conhecimento · Art. 6º, caput e incisos I a IV <small id="mMeioCountAM"></small></div>
  <div id="mMeioBoxAM" class="comp-box"></div>
</div>
<div>
  <div class="pq-ttl">⚗️ Atividades-Meio · Ciências Farmacêuticas · Art. 6º, inciso V (alíneas "a" a "o") <small id="mMeioCountCF"></small></div>
  <div id="mMeioBoxCF" class="comp-box"></div>
</div>
<div class="msep"></div>
<div>
  <div class="pq-ttl">🎯 Atividades-Fim · Competências do Eixo (Art. 5º) <small id="mCompCount"></small></div>
  <div id="mCompBox" class="comp-box"></div>
</div>
<div class="msep"></div>
<div>
  <div class="pq-ttl">🔗 Pré-Requisitos <small> -  devem estar em período anterior</small></div>
  <div class="pq-chips" id="mPQChips"></div>
  <div class="pq-add">
    <select class="fs" id="mPQPick"><option value="">Selecionar disciplina…</option></select>
    <button type="button" class="btn btn-sm" onclick="mAddPQ()">+ Adicionar</button>
  </div>
</div>
<div class="msep"></div>
<div class="fld"><label class="flbl" for="mNotes">Ementa <span style="font-weight:400;text-transform:none;letter-spacing:0">(opcional)</span></label><textarea class="fta" id="mNotes" placeholder="Ementa da disciplina…">${esc(d.notes||'')}</textarea></div>
<div class="fld"><label class="flbl" for="mConteudo">Conteúdo Programático <span style="font-weight:400;text-transform:none;letter-spacing:0">(opcional)</span></label><textarea class="fta" id="mConteudo" placeholder="Conteúdo programático da disciplina…">${esc(d.conteudo||'')}</textarea></div>
<div class="msep"></div>
<div>
  <div class="pq-ttl">⚠️ Pendências relativas a esta disciplina <small id="mPendCount"></small></div>
  <div class="pend-list" id="mPendList"></div>
  <div class="pq-add">
    <label class="sr-only" for="mPendNew">Nova pendência</label><input class="fi" id="mPendNew" placeholder="Descreva a pendência a resolver…" onkeydown="if(event.key==='Enter'){event.preventDefault();mAddPend();}">
    <button type="button" class="btn btn-sm" onclick="mAddPend()">+ Registrar</button>
  </div>
  <div class="fhint">Cada pendência recebe automaticamente a data e a hora do registro e aparece na aba “Pendências”.</div>
</div>`;
  renderPQChips();populatePQPicker();renderCompPicker();renderMeioPicker();renderPendWork();
}
/* ── Pendências (dentro do modal) ── */
function renderPendWork(){
  const box=document.getElementById('mPendList'),cnt=document.getElementById('mPendCount');
  if(!box)return;
  box.innerHTML=M.pendWork.length
    ?M.pendWork.map(p=>`<div class="pend-item"><span class="pend-ts">🕒 ${fmtDateTime(p.ts)}</span><span class="pend-txt">${esc(p.text)}</span><button type="button" class="pq-rm" title="Resolver / remover pendência" onclick="mRmPend('${p.id}')">×</button></div>`).join('')
    :`<div class="pend-empty">Sem pendências registradas para esta disciplina.</div>`;
  if(cnt)cnt.textContent=M.pendWork.length?` -  ${M.pendWork.length} registrada(s)`:'';
}
function mAddPend(){
  const inp=document.getElementById('mPendNew');
  const v=(inp?.value||'').trim();
  if(!v){toast('Descreva a pendência antes de registrar.','warn');return;}
  M.pendWork.push({id:uid(),text:v,ts:new Date().toISOString()});
  if(inp)inp.value='';
  renderPendWork();
}
function mRmPend(id){M.pendWork=M.pendWork.filter(p=>p.id!==id);renderPendWork();}
function fmtDateTime(iso){
  const d=new Date(iso);
  if(isNaN(d))return String(iso||'');
  return d.toLocaleDateString('pt-BR')+' '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
}
function mCalc(){
  const t=Math.max(0,n(document.getElementById('mTeo').value)),p=Math.max(0,n(document.getElementById('mPra').value));
  const tot=document.getElementById('mTot');if(!tot)return;
  if(t+p>0){tot.value=t+p;tot.readOnly=true;}else{tot.readOnly=false;}
}
function mTypeChg(){
  const type=document.getElementById('mType').value,noAxis=NO_AXIS.has(type);
  const sel=document.getElementById('mAxis'),note=document.getElementById('mAxisNote'),hint=document.getElementById('mAxisHint');
  sel.disabled=noAxis;
  if(noAxis){sel.value='';note.textContent='(N/A para este tipo)';hint.textContent=type==='Estágio'?'O estágio fica fora dos eixos 50/40/10 (Art. 7º, § 2º) e segue regra própria: 60/30/10 por cenário de prática (Art. 8º, § 3º). Informe o cenário abaixo.':'ACEx e atividades complementares não pertencem a eixos (Art. 7º, § 2º).';}
  else{note.textContent='';hint.textContent='Eletivas e Optativas podem ficar sem eixo.';}
  const sw=document.getElementById('mScenWrap');if(sw)sw.hidden=type!=='Estágio';
  renderCompPicker();
}
/* ── Seletor de atividades-fim (restrito ao eixo da disciplina) ── */
function renderCompPicker(){
  const box=document.getElementById('mCompBox'),cnt=document.getElementById('mCompCount');
  if(!box)return;
  const type=document.getElementById('mType')?.value||M.disc?.type||'';
  const ax=NO_AXIS.has(type)?'':(document.getElementById('mAxis')?.value||'');
  if(!ax||!COMPETENCIES[ax]){
    if(M.compWork.length){M.compWork=[];M.compLv={};toast('Competências-fim removidas: a disciplina ficou sem eixo.','warn');}
    box.innerHTML=`<div class="comp-empty">${NO_AXIS.has(type)?'Este tipo de componente não pertence a eixos de formação · sem atividades-fim atribuíveis.':'Selecione um <strong>eixo</strong> acima para listar as atividades-fim (competências) deste eixo.'}</div>`;
    if(cnt)cnt.textContent='';
    return;
  }
  const before=M.compWork.length;
  M.compWork=M.compWork.filter(c=>COMP_INDEX[c]?.axis===ax);
  if(M.compWork.length<before)toast('Competências de outro eixo foram removidas · cada disciplina só recebe atividades-fim do próprio eixo.','warn');
  const def=COMPETENCIES[ax];
  box.innerHTML=`<div class="comp-hint">Marque as <strong>atividades-fim</strong> do eixo <strong>${esc(AX_SHORT[ax])}</strong> desenvolvidas por esta disciplina e defina o nível Bloom de cada uma:<br><span style="font-size:11.5px">N1 Conhecer (lembrar/compreender) · N2 Aplicar (aplicar/analisar) · N3 Dominar (avaliar/criar)</span></div>`+
    def.groups.map(g=>`<div class="comp-group"><div class="comp-group-h">${esc(g.label)}</div>`+
      g.items.map(it=>{
        if(it.subs)return`<div class="comp-mother"><span class="comp-code">${it.code}</span><span class="comp-txt">${esc(it.text)} <small>(${esc(it.ref)})</small></span></div>`+it.subs.map(s=>compRow(s,true)).join('');
        return compRow(it,false);
      }).join('')+`</div>`).join('');
  updCompCount();
}
function compRow(it,indent){
  const on=M.compWork.includes(it.code);
  const lv=M.compLv[it.code]||1;
  const lvl=on?`<span class="lvl-pick">${[1,2,3].map(l=>
    `<button type="button" class="lvl${lv===l?' on l'+l:''}" title="${BLOOM[l].nome} · ${BLOOM[l].desc}" onclick="event.preventDefault();event.stopPropagation();mSetLevel('${it.code}',${l})">${BLOOM[l].tag}</button>`).join('')}</span>`:'';
  return`<label class="comp-item${indent?' sub':''}"><input type="checkbox" ${on?'checked':''} onchange="mToggleComp('${it.code}',this.checked)"><span class="comp-code">${it.code}</span><span class="comp-txt">${esc(it.text)}${it.ref&&!indent?` <small style="color:var(--faint)">(${esc(it.ref)})</small>`:''}</span>${lvl}</label>`;
}
function mToggleComp(code,on){
  if(on){if(!M.compWork.includes(code))M.compWork.push(code);if(!M.compLv[code])M.compLv[code]=1;}
  else{M.compWork=M.compWork.filter(c=>c!==code);delete M.compLv[code];}
  renderCompPicker();
}
function mSetLevel(code,lvl){
  M.compLv[code]=lvl;
  renderCompPicker();
}
function updCompCount(){
  const el=document.getElementById('mCompCount');
  if(el)el.textContent=M.compWork.length?` -  ${M.compWork.length} atribuída(s)`:' -  nenhuma atribuída';
}
/* ── Seletores de atividades-meio (Art. 6º · sem restrição de eixo),
      um box por família, espelhando o dashboard ── */
function renderMeioPicker(){
  const hints={
    AM:'Marque as <strong>áreas de conhecimento de base</strong> (humanas, exatas, biológicas, saúde e transversais do caput) que esta disciplina desenvolve. Independem do eixo.',
    CF:'Marque os conteúdos de <strong>Ciências Farmacêuticas</strong> desta disciplina. Qualquer código CF a inclui no indicador de CF ≥50% da CH (Art. 7º, § 3º).'
  };
  MEIO_FAMILIES.forEach(f=>{
    const box=document.getElementById('mMeioBox'+f.key);if(!box)return;
    box.innerHTML=`<div class="comp-hint">${hints[f.key]||''}</div>`+
      f.items.map(it=>{
        if(it.subs)return`<div class="comp-mother"><span class="comp-code meio">${it.code}</span><span class="comp-txt">${esc(it.text)}${it.ref?` <small>(${esc(it.ref)})</small>`:''}</span></div>`+it.subs.map(s=>meioRow(s,true)).join('');
        return meioRow(it,false);
      }).join('');
  });
  updMeioCount();
}
function meioRow(it,indent){
  const on=M.meioWork.includes(it.code);
  return`<label class="comp-item${indent?' sub':''}"><input type="checkbox" ${on?'checked':''} onchange="mToggleMeio('${it.code}',this.checked)"><span class="comp-code meio">${it.code}</span><span class="comp-txt">${esc(it.text)}${it.ref&&!indent?` <small style="color:var(--faint)">(${esc(it.ref)})</small>`:''}</span></label>`;
}
function mToggleMeio(code,on){
  if(on){if(!M.meioWork.includes(code))M.meioWork.push(code);}
  else M.meioWork=M.meioWork.filter(c=>c!==code);
  updMeioCount();
}
function updMeioCount(){
  MEIO_FAMILIES.forEach(f=>{
    const el=document.getElementById('mMeioCount'+f.key);if(!el)return;
    const k=M.meioWork.filter(c=>MEIO_INDEX[c]?.family===f.key).length;
    el.textContent=k?` -  ${k} atribuída(s)`:' -  nenhuma atribuída';
  });
}
function renderPQChips(){
  const box=document.getElementById('mPQChips');if(!box)return;
  box.innerHTML=M.pqWork.map(prid=>{
    const prP=S.periods.find(p=>p.courses.some(c=>c.id===prid));
    const prD=findCourse(prid);
    if(!prD)return`<span class="pq-chip">[Removida]<button class="pq-rm" onclick="mRmPQ('${prid}')">×</button></span>`;
    const nm=prD.name.length>36?prD.name.slice(0,34)+'…':prD.name;
    return`<span class="pq-chip"><span class="pq-chip-per">${prP?prP.number+'º · ':''}</span><span class="pq-chip-nm">${esc(nm)}</span><button class="pq-rm" onclick="mRmPQ('${prid}')">×</button></span>`;
  }).join('');
}
function populatePQPicker(){
  const sel=document.getElementById('mPQPick');if(!sel)return;
  const excl=M.disc?.id;
  let html='<option value="">Selecionar disciplina…</option>';
  S.periods.forEach(p=>{
    const ds=p.courses.filter(c=>c.id!==excl&&!M.pqWork.includes(c.id)&&!(excl&&dependsOn(c.id,excl)));
    if(!ds.length)return;
    html+=`<optgroup label="${esc(p.number+'º Período')}">`;
    ds.forEach(d=>{html+=`<option value="${d.id}">${esc(d.name)} · ${d.totalHours}h</option>`;});
    html+=`</optgroup>`;
  });
  sel.innerHTML=html;
}
function mAddPQ(){const v=document.getElementById('mPQPick')?.value;if(v&&!M.pqWork.includes(v)){M.pqWork.push(v);renderPQChips();populatePQPicker();}}
function mRmPQ(id){M.pqWork=M.pqWork.filter(x=>x!==id);renderPQChips();populatePQPicker();}
function mSave(){
  const name=document.getElementById('mName')?.value.trim();if(!name){alert('Informe o nome da disciplina.');document.getElementById('mName')?.focus();return;}
  const type=document.getElementById('mType').value;
  const axis=NO_AXIS.has(type)?'':(document.getElementById('mAxis')?.value||'');
  const teo=Math.max(0,n(document.getElementById('mTeo').value));
  const pra=Math.max(0,n(document.getElementById('mPra').value));
  const tot=teo+pra>0?teo+pra:Math.max(0,n(document.getElementById('mTot')?.value));
  if(tot<=0&&!confirm('A carga horária total está zerada. Salvar mesmo assim?'))return;
  const scenario=type==='Estágio'?(document.getElementById('mScen')?.value||''):'';
  const notes=document.getElementById('mNotes')?.value||'';
  const conteudo=document.getElementById('mConteudo')?.value||'';
  const newPid=document.getElementById('mPeriod')?.value||M.pid;
  const competencies=axis?[...new Set(M.compWork.filter(c=>COMP_INDEX[c]?.axis===axis))].sort():[];
  const compLevels={};competencies.forEach(c=>{compLevels[c]=Math.min(3,Math.max(1,parseInt(M.compLv[c])||1));});
  const meio=[...new Set(M.meioWork.filter(c=>MEIO_INDEX[c]&&!MEIO_INDEX[c].hasSubs))].sort();
  const disc={...M.disc,name,type,axis,theoryHours:teo,practiceHours:pra,totalHours:tot,scenario:SCENARIOS[scenario]?scenario:'',notes,conteudo,pendencias:M.pendWork.map(p=>({...p})),prerequisites:[...M.pqWork],competencies,compLevels,meio};
  if(M.isNew){
    if(newPid==='_bank')S.electiveBank.push(disc);
    else{const p=findPeriod(newPid);if(!p){toast('Período de destino não encontrado.','warn');return;}p.courses.push(disc);}
    toast('Disciplina adicionada.');
  }else{
    const oldPid=M.pid;
    if(newPid!==oldPid){
      const np=newPid==='_bank'?null:findPeriod(newPid);
      if(newPid!=='_bank'&&!np){toast('Período de destino não encontrado.','warn');return;}
      if(np){
        const npi=S.periods.indexOf(np);
        const viols=disc.prerequisites.filter(prid=>{const rp=S.periods.find(p=>p.courses.some(c=>c.id===prid));return rp&&S.periods.indexOf(rp)>=npi;});
        /* Confirmar antes de retirar a disciplina da origem: cancelar não
           pode deixar o curso sem localização. */
        if(viols.length&&!confirm('⚠ Há pré-requisito no mesmo período ou em período posterior ao de destino. Mover mesmo assim?'))return;
      }
      if(oldPid==='_bank')S.electiveBank=S.electiveBank.filter(c=>c.id!==disc.id);
      else{const op=findPeriod(oldPid);if(op)op.courses=op.courses.filter(c=>c.id!==disc.id);}
      if(newPid==='_bank')S.electiveBank.push(disc);
      else np.courses.push(disc);
      toast('Disciplina movida.');
    }else{
      if(oldPid==='_bank'){const i=S.electiveBank.findIndex(c=>c.id===disc.id);if(i>=0)S.electiveBank[i]=disc;}
      else{const p=findPeriod(oldPid);if(p){const i=p.courses.findIndex(c=>c.id===disc.id);if(i>=0)p.courses[i]=disc;}}
      toast('Disciplina atualizada.');
    }
  }
  closeModal();saveAndRender();
}
function mDelete(){
  if(!M.disc||M.isNew){closeModal();return;}
  if(!confirm(`Excluir "${M.disc.name}"?`))return;
  const id=M.disc.id;
  removeCoursesEverywhere([id]);
  closeModal();saveAndRender();toast('Disciplina excluída.');
}
function closeModal(){document.getElementById('discModal').classList.remove('on');M={disc:null,pid:null,pqWork:[],compWork:[],compLv:{},meioWork:[],pendWork:[],isNew:false};}

/* ═══════════ ABA PENDÊNCIAS ═════════════════════════════════ */
function renderPend(){
  const root=document.getElementById('pendContent');if(!root||!S)return;
  const rows=[];
  const push=(c,loc)=>(c.pendencias||[]).forEach(p=>rows.push({c,loc,p}));
  S.periods.slice().sort((a,b)=>a.number-b.number).forEach(pp=>pp.courses.forEach(c=>push(c,`${pp.number}º Período`)));
  S.electiveBank.forEach(c=>push(c,'Banco'));
  rows.sort((a,b)=>String(b.p.ts).localeCompare(String(a.p.ts)));
  const body=rows.length
    ?`<div class="dt-wrap"><table class="dt"><thead><tr><th style="white-space:nowrap">Registrada em</th><th>Disciplina</th><th>Localização</th><th>Pendência</th><th class="r">Ações</th></tr></thead><tbody>`+
      rows.map(r=>`<tr>
<td style="white-space:nowrap;font-family:var(--mono);font-size:12.5px">🕒 ${fmtDateTime(r.p.ts)}</td>
<td><span class="dname" role="button" tabindex="0" data-pendopen="${r.c.id}" title="Abrir a disciplina" aria-label="Abrir ${esc(r.c.name)}">${esc(r.c.name)}</span></td>
<td style="white-space:nowrap">${esc(r.loc)}</td>
<td style="max-width:440px;line-height:1.55">${esc(r.p.text)}</td>
<td class="r"><button class="btn btn-xs" data-pendres="${r.c.id}" data-pendid="${r.p.id}" title="Marcar como resolvida (remove a pendência)">✓ Resolver</button></td>
</tr>`).join('')+`</tbody></table></div>`
    :`<div class="empty-p" style="padding:52px 20px;font-size:15px">✅ Sem pendências a serem resolvidas.</div>`;
root.innerHTML=`<div class="card">
  <div class="card-h"><h2>⚠️ Pendências a serem resolvidas <span style="font-weight:400;font-size:12px;color:var(--muted);text-transform:none">· registradas na edição de cada disciplina, com data e hora · ${rows.length} pendência${rows.length===1?'':'s'} em aberto</span></h2></div>
  ${body}
</div>`;
}

/* ═══════════ ABA TRILHAS FORMATIVAS ═════════════════════════ */
function renderTrails(){
  const root=document.getElementById('trailsContent');if(!root||!S)return;
  const t=targets();
  const allE=[...allPeriodCourses(),...S.electiveBank].filter(c=>c.type==='Eletiva'||c.type==='Optativa').sort(sortDiscs);
  const head=`<div class="card">
  <div class="card-h"><h2>🧭 Trilhas Formativas</h2>
    <button class="btn btn-sm btn-p" onclick="addTrail()">+ Nova trilha</button></div>
  <div style="padding:14px 22px;font-size:13.5px;color:var(--muted);line-height:1.65">
    A trilha formativa é composta por <strong>todas as disciplinas obrigatórias</strong> do curso mais um conjunto de
    <strong>eletivas/optativas sugeridas</strong>, com indicação do <strong>período recomendado</strong> para cursá-las.
    Podem existir quantas trilhas forem necessárias, e o estudante pode combiná-las livremente (n/n).
    CH mínima de eletivas/optativas para integralização: <strong>${fmt(t.ele)}h</strong>.
    As trilhas também podem ser visualizadas na aba <strong>Caminho Formativo</strong>.
  </div>
</div>`;
  if(!S.trails.length){
    root.innerHTML=head+`<div class="card"><div class="empty-p" style="padding:44px 20px">Nenhuma trilha formativa cadastrada ainda. Clique em <strong>“+ Nova trilha”</strong> para começar.</div></div>`;
    return;
  }
  const periods=S.periods.slice().sort((a,b)=>a.number-b.number);
  const perOpts=(sel)=>periods.length
    ?periods.map(p=>`<option value="${p.number}"${p.number===sel?' selected':''}>${p.number}º período</option>`).join('')
    :[1,2,3,4,5,6,7,8,9,10].map(v=>`<option value="${v}"${v===sel?' selected':''}>${v}º período</option>`).join('');
  const cards=S.trails.map((tr,ti)=>{
    const color=pClr(ti);
    const items=tr.items.map(it=>({it,c:findCourse(it.courseId)})).filter(x=>x.c);
    const ch=items.reduce((s,x)=>s+n(x.c.totalHours),0);
    const chOk=ch>=t.ele;
    const avail=allE.filter(c=>!tr.items.some(i=>i.courseId===c.id));
    const availOpts=avail.length
      ?'<option value="">Selecionar eletiva/optativa…</option>'+avail.map(c=>{
          const p=findPeriodOf(c.id);
          return`<option value="${c.id}">${esc(c.name)} · ${c.totalHours}h (${p?p.number+'º per.':'Banco'})</option>`;
        }).join('')
      :'<option value="">Nenhuma eletiva/optativa disponível…</option>';
    const itemRows=items.length
      ?`<table class="dt"><thead><tr><th>Eletiva / Optativa sugerida</th><th class="r">CH</th><th>Origem</th><th>Período sugerido</th><th class="r"></th></tr></thead><tbody>`+
        items.sort((a,b)=>a.it.period-b.it.period||a.c.name.localeCompare(b.c.name,'pt-BR')).map(x=>{
          const p=findPeriodOf(x.c.id);
          return`<tr>
<td><span class="dname" role="button" tabindex="0" data-pendopen="${x.c.id}" title="Abrir a disciplina" aria-label="Abrir ${esc(x.c.name)}">${esc(x.c.name)}</span></td>
<td class="r">${x.c.totalHours}h</td>
<td>${p?`<span class="b b-obr" style="font-size:11px">📌 ${p.number}º Período</span>`:'<span class="b b-na" style="font-size:11px">📦 Banco</span>'}</td>
<td><select class="fs" style="padding:5px 9px;font-size:13px;max-width:150px" onchange="trailItemPer('${tr.id}','${x.c.id}',this.value)">${perOpts(x.it.period)}</select></td>
<td class="r"><button class="btn btn-ico btn-g" style="color:var(--err)" title="Remover da trilha" onclick="trailRmItem('${tr.id}','${x.c.id}')">✕</button></td>
</tr>`;}).join('')+`</tbody></table>`
      :`<div class="empty-p">Nenhuma eletiva/optativa nesta trilha ainda. Adicione abaixo.</div>`;
    /* Caminho visual: obrigatórias por período + eletivas da trilha no período sugerido */
    const path=periods.length?`<div class="tpath">`+periods.map((p,pi)=>{
      const obr=p.courses.filter(c=>!['Eletiva','Optativa'].includes(c.type));
      const chObr=obr.reduce((s,c)=>s+n(c.totalHours),0);
      const eles=items.filter(x=>x.it.period===p.number);
      return`<div class="tp-col">
  <div class="tp-col-h"><span class="tp-num" style="background:${pClr(pi)}">${p.number}</span> ${p.number}º Período</div>
  ${obr.length?`<div class="tp-obr">${obr.length} disciplina${obr.length>1?'s':''} do núcleo comum · ${fmt(chObr)}h</div>`:`<div class="tp-obr" style="opacity:.6">Sem disciplinas do núcleo comum</div>`}
  ${eles.map(x=>`<div class="tp-ele" style="background:${color}" title="${esc(x.c.name)} · ${x.c.totalHours}h">🧭 ${esc(x.c.name)}<small>${x.c.totalHours}h · ${esc(x.c.type)}</small></div>`).join('')}
</div>`;}).join('')+`</div>`:'';
    return`<div class="card trail-card" style="--tc:${color}">
  <div class="card-h" style="gap:10px">
    <input class="trail-name" value="${esc(tr.name)}" onchange="trailField('${tr.id}','name',this.value)" title="Clique para renomear a trilha">
    <span class="b" style="background:${color}18;color:${color};border:1px solid ${color}40">${items.length} eletiva${items.length===1?'':'s'} · ${fmt(ch)}h</span>
    <span class="b ${chOk?'bk':'bw'}" title="Comparação com a CH mínima de eletivas/optativas p/ integralização">${chOk?'✓ Atinge':'▼ Abaixo de'} ${fmt(t.ele)}h mín.</span>
    <button class="btn btn-ico btn-g" style="color:var(--err)" title="Excluir trilha" onclick="delTrail('${tr.id}')">✕</button>
  </div>
  <div style="padding:12px 22px 4px">
    <input class="fi" style="font-size:13.5px" placeholder="Descrição da trilha (opcional) · ex.: perfil de egresso, área de atuação…" value="${esc(tr.desc||'')}" onchange="trailField('${tr.id}','desc',this.value)">
  </div>
  <div style="padding:12px 22px 16px;display:flex;gap:9px;flex-wrap:wrap;align-items:center">
    <select class="fs" id="tAdd_${tr.id}" style="flex:1;min-width:230px">${availOpts}</select>
    <select class="fs" id="tAddPer_${tr.id}" style="max-width:150px">${perOpts(1)}</select>
    <button class="btn btn-sm btn-p" onclick="trailAddItem('${tr.id}')">+ Incluir na trilha</button>
  </div>
  ${itemRows}
  ${path}
</div>`;
  }).join('');
  root.innerHTML=head+cards;
}
function addTrail(){
  S.trails.push({id:uid(),name:`Trilha ${S.trails.length+1}`,desc:'',items:[]});
  saveAndRender();toast('Trilha criada. Renomeie e inclua as eletivas sugeridas.');
}
function delTrail(id){
  const t=S.trails.find(x=>x.id===id);if(!t)return;
  if(!confirm(`Excluir a trilha "${t.name}"?\n\nAs disciplinas não são afetadas · apenas a trilha deixa de existir.`))return;
  S.trails=S.trails.filter(x=>x.id!==id);
  if(G.trail===id)G.trail='';
  saveAndRender();toast('Trilha excluída.');
}
function trailField(id,k,v){
  const t=S.trails.find(x=>x.id===id);if(!t)return;
  t[k]=String(v||'').trim()||(k==='name'?'Trilha':'');
  saveState();saveToFile();
  if(k==='name')render();
}
function trailAddItem(id){
  const t=S.trails.find(x=>x.id===id);if(!t)return;
  const cid=document.getElementById('tAdd_'+id)?.value;
  const per=n(document.getElementById('tAddPer_'+id)?.value)||1;
  if(!cid){toast('Selecione uma eletiva/optativa para incluir.','warn');return;}
  if(t.items.some(i=>i.courseId===cid))return;
  t.items.push({courseId:cid,period:per});
  saveAndRender();toast('Eletiva incluída na trilha.');
}
function trailRmItem(id,cid){
  const t=S.trails.find(x=>x.id===id);if(!t)return;
  t.items=t.items.filter(i=>i.courseId!==cid);
  saveAndRender();toast('Eletiva removida da trilha.');
}
function trailItemPer(id,cid,v){
  const t=S.trails.find(x=>x.id===id);if(!t)return;
  const it=t.items.find(i=>i.courseId===cid);if(!it)return;
  it.period=Math.max(1,n(v)||1);
  saveAndRender();
}

/* ═══════════ PAN · arrastar a tela para rolar ═══════════════
   Caminho Formativo (.gwrap) e caminhos visuais das trilhas
   (.tpath): clicar no fundo e arrastar rola horizontalmente
   (e verticalmente, via página), sem precisar da barra de rolagem. */
let _hPan=null;
document.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  const w=e.target.closest('.gwrap,.tpath');if(!w)return;
  if(e.target.closest('[data-gnode]'))return; /* nós têm o próprio drag */
  _hPan={w,sx:e.clientX,sy:e.clientY,sl:w.scrollLeft,wy:window.scrollY,moved:false};
});
document.addEventListener('pointermove',e=>{
  if(!_hPan)return;
  const dx=e.clientX-_hPan.sx,dy=e.clientY-_hPan.sy;
  if(!_hPan.moved&&Math.hypot(dx,dy)<5)return;
  _hPan.moved=true;
  e.preventDefault();
  _hPan.w.scrollLeft=_hPan.sl-dx;
  window.scrollTo(0,_hPan.wy-dy);
  _hPan.w.classList.add('panning');
});
['pointerup','pointercancel'].forEach(ev=>document.addEventListener(ev,()=>{
  if(_hPan){_hPan.w.classList.remove('panning');_hPan=null;}
}));

/* ═══════════ PRIMEIROS PASSOS (guia guiado) ═════════════════
   Abre automaticamente no primeiro PPC criado ou no PPC modelo, e pode
   ser reaberto em Ajuda › Primeiros passos. Cada etapa explica o que
   fazer e o porquê, citando a Res. CNE/CES nº 6/2017. */
const TOUR_KEY='dcnfarmacia_tour_visto';
const TUTORIAL_STEPS=[
{title:'👋 Bem-vindo ao DCN Farmácia',body:`
<p>Esta ferramenta ajuda o <strong>Núcleo Docente Estruturante (NDE)</strong> a adequar o Projeto Pedagógico do Curso (PPC) de Farmácia às <strong>Diretrizes Curriculares Nacionais</strong> instituídas pela <strong>Resolução CNE/CES nº 6/2017</strong>.</p>
<p>Você monta a matriz curricular (períodos e componentes) e o sistema verifica, em tempo real, as exigências da Resolução: carga horária, eixos, Ciências Farmacêuticas, estágio, atividades complementares e competências.</p>
<p class="tut-note">🔒 Seus dados ficam apenas neste navegador e nos arquivos que você baixar. Nada é enviado pela internet.</p>`},
{title:'⚙️ 1. Configure o curso',body:`
<p>Na aba <strong>PPC</strong>, abra <strong>Configurações do curso</strong> e informe as metas de carga horária. Os valores iniciais já seguem a Resolução:</p>
<ul>
<li><strong>4.000 h</strong> de CH total, a carga horária referencial do curso (Art. 7º, § 1º);</li>
<li><strong>Estágio</strong> com no mínimo <strong>20%</strong> da CH total (Art. 8º, § 3º);</li>
<li><strong>Atividades complementares</strong> obrigatórias, com no máximo <strong>3%</strong> (Art. 10, § 2º);</li>
<li><strong>Extensão (ACEx)</strong> com 10%, exigência de outra norma (Res. CNE/CES nº 7/2018);</li>
<li><strong>CH mínima de eletivas e optativas</strong>: o que o estudante precisa cursar para se formar (flexibilização curricular, Art. 12, § 6º, IV).</li>
</ul>`},
{title:'📋 2. Períodos, componentes e eixos',body:`
<p>Crie os períodos e, em cada um, os componentes curriculares. Para cada disciplina, escolha o <strong>tipo</strong> e o <strong>eixo de formação</strong>.</p>
<p><strong>Por que o eixo importa:</strong> a DCN organiza a formação em três eixos (Art. 5º) e exige que, excetuados o estágio e as atividades complementares, a CH se distribua em <strong>50% Cuidado em Saúde, 40% Tecnologia e Inovação em Saúde e 10% Gestão em Saúde</strong> (Art. 7º, § 2º). Cada disciplina entra no eixo que predomina nela.</p>
<p>Arraste uma linha para mudar a disciplina de período. Eletivas e optativas sem período fixo ficam no <strong>banco</strong>.</p>`},
{title:'🎯 3. Competências (atividades-fim)',body:`
<p>Dentro de cada disciplina, marque as <strong>competências do eixo</strong> que ela desenvolve, conforme o Art. 5º (§§ 2º, 4º e 6º), e o nível de domínio esperado:</p>
<ul><li><strong>N1 Conhecer</strong> (lembrar, compreender);</li><li><strong>N2 Aplicar</strong> (aplicar, analisar);</li><li><strong>N3 Dominar</strong> (avaliar, criar).</li></ul>
<p><strong>Por quê:</strong> o perfil do egresso (Art. 3º) só se cumpre se todas as competências forem desenvolvidas. O painel mostra competências <em>órfãs</em> (nenhuma disciplina as trabalha) e as que nunca chegam ao N3.</p>`},
{title:'📚 4. Áreas de conhecimento e Ciências Farmacêuticas',body:`
<p>Marque também as <strong>áreas de conhecimento</strong> (atividades-meio) de cada disciplina: ciências humanas e sociais, exatas, biológicas, da saúde e farmacêuticas (Art. 6º, parágrafo único).</p>
<p><strong>Por quê:</strong> a DCN exige que os conteúdos de <strong>Ciências Farmacêuticas</strong> (códigos CF, Art. 6º, V) somem <strong>no mínimo 50%</strong> da CH do curso, excluído o estágio (Art. 7º, § 3º). Uma disciplina entra nesse indicador quando tem pelo menos um código CF.</p>`},
{title:'🏥 5. Estágio curricular',body:`
<p>Cadastre o estágio como componente do tipo <strong>Estágio</strong> nos períodos em que ele acontece e indique o <strong>cenário de prática</strong>. A Resolução exige que o estágio:</p>
<ul>
<li>comece <strong>até o 3º semestre</strong>, em complexidade crescente (Art. 8º, § 2º);</li>
<li>some ao menos <strong>20% da CH total</strong> (Art. 8º, § 3º);</li>
<li>se distribua em <strong>60%</strong> fármacos, cosméticos, medicamentos e AF, <strong>30%</strong> análises clínicas, genéticas, toxicológicas e alimentos e <strong>10%</strong> especificidades institucionais e regionais (Art. 8º, § 3º);</li>
<li>inclua a <strong>Farmácia Universitária</strong> e cenários do <strong>SUS</strong> (Art. 8º, §§ 4º e 5º).</li>
</ul>`},
{title:'✅ 6. Painel DCN e relatório',body:`
<p>A aba <strong>Painel DCN</strong> reúne a verificação de conformidade: itens calculados automaticamente (com o artigo correspondente e o cálculo) e itens <strong>documentais</strong>, que o NDE marca quando regulamentos e convênios estiverem prontos.</p>
<p>A aba <strong>Relatório</strong> gera um documento para imprimir ou salvar em PDF, pronto para anexar à ata do NDE ou do Colegiado.</p>
<p>Use também o <strong>Caminho Formativo</strong> (grafo de pré-requisitos e competências) e as <strong>Trilhas Formativas</strong> (conjuntos de eletivas sugeridas).</p>`},
{title:'💾 7. Salvar e compartilhar',body:`
<p>O trabalho é salvo <strong>automaticamente neste navegador</strong>. Para guardar uma cópia ou enviar ao NDE, use <strong>Arquivo › Baixar arquivo do PPC</strong>: é uma planilha <strong>.csv</strong> que abre no Excel e que qualquer colega abre aqui em <strong>Arquivo › Abrir</strong>, mesmo depois de ajustada e salva no Excel.</p>
<p>No Chrome e no Edge, <strong>Arquivo › Salvar no computador</strong> mantém essa planilha sincronizada a cada alteração.</p>
<p>Este guia fica disponível em <strong>Ajuda › Primeiros passos</strong> e o texto completo da explicação está na aba <strong>Guia da DCN</strong>. Bom trabalho! 🎓</p>`}
];
let _tutIdx=0;
function openTutorial(){_tutIdx=0;_tutShow();document.getElementById('tutModal').classList.add('on');try{localStorage.setItem(TOUR_KEY,'1');}catch(_){}}
function closeTutorial(){document.getElementById('tutModal').classList.remove('on');}
function _tutShow(){
  const s=TUTORIAL_STEPS[_tutIdx];
  document.getElementById('tutTitle').textContent=s.title;
  document.getElementById('tutBody').innerHTML=s.body;
  document.getElementById('tutDots').innerHTML=TUTORIAL_STEPS.map((_,i)=>`<span class="tut-dot${i===_tutIdx?' on':''}"></span>`).join('')+`<span class="tut-count">${_tutIdx+1} de ${TUTORIAL_STEPS.length}</span>`;
  document.getElementById('tutPrev').disabled=_tutIdx===0;
  document.getElementById('tutNext').textContent=_tutIdx===TUTORIAL_STEPS.length-1?'Concluir ✓':'Próximo →';
}
function tutNav(d){
  const nx=_tutIdx+d;
  if(nx>=TUTORIAL_STEPS.length){closeTutorial();return;}
  if(nx<0)return;
  _tutIdx=nx;_tutShow();
}
function maybeTour(){let seen=null;try{seen=localStorage.getItem(TOUR_KEY);}catch(_){}if(!seen)openTutorial();}

/* ═══════════ AJUDA CONTEXTUAL (ⓘ) ═══════════════════════════ */
const HELP={
  total:`<h4>CH total do curso · Art. 7º, § 1º</h4><p>A DCN fixa <strong>4.000 horas</strong> como carga horária referencial do bacharelado em Farmácia. Ela é a base (100%) para os percentuais de estágio (20%), atividades complementares (3%) e extensão (10%).</p>`,
  required:`<h4>Meta de obrigatórias</h4><p>CH das disciplinas obrigatórias alocadas nos períodos. Não é fixada pela DCN; serve para conferir se a matriz fecha com a CH total.</p>`,
  elective:`<h4>CH mínima de eletivas e optativas</h4><p>Carga horária que o estudante precisa cursar em eletivas ou optativas para integralizar o curso. A oferta pode ser maior (banco), mas os cálculos de CH total usam <strong>este valor</strong>.</p><p>Fundamento: flexibilização curricular, Art. 12, § 6º, IV.</p>`,
  internship:`<h4>Estágio curricular · Art. 8º</h4><p>No mínimo <strong>20% da CH total</strong> (§ 3º), iniciado até o 3º semestre (§ 2º), em cenários do SUS (§ 4º), com Farmácia Universitária obrigatória (§ 5º) e até 10 estudantes por preceptor (§ 6º).</p>`,
  acex:`<h4>Atividades curriculares de extensão</h4><p>A curricularização da extensão é exigida pela <strong>Res. CNE/CES nº 7/2018</strong> (no mínimo 10% da CH), e não pela Res. nº 6/2017. O DCN Farmácia a acompanha por ser obrigatória a todos os cursos.</p>`,
  activities:`<h4>Atividades complementares · Art. 10</h4><p>Obrigatórias como requisito para a formação, devem corresponder a <strong>no máximo 3%</strong> da CH total, ser regulamentadas e validadas por Comissão de Docentes (§§ 1º e 2º).</p>`,
  version:`<h4>Versão do PPC</h4><p>Data e situação identificam o documento em telas, arquivos e no relatório. Ao retomar o trabalho em outro dia, registre uma nova versão para manter o histórico das deliberações do NDE.</p>`,
  axis:`<h4>Eixos de formação · Art. 5º e Art. 7º, § 2º</h4><p>Cuidado em Saúde (50%), Tecnologia e Inovação em Saúde (40%) e Gestão em Saúde (10%), calculados sobre a CH sem estágio e sem atividades complementares. Estágio, ACEx e atividades complementares não recebem eixo.</p>`,
  cenario:`<h4>Cenários de prática do estágio · Art. 8º, § 3º</h4><ul><li><strong>60%</strong> fármacos, cosméticos, medicamentos e assistência farmacêutica;</li><li><strong>30%</strong> análises clínicas, genéticas e toxicológicas e alimentos;</li><li><strong>10%</strong> especificidades institucionais e regionais.</li></ul><p>Se um estágio passa por mais de um cenário, cadastre-o em partes, uma por cenário.</p>`,
  bloom:`<h4>Níveis de domínio (Bloom)</h4><p><strong>N1 Conhecer</strong>: lembrar e compreender. <strong>N2 Aplicar</strong>: aplicar e analisar. <strong>N3 Dominar</strong>: avaliar e criar. Uma competência só é considerada plena quando alguma disciplina a desenvolve até o N3.</p>`
};
function showHelp(btn,key){showInfo(btn,HELP[key]||'<p>Sem ajuda para este item.</p>');}

/* ═══════════ SOBRE E COMO CITAR ═════════════════════════════ */
function openAbout(){
  closeMenus();
  document.getElementById('aboutBody').innerHTML=`
<div style="display:flex;gap:14px;align-items:center">
  <img src="assets/img/icon.svg" alt="" width="48" height="48">
  <div><strong style="font-size:17px">${esc(APP.nome)}</strong><br>
  <span style="color:var(--muted);font-size:13px">Versão ${esc(APP.versao)} · ${fmtDate(APP.data)}</span></div>
</div>
<p style="font-size:14px;line-height:1.65;color:var(--sub)">${esc(APP.descricao)}</p>
<div class="msep"></div>
<a href="https://labcoral.org/" target="_blank" rel="noopener" class="about-lc"><img src="assets/img/labcoral.svg" alt="" width="54" height="44"><span><strong>Realização: Lab Coral</strong><br>Laboratório de Saúde Digital e IA Aplicada à Clínica · DCFAR · UFPE · labcoral.org</span></a>
<p style="font-size:13px;line-height:1.65;color:var(--sub)">${esc(CREDITS.texto)}</p>
<h4 class="about-h">Como citar</h4>
<p class="about-cite" id="aboutCite">${esc(CREDITS.citacao)}</p>
<button class="btn btn-sm" onclick="copyCite()">📋 Copiar referência</button>
<h4 class="about-h">Licença</h4>
<p style="font-size:12.5px;color:var(--muted);line-height:1.6">Software livre sob a licença <strong>GNU GPL v3.0 ou posterior</strong>, com termo adicional de atribuição: você pode usar, estudar, modificar e redistribuir, desde que mantenha o crédito ao autor e a referência acima, e que as versões modificadas também sejam livres e indiquem quem as modificou. O autor, o Lab Coral e a UFPE não respondem por versões modificadas por terceiros, que não podem usar o logotipo do Lab Coral. Pedido de registro no INPI em preparação.</p>
<h4 class="about-h">Privacidade</h4>
<p style="font-size:12.5px;color:var(--muted);line-height:1.6">Aplicação executada inteiramente no navegador: sem servidor, sem cadastro, sem rastreadores e sem envio de dados pela internet. O PPC fica no armazenamento local do navegador e nos arquivos que você baixar.</p>
<p style="font-size:12.5px"><a href="${esc(APP.repo)}" target="_blank" rel="noopener">Código-fonte, sugestões e relato de problemas no GitHub</a></p>`;
  document.getElementById('aboutFoot').textContent=`${APP.nome} v${APP.versao}`;
  document.getElementById('aboutModal').classList.add('on');
}
function closeAbout(){document.getElementById('aboutModal').classList.remove('on');}
function copyCite(){
  const M=['jan.','fev.','mar.','abr.','maio','jun.','jul.','ago.','set.','out.','nov.','dez.'],d=new Date();
  const txt=`${CREDITS.citacao} Acesso em: ${d.getDate()} ${M[d.getMonth()]} ${d.getFullYear()}.`;
  (navigator.clipboard?.writeText(txt)||Promise.reject()).then(()=>toast('Referência copiada.'),()=>{
    const r=document.createRange(),el=document.getElementById('aboutCite');r.selectNodeContents(el);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);toast('Selecione e copie com Ctrl+C.');
  });
}

/* ═══════════ DRAG & DROP ════════════════════════════════════ */
document.addEventListener('dragstart',e=>{const tr=e.target.closest('tr[data-course-id]');if(tr){dragId=tr.dataset.courseId;e.dataTransfer.effectAllowed='move';}});
document.addEventListener('dragover',e=>{const d=e.target.closest('[data-period-drop]');if(d){e.preventDefault();d.classList.add('drop-hint');}});
document.addEventListener('dragleave',e=>{e.target.closest('[data-period-drop]')?.classList.remove('drop-hint');});
document.addEventListener('drop',e=>{const d=e.target.closest('[data-period-drop]');if(d&&dragId){e.preventDefault();d.classList.remove('drop-hint');moveCourse(dragId,d.dataset.periodDrop);dragId=null;}});

/* ═══════════ EVENT DELEGATION ════════════════════════════════ */
function closeMenus(){document.querySelectorAll('.file-drop').forEach(m=>{m.hidden=true;});document.querySelectorAll('[aria-haspopup]').forEach(b=>b.setAttribute('aria-expanded','false'));}
function toggleMenu(btn,menuId){
  const m=document.getElementById(menuId),open=m.hidden;
  closeMenus();m.hidden=!open;btn.setAttribute('aria-expanded',String(open));
  if(open)m.querySelector('button,a')?.focus();
}
document.addEventListener('click',function(e){
  if(!e.target.closest('.file-wrap'))closeMenus();
  const t=e.target,id=(t.closest('button[id]')||t).id;
  if(id==='btnSaveDisc'){mSave();return;}
  if(id==='btnDeleteDisc'){mDelete();return;}
  if(id==='btnCloseDisc'||id==='btnCancelDisc'){closeModal();return;}
  if(e.target===document.getElementById('discModal')){closeModal();return;}
  if(id==='btnFileMenu'){toggleMenu(t.closest('button'),'fileDropMenu');return;}
  if(id==='btnHelpMenu'){toggleMenu(t.closest('button'),'helpDropMenu');return;}
  const act=t.closest('[data-act]')?.dataset.act;
  if(act){closeMenus();runAction(act);return;}
  if(e.target===document.getElementById('aboutModal')){closeAbout();return;}
  if(e.target===document.getElementById('dupModal')){closeDup();return;}
  if(e.target===document.getElementById('tutModal')){closeTutorial();return;}
  if(id==='btnToggleCourse'){
    const f=document.getElementById('courseForm'),open=f.hidden;
    f.hidden=!open;t.closest('button').textContent=open?'Fechar configurações':'⚙ Configurações do curso';
    t.closest('button').setAttribute('aria-expanded',String(open));return;
  }
  if(id==='btnAddPeriod'){addPeriod();return;}
  if(id==='btnAddElective'){openDiscModal(null,'_bank');return;}
  const cvi=t.closest('[data-covcode]');
  if(cvi){showCompInfo(cvi,cvi.dataset.covcode);return;}
  const gn=t.closest('[data-gnode]');
  if(gn){if(_gSquelch)return;G.disc=G.disc===gn.dataset.gnode?null:gn.dataset.gnode;G.comp='';G.meio='';renderGraph();return;}
  const goP=t.closest('[data-goperiod]');
  if(goP){
    const pid=goP.dataset.goperiod;
    activeTab='ppc';render();
    requestAnimationFrame(()=>{
      const card=document.querySelector(`.pcard[data-period-id="${pid}"]`);
      if(card){
        card.scrollIntoView({behavior:'smooth',block:'start'});
        card.classList.remove('pcard-flash');void card.offsetWidth;card.classList.add('pcard-flash');
        setTimeout(()=>card.classList.remove('pcard-flash'),1600);
      }
    });
    return;
  }
  const tab=t.closest('.tab');
  if(tab&&tab.dataset.tab){activeTab=tab.dataset.tab;window.scrollTo({top:0,behavior:'auto'});render();return;}
  const ptoggle=t.closest('[data-ptoggle]');
  if(ptoggle&&!t.closest('[data-adddisc],[data-pdelete],[data-pcfg],[data-pmup],[data-pmdown]')){
    const p=findPeriod(ptoggle.dataset.ptoggle);if(p){p.editorOpen=!p.editorOpen;saveAndRender();}return;
  }
  const pcfgBtn=t.closest('[data-pcfg]');
  if(pcfgBtn){const p=findPeriod(pcfgBtn.dataset.pcfg);if(p){p.editorOpen=!p.editorOpen;saveAndRender();}return;}
  const pmu=t.closest('[data-pmup]');if(pmu){movePeriod(pmu.dataset.pmup,-1);return;}
  const pmd=t.closest('[data-pmdown]');if(pmd){movePeriod(pmd.dataset.pmdown,1);return;}
  const pd=t.closest('[data-pdelete]');if(pd){removePeriod(pd.dataset.pdelete);return;}
  const addD=t.closest('[data-adddisc]');if(addD){openDiscModal(null,addD.dataset.adddisc);return;}
  const editD=t.closest('[data-editdisc]');if(editD){openDiscModal(editD.dataset.editdisc,editD.dataset.epid);return;}
  const pRes=t.closest('[data-pendres]');
  if(pRes){
    const c=findCourse(pRes.dataset.pendres);if(!c)return;
    const pd=(c.pendencias||[]).find(p=>p.id===pRes.dataset.pendid);if(!pd)return;
    if(!confirm(`Marcar como resolvida a pendência de "${c.name}"?\n\n“${pd.text}”`))return;
    c.pendencias=c.pendencias.filter(p=>p.id!==pd.id);
    saveAndRender();toast('Pendência resolvida.');return;
  }
  const pOpen=t.closest('[data-pendopen]');
  if(pOpen){const cid=pOpen.dataset.pendopen;openDiscModal(cid,findPeriodOf(cid)?.id||'_bank');return;}
  const dn=t.closest('.dname');
  if(dn){const tr=dn.closest('tr[data-course-id]');if(tr){const pid_=S.periods.find(p=>p.courses.some(c=>c.id===tr.dataset.courseId))?.id||'_bank';openDiscModal(tr.dataset.courseId,pid_);}return;}
  const dd=t.closest('[data-deldisc]');
  if(dd){
    const d=findCourse(dd.dataset.deldisc);if(!d)return;
    if(!confirm(`Excluir "${d.name}"?`))return;
    removeCoursesEverywhere([d.id]);
    saveAndRender();toast('Disciplina excluída.');return;
  }
});

/* ═══════════ CAMPOS DE CONFIGURAÇÃO DO CURSO ════════════════ */
const COURSE_FIELDS={fName:'name',fInst:'institution',fTotal:'totalTargetHours',fRequired:'requiredTargetHours',fElective:'electiveTargetHours',fInternship:'internshipTargetHours',fAcex:'acexPercent',fActivities:'activitiesPercent',fVersionDate:'versionDate',fVersionStatus:'versionStatus'};
Object.keys(COURSE_FIELDS).forEach(fid=>{
  document.getElementById(fid)?.addEventListener('change',function(){
    const key=COURSE_FIELDS[fid];if(!key||!S)return;
    const isStr=['name','institution','versionDate','versionStatus'].includes(key);
    S.course[key]=isStr?(key==='name'?(clean(this.value)||DEFAULT_COURSE.name):clean(this.value)):Math.max(0,n(this.value));
    saveAndRender();
  });
});
document.addEventListener('change',e=>{
  const cb=e.target.closest?.('[data-check]');
  if(cb)toggleCheck(cb.dataset.check,cb.checked);
});

/* ═══════════ AÇÕES DOS MENUS E DA PÁGINA INICIAL ════════════ */
function runAction(act){
  switch(act){
    case'new':startNew();break;
    case'open':openFile();break;
    case'example':loadExample();break;
    case'continue':if(loadDraft())showApp();else alert('Nenhum rascunho encontrado neste navegador.');break;
    case'link':linkFile();break;
    case'download':downloadProject();break;
    case'sheet':downloadSheet();break;
    case'csv':downloadCsv();break;
    case'json':downloadJson();break;
    case'version':duplicateVersion();break;
    case'report':activeTab='report';render();window.scrollTo({top:0});break;
    case'home':saveState();showStart();break;
    case'tour':openTutorial();break;
    case'guide':activeTab='guide';render();window.scrollTo({top:0});break;
    case'about':openAbout();break;
  }
}
function startNew(){
  if(hasDraft()&&S&&allCourses().length&&!confirm('Começar um PPC em branco?\n\nO trabalho atual deste navegador será substituído. Se ainda não o fez, cancele e use Arquivo › Baixar arquivo do PPC para guardar uma cópia.'))return;
  if(hasDraft()&&!S){
    let raw=null;try{raw=JSON.parse(_storageGet(STORAGE)||'null');}catch(_){}
    if(raw&&((raw.periods||[]).some(p=>(p.courses||[]).length)||(raw.electiveBank||[]).length)&&
      !confirm('Há um PPC salvo neste navegador. Começar um novo vai substituí-lo.\n\nDeseja continuar? (Para guardar o atual, cancele, clique em "Continuar de onde parei" e baixe o arquivo do PPC.)'))return;
  }
  _backupDraft();
  fileHandle=null;fileKind='json';
  S=newState();
  for(let i=1;i<=10;i++)S.periods.push(makePeriod(i));
  saveState();activeTab='ppc';showApp();
  document.getElementById('courseForm').hidden=false;
  const tb=document.getElementById('btnToggleCourse');if(tb){tb.textContent='Fechar configurações';tb.setAttribute('aria-expanded','true');}
  toast('PPC em branco criado com 10 períodos e metas iniciais conforme a DCN. Ajuste as configurações do curso.');
  maybeTour();
}
function loadExample(){
  if(typeof DCN_EXEMPLO==='undefined'){alert('O PPC modelo não pôde ser carregado.');return;}
  if(S&&allCourses().length&&!confirm('Abrir o PPC modelo?\n\nO trabalho atual deste navegador será substituído. Se ainda não o fez, cancele e baixe o arquivo do PPC.'))return;
  if(!S&&hasDraft()){
    let raw=null;try{raw=JSON.parse(_storageGet(STORAGE)||'null');}catch(_){}
    if(raw&&((raw.periods||[]).some(p=>(p.courses||[]).length)||(raw.electiveBank||[]).length)&&
      !confirm('Há um PPC salvo neste navegador. Abrir o PPC modelo vai substituí-lo.\n\nDeseja continuar?'))return;
  }
  fileHandle=null;fileKind='json';
  importText(JSON.stringify(DCN_EXEMPLO),'exemplo.json');
  S.course.versionDate=_todayIso();saveState();
  activeTab='ppc';showApp();
  toast('PPC modelo aberto. Renomeie o curso em Configurações e adapte a matriz à realidade da sua instituição.');
  maybeTour();
}
document.getElementById('hiddenFilePick').addEventListener('change',handleFile);

/* ═══════════ NAVEGAÇÃO ══════════════════════════════════════ */
function showStart(){
  document.getElementById('startScreen').hidden=false;document.getElementById('appShell').hidden=true;
  document.body.classList.remove('in-app');refreshStart();
  if(location.hash==='#app')history.replaceState(null,'',location.pathname+location.search);
}
function showApp(){
  document.getElementById('startScreen').hidden=true;document.getElementById('appShell').hidden=false;
  document.body.classList.add('in-app');render();window.scrollTo({top:0});
  if(location.hash!=='#app')history.replaceState(null,'','#app');
}
function refreshStart(){
  const has=hasDraft();
  const b=document.getElementById('btnContinue');
  if(b){b.hidden=!has;}
  let info='';
  if(has){try{const raw=JSON.parse(_storageGet(STORAGE)||_storageGet(STORAGE+'_backup')||'null');if(raw?.course?.name)info=`Curso de ${raw.course.name}${raw.course.versionDate?', versão de '+fmtDate(raw.course.versionDate):''}`;}catch(_){}}
  const bi=document.getElementById('btnContinueInfo');if(bi)bi.textContent=info||'Retoma o PPC salvo neste navegador.';
}
/* ═══════════ TOAST ════════════════════════════════════════════ */
function toast(msg,type){
  const el=document.getElementById('toast');
  el.textContent=msg;el.classList.toggle('warn',type==='warn');
  el.classList.add('show');clearTimeout(toast._t);
  toast._t=setTimeout(()=>el.classList.remove('show'),type==='warn'?4600:3400);
}

/* ═══════════ INFO POPUP ═════════════════════════════════════ */
function showDCNMath(btn,key){
  const html=(window._dcnMath||{})[key]||'<p>Sem dados.</p>';
  showInfo(btn,html);
}
function showInfo(btn,html){
  const pop=document.getElementById('infoPopup');
  document.getElementById('infoPopupBody').innerHTML=html;
  const r=btn.getBoundingClientRect();
  const popW=Math.min(340,window.innerWidth-32);
  let left=r.left; let top=r.bottom+8;
  if(left+popW>window.innerWidth-16) left=window.innerWidth-16-popW;
  if(top+260>window.innerHeight) top=r.top-270;
  pop.style.left=`${Math.max(8,left)}px`;pop.style.top=`${Math.max(8,top)}px`;pop.style.maxWidth=`${popW}px`;
  pop.classList.add('on');
}
function closeInfo(){document.getElementById('infoPopup').classList.remove('on');}
document.addEventListener('click',e=>{
  const pop=document.getElementById('infoPopup');
  if(pop.classList.contains('on')&&!e.target.closest('.info-popup')&&!e.target.closest('.info-btn')&&!e.target.closest('[data-covcode]')) closeInfo();
},{capture:false});

/* ═══════════ FILTRO DE DISCIPLINAS ═══════════════════════════ */
let discFilterQ='';
const _norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
document.getElementById('discFilter')?.addEventListener('input',function(){
  discFilterQ=_norm(this.value.trim());
  applyDiscFilter();
});
function applyDiscFilter(){
  const q=discFilterQ;
  let vis=0,tot=0;
  document.querySelectorAll('#periodsList tr[data-course-id], #electiveList tr[data-course-id]').forEach(tr=>{
    tot++;
    const nm=_norm(tr.querySelector('.dname')?.textContent);
    const comps=_norm([...tr.querySelectorAll('.b-comp')].map(b=>b.textContent).join(' '));
    const show=!q||nm.includes(q)||comps.includes(q);
    tr.style.display=show?'':'none';
    if(show)vis++;
  });
  document.querySelectorAll('#periodsList .pcard').forEach(card=>{
    const any=[...card.querySelectorAll('tr[data-course-id]')].some(tr=>tr.style.display!=='none');
    card.style.opacity=(!q||any)?'':'0.45';
  });
  const cnt=document.getElementById('discFilterCount');
  if(cnt){cnt.hidden=!q;cnt.textContent=q?`${vis} de ${tot} disciplinas`:'';}
}

/* ═══════════ ATALHOS DE TECLADO ══════════════════════════════ */
document.addEventListener('keydown',e=>{
  const cov=e.target?.closest?.('[data-covcode]');
  if(cov&&(e.key==='Enter'||e.key===' ')){
    e.preventDefault();showCompInfo(cov,cov.dataset.covcode);return;
  }
  const dn=e.target?.closest?.('.dname');
  if(dn&&(e.key==='Enter'||e.key===' ')){
    e.preventDefault();
    const pOpen=dn.closest('[data-pendopen]');
    if(pOpen){const cid=pOpen.dataset.pendopen;openDiscModal(cid,findPeriodOf(cid)?.id||'_bank');return;}
    const tr=dn.closest('tr[data-course-id]');
    if(tr){const pid_=findPeriodOf(tr.dataset.courseId)?.id||'_bank';openDiscModal(tr.dataset.courseId,pid_);}
    return;
  }
  if(e.key==='Escape'){
    closeInfo();
    if([...document.querySelectorAll('.file-drop')].some(m=>!m.hidden)){closeMenus();return;}
    if(document.getElementById('aboutModal').classList.contains('on'))closeAbout();
    else if(document.getElementById('dupModal').classList.contains('on'))closeDup();
    else if(document.getElementById('tutModal').classList.contains('on'))closeTutorial();
    else if(document.getElementById('discModal').classList.contains('on'))closeModal();
    else if(activeTab==='graph'&&(G.disc||G.comp||G.meio||G.trail)){G={disc:null,comp:'',meio:'',trail:''};renderGraph();}
    return;
  }
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='s'){
    if(!S)return;
    e.preventDefault();
    saveState();
    if(fileHandle){saveToFile();toast('Salvando no arquivo sincronizado…');}
    else if(window.showSaveFilePicker)linkFile();
    else downloadProject();
  }
});

/* ═══════════ INICIALIZAÇÃO ══════════════════════════════════ */
(function(){
  try{console.info(`%c${APP.nome} v${APP.versao} · ${fmtDate(APP.data)}%c\n${CREDITS.texto}\nLicença GPL-3.0-or-later com termo de atribuição. Como citar: ${CREDITS.citacao}`,'font-weight:700;font-size:13px','font-size:11px');}catch(_){}
  const fc=document.getElementById('footCredits');
  if(fc)fc.textContent=CREDITS.texto;
  document.querySelectorAll('[data-app-version]').forEach(el=>{el.textContent=APP.versao;});
  /* Cópia de segurança: preserva o rascunho da sessão anterior antes que
     esta sessão o sobrescreva (recuperável se o principal se corromper). */
  _backupDraft();
  refreshStart();
  /* Recarregar a página dentro do aplicativo retoma o trabalho */
  if(location.hash==='#app'&&hasDraft()&&loadDraft())showApp();
  else if(location.hash==='#exemplo')loadExample();
  /* Funcionamento offline (PWA) quando servido por HTTPS */
  if('serviceWorker' in navigator&&location.protocol==='https:'){
    window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(e=>console.warn('Service worker não registrado:',e)));
  }
})();
