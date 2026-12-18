# Importação XLSX de teste

O GitHub Actions gera o pacote de teste a cada push na branch. Extraia o pacote e sirva a pasta por HTTP. O fluxo não publica o site. No checkout do Git, compile antes de servir. Sem excel.wasm, o Manual usa o SheetJS.

Para compilar localmente com Rust 1.85.0 na raiz do repositório, execute

```sh
rustup target add wasm32-unknown-unknown
sh rust/build.sh
node tests/importacoes.cjs /caminho/xlsx.full.min.js
```

Use Node 20+ e SheetJS 0.20.3. Os oito testes comparam leitura, totais, saldos, avisos e erros. O worker usa instância WASM nova por arquivo e encerra após 60 segundos sem uso. Falhas de leitura acionam o SheetJS. Erros de validação continuam bloqueando o rascunho.

## Medições locais no Chromium

Medianas em milissegundos após duas rodadas de aquecimento, com chamadas alternadas a importGoal e importProductivity, sem renderização ou Supabase. Comparação com a main em 4440493. Dados simulados, 8 empreendimentos e 9 operadores. As bases maiores incluem 10 mil linhas numéricas de 16 colunas em uma aba auxiliar de metas ou após os blocos de produtividade.

| Arquivo | Repetições por versão | Atual | Worker |
|---|---:|---:|---:|
| Metas 17 KB | 31 | 1,2 | 1,6 |
| Produtividade 29 KB | 31 | 2,1 | 2,3 |
| Metas 1,64 MB | 11 | 437,1 | 133,6 |
| Produtividade 1,64 MB | 11 | 352,1 | 108,9 |

O primeiro carregamento local do worker para metas pequenas levou 29,9 ms. O tempo na rede depende da transferência do módulo. Os quatro rascunhos coincidiram com a main, inclusive ao desabilitar Worker. Para produção, inclua excel.wasm na saída de compilação do site e teste com as planilhas originais.
