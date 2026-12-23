# Histórico de versões

O projeto segue o [versionamento semântico](https://semver.org/lang/pt-BR/).

## [1.2.3] · 2026-12-22
- Link para o portfólio de programas no rodapé de todas as páginas.

## [1.2.2] · 2026-12-21
- PPC modelo completo: as 50 competências e as 68 áreas de conhecimento da DCN aparecem em disciplinas obrigatórias (antes, 48 e 66). Entraram a participação em instâncias de políticas de saúde, a avaliação da infraestrutura, a farmacoeconomia e os estabelecimentos de saúde; homeopatia e oncologia deixaram de depender de eletivas. Todas as competências chegam ao nível N3 (Dominar), nas disciplinas da segunda metade do curso.
- As duas trilhas de exemplo têm 180 h, o mínimo de eletivas do curso (antes, 120 h), com três novas eletivas no banco.
- As duas pendências do modelo aparecem identificadas como exemplo.
- Rótulo acessível no campo de abrir arquivo.
- Dados estruturados com a mesma identidade do autor usada em wallacebottacin.com.br e labcoral.org.
- Botões e links com pelo menos 24 px de altura no celular.

## [1.2.1] · 2026-12-21
- Correção: sem internet, a página inicial podia ser trocada pela última página de leitura visitada.

## [1.2.0] · 2026-12-21
- Nova página com a matriz curricular modelo, período a período, com horas por eixo, estágio e extensão.
- Resumo do produto na página inicial, menu inteiro visível no celular e rótulos de botões para leitores de tela.

## [1.1.1] · 2026-12-21
- Estatísticas de uso agregadas e anônimas com o GoatCounter (sem cookies, sem identificar pessoas), para medir o alcance do projeto. Política de privacidade atualizada com o que é contado e a base legal.

## [Não lançado] · 2026-12-20
- Rodapé padronizado com situação do registro no INPI (pedido em preparação), nível de maturidade tecnológica (TRL 9), DOI e e-mail institucional para parcerias, colaborações e relato de problemas.
- Política de privacidade e termos de uso e isenção de responsabilidade.
- Novo logotipo e favicon (matriz curricular com marca de conformidade) e escala tipográfica revisada na página inicial, sem o espaço em branco antes do rodapé.
- Fontes carregadas sem troca visível (pré-carregamento e font-display: optional); links para o Lab Coral e para a página pessoal do autor abrem em nova aba.
- SEO: imagem de compartilhamento, cartões sociais, dados estruturados com DOI, sitemap e robots atualizados.

## [Não lançado]

### Novo
- Botão "Copiar" em todas as referências (página inicial, guia e tela "Sobre"). A cópia preserva o negrito ao colar no Word e acrescenta, nas referências on-line, o "Acesso em:" com a data do dia (ABNT NBR 6023).

### SEO e descoberta
- Página própria e indexável para o guia das Diretrizes Curriculares Nacionais de Farmácia (/guia/), com sumário, referências e dados estruturados de artigo e trilha de navegação.
- Título, descrição, dados estruturados (WebSite, WebPage, SoftwareApplication, Legislation, FAQ, HowTo) e sitemap com imagens revisados.
- llms-full.txt com o texto integral do guia para assistentes de IA; chave IndexNow para avisar Bing e Yandex.
- Página e estilos com a mesma identificação de versão a cada publicação, evitando a mistura de arquivos antigos e novos em cache.

## [1.1.0] - 2026-12-20

### Mudado
- Identidade visual harmonizada com o Lab Coral (labcoral.org): mesmas fontes (Instrument Serif, Inter e JetBrains Mono) e paleta-base, com créditos e logotipo do laboratório.
- O arquivo do PPC passa a ser uma planilha .csv (ponto e vírgula, UTF-8), que abre no Excel em português e volta a abrir na ferramenta, inclusive depois de salva pelo Excel (datas, vírgula decimal e codificação Windows-1252 são reconhecidas). Arquivos .json continuam aceitos.
- O ponto de partida recomendado é o PPC modelo, que inclui Farmacoterapia I e II, Farmácia Clínica e Cuidado Farmacêutico, Semiologia e Propedêutica Aplicada à Farmácia Clínica, Saúde Digital e Inteligência Artificial Aplicada às Ciências Farmacêuticas.
- Estágio exibe o cenário de prática (Art. 8º, § 3º) no lugar do eixo, e o painel explica que ele segue regra própria, fora da distribuição 50/40/10 (Art. 7º, § 2º).
- Arquivamento no Zenodo com DOI do projeto 10.5281/zenodo.25452062 (versão 1.1.0: 10.5281/zenodo.25452063).
- Licença: versões modificadas mantêm apenas o crédito textual, sem o logotipo do Lab Coral, e o autor não responde por elas.
- Marca "DCN Farmácia por Lab Coral" alinhada, também no celular.

## [1.0.0] - 2026-12-20

Primeira versão pública, derivada do Gestor PPC (uso interno, v11.9).

### Novo
- Nome público **DCN Farmácia** e publicação no GitHub Pages, com atualização automática a cada alteração do repositório.
- Página inicial com guia da DCN artigo por artigo, perguntas frequentes e "como citar".
- Painel de conformidade com verificações automáticas (Arts. 5º a 10) e checklist documental do NDE (Arts. 8º e 11 a 21), cada item com o dispositivo que o fundamenta.
- Cenário de prática do estágio e verificação da distribuição 60/30/10, do mínimo de 20% e do início até o 3º semestre (Art. 8º).
- Guia de primeiros passos e ajudas contextuais com a justificativa de cada campo.
- PPC de exemplo para explorar a ferramenta.
- Relatório para o NDE pronto para imprimir ou salvar em PDF.
- Arquivo do PPC em formato .json, sincronização automática com o arquivo (Chrome e Edge) e planilha de disciplinas para Excel.
- Funcionamento offline (PWA), fontes locais e nenhuma requisição a serviços de terceiros.
- Otimização para buscadores e assistentes de IA: dados estruturados (schema.org), sitemap, robots.txt e llms.txt.
- Licença GPL-3.0-or-later com termo de atribuição, CITATION.cff e testes automatizados.

### Removido
- Abas "Professores" e "Atribuições" (fora do escopo de adequação curricular). Arquivos antigos com esses dados continuam abrindo; esses registros são ignorados.

### Corrigido
- Referência do estágio no painel usava 10% da CH; a DCN exige no mínimo 20% (Art. 8º, § 3º).
- Ao editar um componente sem divisão teórica/prática (estágio, ACEx), a CH total era zerada ao salvar.
- A validação de arquivos importados nunca recusava arquivos inválidos, que podiam substituir o trabalho atual.
- Identificadores vindos de arquivos externos podiam injetar código na página; agora são higienizados.
- Era possível criar pré-requisitos circulares.
- CSV salvo novamente pelo Excel em português (separador ";") não era reconhecido.
- Menu "Arquivo" posicionado com CSS inválido.
- Fontes carregadas do Google Fonts contrariavam a promessa de nenhuma conexão externa.
