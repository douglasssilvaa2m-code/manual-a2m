# Importação de metas e produtividade

O Manual inclui os módulos compilados na raiz. O Web Worker lê XLSX com Calamine em excel.wasm. O módulo importacoes.wasm confere saldos e totais. Se esses recursos estiverem indisponíveis, as respectivas etapas usam JavaScript. Metas individuais vazias ou iguais a zero acionam a leitura pelo SheetJS para conferir fórmulas.

Ao alterar o Rust, recompile e versione os dois módulos com o código-fonte. Sirva a raiz por HTTP para testar no navegador.

Para compilar localmente com Rust 1.85.0 na raiz do repositório, execute

```sh
rustup target add wasm32-unknown-unknown
sh rust/build.sh
node tests/importacoes.cjs /caminho/xlsx.full.min.js
```

Use Node 20+ e SheetJS 0.20.3. Os dez testes comparam leitura, totais, saldos, avisos e erros. O worker usa instância WASM nova por arquivo e encerra após 60 segundos sem uso. Falhas de leitura acionam o SheetJS. Erros de validação continuam bloqueando o rascunho.

## Medições históricas da branch de testes no Chromium

Medianas em milissegundos após duas rodadas de aquecimento, com chamadas alternadas a importGoal e importProductivity, sem renderização ou Supabase. Comparação com a main em 4440493. Dados simulados, 8 empreendimentos e 9 operadores. As bases maiores incluem 10 mil linhas numéricas de 16 colunas em uma aba auxiliar de metas ou após os blocos de produtividade.

| Arquivo | Repetições por versão | Atual | Worker |
|---|---:|---:|---:|
| Metas 17 KB | 31 | 1,2 | 1,6 |
| Produtividade 29 KB | 31 | 2,1 | 2,3 |
| Metas 1,64 MB | 11 | 437,1 | 133,6 |
| Produtividade 1,64 MB | 11 | 352,1 | 108,9 |

O primeiro carregamento local do worker para metas pequenas levou 29,9 ms. O tempo na rede depende da transferência do módulo. Os quatro rascunhos coincidiram com a main, inclusive ao desabilitar Worker.
