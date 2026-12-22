# AGENTS.md

## Resumo do sistema

Este projeto é o **Manual de Atendimento A2M**, uma PWA em português para a operação interna da assessoria. A interface oferece autenticação, painel mensal, produtividade individual e coletiva, metas, CSAT, normas, textos jurídicos, scripts, prazos, feriados, supervisão e central de comunicados/notificações. Arquivos XLSX podem ser processados no navegador para importar metas e produtividade. Supabase fornece autenticação, dados operacionais e notificações Web Push.

## Tecnologias

- HTML, CSS e JavaScript no navegador, com `index.html` como aplicação principal em um único arquivo.
- PWA: `manifest.json`, `sw.js` e ícones/imagens na raiz.
- Tailwind via CDN, Lucide, confete e SheetJS/XLSX via CDN.
- Supabase JS no navegador e recursos SQL/Edge Functions em `supabase/`.
- Rust 2021 compilado para WebAssembly em `rust/`; `excel.wasm` e `importacoes.wasm` ficam na raiz.
- Web Worker em `excel-worker.js` para leitura XLSX com Calamine/WASM.
- Testes executados com Node.js 20+ e Playwright/Chromium em `tests/`.
- GitHub Pages como destino público estático.

## Organização

- `index.html`: aplicação, estilos embutidos, estado global, autenticação, telas, regras de negócio e chamadas Supabase.
- `sw.js`: cache PWA, atualização offline e entrega de notificações Web Push.
- `manifest.json`: metadados da PWA e lista de ícones/telas.
- `excel-worker.js`: ponte entre o arquivo XLSX e `excel.wasm`.
- `excel.wasm` e `importacoes.wasm`: módulos compilados usados pela interface.
- `rust/`: fontes Rust, lockfile e `build.sh`.
- `supabase/`: SQL de configuração, filas/cron Web Push e Edge Function.
- `scripts/notify-content.cjs`: geração/estrutura de notificações usada pelos testes.
- `tests/`: testes de continuidade/cache, navegação/roles, importação XLSX e fallback.
- `shot-*.jpg`, `avatars.png` e os ícones: recursos visuais da PWA.

## Regras para alterações pontuais

- Faça mudanças diretamente no ponto responsável: correções de tela em `index.html`, cache/notificações em `sw.js`, leitura XLSX em `excel-worker.js` ou regras Rust em `rust/`. Evite duplicar regras já existentes no estado global ou nos módulos.
- Preserve os contratos públicos entre HTML, workers e WASM. Não renomeie IDs usados por formulários, listeners ou testes sem atualizar todas as referências.
- Não coloque chave privada VAPID, segredo de disparo, service role ou credenciais em `index.html`, `sw.js`, arquivos estáticos ou commits. Mantenha esses valores nos Secrets do Supabase.
- Ao mudar `index.html`, `manifest.json`, WASM ou ícones cobertos pelo service worker, revise `sw.js` e a constante `CACHE`; assets novos precisam estar na lista ou devem continuar funcionando com fallback/cache atualizados.
- Ao alterar Rust, execute `rustup target add wasm32-unknown-unknown` e `sh rust/build.sh`. Atualize simultaneamente fonte e ambos os `.wasm` na raiz; mantenha validações em JavaScript também para preservar o fallback sem WASM.
- Mudanças na importação XLSX devem preservar bloqueios de consistência (totais, metas, saldos e operadores duplicados). Não substitua silenciosamente erros de validação por fallback.
- Mudanças de login/permissão devem preservar os limites por usuário e nunca confiar apenas em ocultação visual. Revise os estados de logout e limpeza de dados de produtividade/CSAT/metas.
- Mudanças de Supabase devem preservar nomes de tabelas, RPCs e formatos de payload usados por `index.html` e pela Edge Function.
- Valide pelo menos o fluxo afetado. Para regressão geral:
  - `node tests/continuidade.cjs`
  - `node tests/navegacao.cjs`
  - `node tests/importacoes.cjs /caminho/xlsx.full.min.js`
- Sirva a raiz por HTTP para PWA, Worker e importação local; não use `file://`. No navegador de teste, use mobile e desktop e execute com/sem Worker quando possível.
- Preserve a semântica visual e os contrastes de tema claro/escuro e as correções para largura de celulares embutidas no início de `index.html`.
