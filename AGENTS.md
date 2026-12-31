# Instruções de manutenção

- Leia `docs/ARCHITECTURE.md` e `docs/FINANCIAL_INVARIANTS.md` antes de alterações estruturais.
- O entrypoint publicado é `index.html` e carrega `src/finance/app.js`. Não trate `src/bootstrap.js` ou `src/app.js` como runtime publicado.
- A divergência entre o runtime publicado e a arquitetura financeira modular está documentada em `docs/ARCHITECTURE.md`. Não replique funcionalidades nas duas árvores nem troque o entrypoint antes de uma migração de dados testada.
- Na arquitetura financeira modular, importe diretamente de `src/domain/{core,planning,credit,operations,analytics,migration}/`; não recrie fachadas no nível `src/domain/`.
- Mantenha alterações pequenas; não reformate ficheiros inteiros para uma mudança localizada.
- Não misture apresentação, regras financeiras, persistência e migração.
- Nunca transforme previsão em movimento confirmado, duplique despesa ao pagar cartão ou descarte campos desconhecidos.
- Acrescente testes para cada regra nova ou alterada.
- Execute `npm test`, `npm run check` e `npm run test:e2e`.
- Não declare validação concluída antes de o workflow terminar com sucesso.
- Não altere o esquema persistido sem migração retrocompatível e testes de backup/restauração.
