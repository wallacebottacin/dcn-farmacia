# Como contribuir

Obrigado pelo interesse em melhorar o DCN Farmácia.

## Relatar problemas e sugerir melhorias

Abra uma [issue](https://github.com/wallacebottacin/dcn-farmacia/issues) descrevendo:
- o que você fez, o que esperava e o que aconteceu;
- navegador e sistema operacional;
- se possível, um arquivo do PPC (.json) que reproduza o problema, **sem dados sensíveis**.

Dúvidas sobre a interpretação da Resolução CNE/CES nº 6/2017 também são bem-vindas: indique o artigo em questão.

## Enviar alterações

1. Faça um fork e crie um ramo a partir de `main`.
2. Rode os testes: `pip install playwright && python -m playwright install chromium && python tests/run_tests.py`.
3. Mantenha o padrão do projeto: aplicação estática sem dependências externas, textos em português com acentuação completa, sem travessões (use hífen, dois-pontos ou ponto médio).
4. Descreva no pull request o que mudou e, se for regra da DCN, o dispositivo que a fundamenta.

Ao contribuir, você concorda que sua contribuição será distribuída sob a licença do projeto (GPL-3.0-or-later com o termo de atribuição de `NOTICE.md`).

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `index.html` | Página inicial (conteúdo para buscadores), interface do aplicativo e dados estruturados |
| `assets/js/app.js` | Lógica: referenciais da DCN, cálculos, verificação de conformidade, persistência e interface |
| `assets/js/exemplo.js` | PPC de exemplo (gerado por `tools/gen_exemplo.py`) |
| `assets/css/app.css` | Estilos, incluindo impressão do relatório |
| `sw.js`, `manifest.webmanifest` | Funcionamento offline (PWA) |
| `tests/` | Testes automatizados em navegador (Playwright) |
