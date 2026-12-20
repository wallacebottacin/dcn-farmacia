# Segurança e privacidade

O DCN Farmácia é uma aplicação estática executada inteiramente no navegador. Não há servidor, banco de dados, cadastro, cookies de rastreamento nem envio de dados pela internet. O PPC fica no armazenamento local do navegador (`localStorage`) e nos arquivos que o usuário baixa.

Arquivos abertos pela ferramenta são tratados como dados não confiáveis: identificadores são higienizados e todo texto é escapado antes de ser exibido.

Para relatar uma vulnerabilidade, abra uma issue com o título "Segurança" sem detalhes exploráveis, ou entre em contato com o mantenedor pelo e-mail institucional indicado no perfil do GitHub.
