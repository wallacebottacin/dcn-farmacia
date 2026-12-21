# DCN Farmácia

**Ferramenta gratuita e de código aberto para adequar o Projeto Pedagógico do Curso (PPC) de Farmácia às Diretrizes Curriculares Nacionais (Resolução CNE/CES nº 6/2017).**

🔗 **Use agora:** https://wallacebottacin.github.io/dcn-farmacia/

[![Testar e publicar](https://github.com/wallacebottacin/dcn-farmacia/actions/workflows/pages.yml/badge.svg)](https://github.com/wallacebottacin/dcn-farmacia/actions/workflows/pages.yml)
![Licença GPL-3.0](https://img.shields.io/badge/licen%C3%A7a-GPL--3.0-blue)
![Versão](https://img.shields.io/badge/vers%C3%A3o-1.1.1-0b2e38)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25452062.svg)](https://doi.org/10.5281/zenodo.25452062)

O DCN Farmácia ajuda o Núcleo Docente Estruturante (NDE) a montar a matriz curricular e mostra, enquanto o trabalho avança, se o curso cumpre a Resolução. Cada verificação cita o artigo que a fundamenta.

## O que a ferramenta verifica

| Exigência | Dispositivo |
|---|---|
| Carga horária referencial de 4.000 h | Art. 7º, § 1º |
| Eixos: 50% Cuidado, 40% Tecnologia e Inovação, 10% Gestão em Saúde | Art. 7º, § 2º |
| Ciências Farmacêuticas em no mínimo 50% da CH, sem o estágio | Art. 7º, § 3º |
| Estágio com no mínimo 20% da CH total | Art. 8º, § 3º |
| Estágio iniciado até o 3º semestre | Art. 8º, § 2º |
| Cenários do estágio: 60% / 30% / 10% | Art. 8º, § 3º, I a III |
| Atividades complementares obrigatórias, até 3% | Art. 10 |
| TCC (recomendável) | Art. 9º |
| Competências dos três eixos, com níveis de Bloom | Art. 5º |
| Áreas de conhecimento | Art. 6º |
| Extensão com no mínimo 10% (norma complementar) | Res. CNE/CES nº 7/2018 |
| Checklist documental: Farmácia Universitária, SUS, preceptoria, metodologias ativas, coordenação, colegiado, TICs e outros | Arts. 8º e 11 a 21 |

Também oferece grafo de pré-requisitos (caminho formativo), trilhas de eletivas, pendências por disciplina, versões datadas do PPC, relatório para o NDE em PDF, planilha para Excel e um PPC modelo para começar o trabalho, com Farmacoterapia I e II, Farmácia Clínica e Cuidado Farmacêutico, Semiologia e Propedêutica Aplicada à Farmácia Clínica, Saúde Digital e Inteligência Artificial Aplicada às Ciências Farmacêuticas.

## Privacidade

Aplicação estática executada inteiramente no navegador: sem servidor, sem cadastro, sem rastreadores e sem conexões a serviços de terceiros. O PPC fica no armazenamento local do navegador e nos arquivos que o usuário baixa. Funciona offline após o primeiro acesso.

## Como usar

1. Acesse https://wallacebottacin.github.io/dcn-farmacia/ e escolha **Começar pelo PPC modelo** (recomendado) ou **Criar um PPC em branco**.
2. Siga o guia de primeiros passos.
3. Para compartilhar com o NDE, use **Arquivo › Baixar arquivo do PPC**: uma planilha .csv que abre no Excel; os colegas a abrem em **Arquivo › Abrir**.

Para usar sem internet ou em um servidor próprio, baixe este repositório e abra `index.html` no navegador (ou sirva a pasta em qualquer servidor web estático).

## Como citar

> BOTTACIN, Wallace Entringer. **DCN Farmácia**: ferramenta para adequação do Projeto Pedagógico do Curso de Farmácia às Diretrizes Curriculares Nacionais (Resolução CNE/CES nº 6/2017). Versão 1.1.1. Recife: Lab Coral, Universidade Federal de Pernambuco, 2026. Software. DOI: 10.5281/zenodo.25452062. Disponível em: https://wallacebottacin.github.io/dcn-farmacia/.

O arquivo [`CITATION.cff`](CITATION.cff) permite gerar a citação em APA e BibTeX pelo botão "Cite this repository" do GitHub.

## Licença

Software livre sob a [GNU GPL v3.0 ou posterior](LICENSE), com termos adicionais descritos em [`NOTICE.md`](NOTICE.md): versões modificadas devem manter o crédito textual ao autor e a referência bibliográfica, permanecer livres, indicar que foram modificadas e por quem, e não usar o logotipo do Lab Coral. O autor, o Lab Coral e a UFPE não respondem por versões modificadas por terceiros. Pedido de registro no INPI em preparação.

## Desenvolvimento

Não há etapa de compilação: os arquivos do repositório são o site. A cada envio para `main`, o GitHub Actions roda os testes e publica no GitHub Pages ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)).

```bash
python3 -m http.server 8000          # visualizar em http://localhost:8000
pip install playwright && python -m playwright install chromium
python tests/run_tests.py            # testes automatizados
```

Veja [`CONTRIBUTING.md`](CONTRIBUTING.md) e o [histórico de versões](CHANGELOG.md).

## Autoria e realização

<a href="https://labcoral.org/"><img src="assets/img/labcoral.svg" alt="Lab Coral" width="90"></a>

Prof. Dr. Wallace Entringer Bottacin · [Lab Coral](https://labcoral.org/), Laboratório de Saúde Digital e IA Aplicada à Clínica · Departamento de Ciências Farmacêuticas · Universidade Federal de Pernambuco (UFPE).

Ferramenta independente de apoio ao NDE, sem vínculo oficial com o Ministério da Educação ou o Conselho Nacional de Educação. Não substitui a leitura do texto oficial da Resolução.
