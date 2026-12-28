# Finance: runtime e fronteiras de migração

## Entrada publicada e implementação em execução

O único ponto de entrada publicado é `index.html`. A sequência executada é:

1. carregar o runtime compartilhado de idioma e compatibilidade do SOUTHSTAR HUB;
2. aguardar a inicialização do idioma;
3. validar a pertença ao HUB por `src/hub-access.js`;
4. importar `src/moneta/app.js`.

A aplicação em execução utiliza os módulos de `src/moneta/`: catálogo, estado e cálculos, perfis, câmbio, compras, visualizações e renderização. O shell é carregado por `src/bank-shell.css`.

## Persistência da aplicação publicada

O armazenamento ativo mantém os perfis separados por moeda e utiliza:

- `moneta.profile-index.v2`: índice dos perfis;
- `moneta.profile-data.v2.<profileId>`: dados de cada perfil;
- `moneta.manual-finance.v1`: formato anterior que o carregador ainda consegue importar para o perfil BRL;
- `moneta.exchange-cache.v1`: observações de câmbio em cache.

Os sufixos e campos de versão acima identificam formatos persistidos e limites de migração. Não identificam implementações concorrentes do produto e não devem ser renomeados ou apagados sem importação, backup e testes de recuperação.

## Código ainda não integrado ao ponto de entrada

Existe um segundo conjunto de módulos em `src/app.js`, `src/app/`, `src/application/`, `src/domain/` e `src/infrastructure/`. O ponto de entrada publicado não importa `src/bootstrap.js`; por isso, esse conjunto não compõe a interface atualmente servida pelo GitHub Pages. Ele, porém, continua sendo exercitado por testes Node e contém regras financeiras e fluxos que não podem ser descartados sem avaliação funcional.

Esse conjunto também utiliza outro contrato de persistência, baseado em `financial-power.v1`, perfis financeiros separados e `schemaVersion` 4. O importador em `src/domain/migration/legacy-import.js` trata formatos antigos de Porquinho, mas não é, por si só, uma conversão comprovada do índice e dos perfis ativos `moneta.profile-index.v2` e `moneta.profile-data.v2.*`.

Há ainda uma divergência de integração: `src/bootstrap.js` chama `src/cloud/moneta-sync.js`, que lê as chaves de perfil do runtime `src/moneta/`, enquanto a aplicação alternativa usa o armazenamento `financial-power.*`. O bootstrap não é o caminho de execução de `index.html`.

**Estado arquitetural:** o runtime publicado está identificado, mas a consolidação dos dois conjuntos de aplicação ainda não está concluída. Não se deve adicionar a mesma funcionalidade aos dois caminhos nem trocar o entrypoint até que exista um conversor testado do formato de perfis atualmente publicado, com backup reversível e testes de equivalência de dados. A decisão de migração precisa preservar contas, recebimentos, despesas, transferências, planos, membros, preços e preferências.

## Domínio e importações canónicas

O código de domínio da arquitetura financeira modular fica organizado por responsabilidade em `src/domain/core/`, `planning/`, `credit/`, `operations/`, `analytics/` e `migration/`. Consumidores internos devem importar diretamente desses diretórios. Não são permitidas fachadas de reexportação no nível `src/domain/`.

Os importadores de formatos históricos são fronteiras explícitas de migração. Não devem ser carregados como implementações alternativas em tempo de execução.

## Dados remotos e HUB

O HUB mantém os dados de identidade, autenticação, assinaturas e pagamentos no projeto Neon Accounts. O projeto Neon Content account é separado e disponibiliza documentos por utilizador e produto para Finance e DICTIONARY. A separação desses bancos representa domínios distintos, não cópias de gerações do produto.

Na inspeção atual, as tabelas de conteúdo estavam vazias. Nenhuma migração remota de conteúdo foi executada durante esta auditoria.

## Validação operacional

- `npm test`: regras de domínio, contratos e migrações cobertos pelos testes Node.
- `npm run check`: sintaxe, grafo de importações e guardrails CSS.
- `npm run test:e2e`: navegação e interface do site servido a partir de `index.html`.

Um teste Node aprovado sobre `src/app.js` não comprova que esse módulo esteja no runtime publicado. A validação de produção deve sempre partir do entrypoint real.
