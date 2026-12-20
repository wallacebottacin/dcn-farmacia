# Histórico de versões

O projeto segue o [versionamento semântico](https://semver.org/lang/pt-BR/).

## [1.0.0] - 2026-12-20

Primeira versão pública, derivada do Gestor PPC (uso interno, v11.9).

### Novo
- Nome público **DCN Farmácia** e publicação no GitHub Pages, com atualização automática a cada alteração do repositório.
- Página inicial com guia da DCN artigo por artigo, perguntas frequentes e "como citar".
- Painel de conformidade com verificações automáticas (Arts. 5º a 10) e checklist documental do NDE (Arts. 8º e 11 a 21), cada item com o dispositivo que o fundamenta.
- Cenário de prática do estágio e verificação da distribuição 60/30/10, do mínimo de 20% e do início até o 3º semestre (Art. 8º).
- Guia de primeiros passos e ajudas contextuais com a justificativa de cada campo.
- PPC de exemplo (curso fictício) para explorar a ferramenta.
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
