# Finance: runtime e fronteiras de migração

## Entrada publicada e implementação em execução

O único ponto de entrada publicado é `Finance/index.html`. A sequência executada é:

1. carregar o runtime compartilhado de idioma e compatibilidade do SOUTHSTAR HUB;
2. aguardar a inicialização do idioma;
3. validar a pertença ao HUB por `Finance/src/hub-access.js`;
4. importar `Finance/src/finance/app.js`.

A aplicação em execução utiliza os módulos de `Finance/src/finance/`: catálogo, estado e cálculos, perfis, câmbio, compras, visualizações e renderização. O shell é carregado por `Finance/src/bank-shell.css`.

## Persistência da aplicação publicada

O armazenamento ativo mantém os perfis separados por moeda e utiliza:

- `finance.profile-index.v2`: índice dos perfis;
- `finance.profile-data.v2.<profileId>`: dados de cada perfil;
- `finance.manual-finance.v1`: formato anterior que o carregador ainda consegue importar para o perfil BRL;
- `finance.exchange-cache.v1`: observações de câmbio em cache.

Os sufixos e campos de versão acima identificam formatos persistidos e limites de migração. Não identificam implementações concorrentes do produto e não devem ser renomeados ou apagados sem importação, backup e testes de recuperação.

## Código ainda não integrado ao ponto de entrada

Existe um segundo conjunto de módulos em `Finance/src/app.js`, `Finance/src/app/`, `Finance/src/application/`, `Finance/src/domain/` e `Finance/src/infrastructure/`. O ponto de entrada publicado não importa `Finance/src/bootstrap.js`; por isso, esse conjunto não compõe a interface atualmente servida pelo GitHub Pages. Ele, porém, continua sendo exercitado por testes Node e contém regras financeiras e fluxos que não podem ser descartados sem avaliação funcional.

Esse conjunto também utiliza outro contrato de persistência, baseado em `financial-power.v1`, perfis financeiros separados e `schemaVersion` 4. O importador em `Finance/src/domain/migration/legacy-import.js` trata formatos antigos de Porquinho, mas não é, por si só, uma conversão comprovada do índice e dos perfis ativos `finance.profile-index.v2` e `finance.profile-data.v2.*`.

A aplicação publicada em `Finance/index.html` usa `Finance/src/cloud/finance-d1-sync.js` antes de carregar `Finance/src/finance/app.js`. O runtime activo utiliza armazenamento em memória durante a sessão e sincronização autenticada com Cloudflare D1. Identidade, autenticação, sessões e autorização são responsabilidade exclusiva do Obsidian; o Engine não mantém provedor paralelo nem fallback de identidade.

**Estado arquitectural:** o Finance publicado usa o caminho D1. Dados financeiros legados encontrados apenas no navegador são detectados e preservados para importação explícita; não são apagados nem tratados como sincronizados até a gravação remota ser confirmada.

## Domínio e importações canónicas

O código de domínio da arquitetura financeira modular fica organizado por responsabilidade em `Finance/src/domain/core/`, `planning/`, `credit/`, `operations/`, `analytics/` e `migration/`. Consumidores internos devem importar diretamente desses diretórios. Não são permitidas fachadas de reexportação no nível `Finance/src/domain/`.

Os importadores de formatos históricos são fronteiras explícitas de migração. Não devem ser carregados como implementações alternativas em tempo de execução.

## Dados remotos e HUB

O Obsidian é a autoridade exclusiva de identidade, autenticação, sessões, memberships, assinaturas e pagamentos, com persistência de contas no Cloudflare D1 #7. Os registos financeiros e backups cifrados do Finance ficam no D1 `southstabr_finance_clean`, acessado diretamente pelo Worker Obsidian. Não existe Worker Finance intermediário: o cliente chama o endpoint público do Obsidian, que aplica autenticação, autorização, capacidade, idempotência e acesso ao D1. O Personal Dictionary permanece exclusivamente local no navegador, com importação e exportação manuais; sua verificação de membership usa o Core ingress → Obsidian → Core provider. Toda a identidade e autorização são fornecidas exclusivamente pelo Obsidian.

Na inspeção atual, as tabelas de conteúdo estavam vazias. Nenhuma migração remota de conteúdo foi executada durante esta auditoria.

## Validação operacional

- `npm test`: regras de domínio, contratos e migrações cobertos pelos testes Node.
- `npm run check`: sintaxe, grafo de importações e guardrails CSS.
- `npm run test:e2e`: navegação e interface do site servido a partir de `Finance/index.html`.

Um teste Node aprovado sobre `Finance/src/app.js` não comprova que esse módulo esteja no runtime publicado. A validação de produção deve sempre partir do entrypoint real.
