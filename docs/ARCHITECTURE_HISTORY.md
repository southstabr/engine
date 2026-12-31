# Registros históricos de arquitectura e migração

> **Arquivo de referência histórica. Não descreve a arquitetura operacional atual e não deve ser usado como instrução de implementação.**
>
> A fonte canónica da arquitetura e dos pontos de entrada atuais é [docs/ARCHITECTURE.md](ARCHITECTURE.md). O runtime publicado e os limites de migração estão descritos ali. Os nomes de produtos, snapshots, números de versão e caminhos abaixo são preservados exclusivamente para rastreabilidade de origem e migrações antigas.


---

## Planeamento arquitetural inicial

Arquivo original: `docs/ARCHITECTURE_V1.md`.

# Arquitectura-alvo — Porquinho Financeiro V1

## Princípios

- Exactamente 15 módulos de produto; módulos não são bases de dados independentes.
- Um estado canónico, um livro universal e um motor analítico partilhado.
- Domínio financeiro independente da interface e do armazenamento.
- Operações críticas transaccionais, idempotentes e auditáveis.
- Projecções e listas nunca alteram o livro realizado.
- Persistência local-first, com versões explícitas e recuperação segura.
- A interface não contém regras contabilísticas.

## Estrutura de projecto

```
src/
  app/
    bootstrap.js
    module-registry.js
    navigation.js
    state-controller.js
  domain/
    money/
    dates/
    ledger/
    accounts/
    income/
    commitments/
    recurrence/
    budgets/
    credit/
    vault/
    goals/
    shopping/
    protection/
    analytics/
    integrity/
  application/
    commands/
    queries/
    services/
  infrastructure/
    storage/
    migrations/
    backup/
    export/
    audit/
  analytics/
    forecast/
    scenarios/
    anomaly-detection/
    recommendations/
  ui/
    components/
    modules/
      overview/
      intelligence/
      cashflow/
      occasional-income/
      income-work/
      financial-protection/
      budget/
      commitments/
      routines/
      calendar/
      shopping/
      vault/
      goals-projects/
      credit-assets/
      administration/
    charts/
    styles/
tests/
  unit/
  integration/
  migration/
  scenarios/
docs/
```

## Contratos arquitectónicos

### Domínio
Contém entidades, tipos, invariantes e funções puras. Não importa DOM, localStorage, componentes ou módulos de interface.

### Aplicação
Orquestra comandos e consultas. Um comando valida permissões e pré-condições, executa a alteração de forma atómica, grava auditoria e persiste uma única vez.

### Infraestrutura
Implementa adaptadores de armazenamento, versionamento, migrações, backup, recuperação e exportação. Não decide regras de negócio.

### Analytics
Consome uma fotografia imutável do estado canónico. Não grava movimentos nem corrige registos. Toda projecção devolve premissas, horizonte, amostra, confiança descritiva e limitações.

### UI
Cada módulo é uma composição de componentes e casos de uso. Componentes partilhados não duplicam cálculos. O registo de módulos define exactamente os 15 destinos principais; configurações e subáreas pertencem ao módulo 15 ou ao módulo proprietário.

## Modelo canónico

- `Account`: conta real monitorizada, moeda, tipo, saldo de abertura e estado.
- `Transaction`: receita, despesa ou transferência; valor inteiro em centavos; data efectiva; classificação; conta(s); origem; estado; referências idempotentes.
- `IncomeSource` e `IncomeOccurrence`: fonte, frequência, calendário previsto e confirmação efectiva.
- `Commitment`: obrigação com vencimento, estado, recorrência opcional e histórico de adiamentos/pagamentos.
- `CreditCard`, `CardPurchase`, `CardInvoice`, `CardPayment`: entidades separadas com ligações explícitas ao livro.
- `VaultAllocation`: atribuição protegida coberta por saldo real e associada a transferências do livro.
- `BudgetLimit`: limite analítico, nunca um saldo ou transferência.
- `Goal`, `Project`, `Envelope`, `SharedExpense`: organização e acompanhamento, sem contabilidade paralela.
- `ShoppingList`, `Product`, `PriceObservation`, `StockRecord`: planeamento sem despesa até confirmação do checkout.
- `AuditEvent`, `ForecastSnapshot`, `BackupManifest`: trilho, análise e recuperação.

## Fluxos financeiros invioláveis

1. Recebimento só altera saldo depois de confirmado e lançado no livro.
2. Transferência é um evento atómico com origem e destino distintos; não entra em receitas/despesas.
3. Aporte/resgate de cofre é uma transferência idempotente; actualização da alocação e do livro ocorre na mesma operação.
4. Compra de cartão reconhece consumo e aumenta dívida; pagamento liquida dívida/factura sem reconhecer novamente o consumo.
5. Previsões de renda, compromissos e recorrências são eventos derivados, não transacções.
6. Orçamento, meta, envelope e lista de compras não criam dinheiro nem alteram saldo.
7. Saldo é saldo de abertura mais movimentos válidos até à data de referência.
8. Exclusão/cancelamento mantém trilho auditável e impede reaplicação acidental.

## Persistência e migração

- Chave de armazenamento com namespace próprio e envelope versionado.
- Leitura separada da validação: estado corrompido gera modo de recuperação, não estado vazio silencioso.
- Migração pura: versão N para N+1, sem efeitos laterais.
- Antes da migração: backup bruto da origem.
- Depois da migração: validar IDs, relações, contagens, totais por conta e totais por competência.
- Só confirmar nova versão após todas as verificações.
- Backup JSON inclui manifesto, versão do esquema, versão da aplicação, data de exportação e checksums por secção.
- CSV é exportação de leitura, nunca formato primário de restauração.
- Retenção de 36 meses conserva agregados por competência e uma reconciliação explícita dos saldos; nunca elimina um período não liquidado.

## Qualidade e testes

Cada domínio deve ter testes unitários de invariantes e testes de cenário que atravessem comandos, armazenamento e fotografia analítica. A UI só é aceite quando todas as acções visíveis executam casos de uso reais e os testes de navegação cobrem os 15 módulos em desktop e telemóvel.



---

## Notas da interface e navegação

Arquivo original: `docs/ARCHITECTURE_V2.md`.

# FINANCE · Banking interface architecture

## Product structure

FINANCE has three primary destinations:

- **Home** — confirmed balance, account summary, recent activity, contextual shortcuts and useful recommendations.
- **Accounts** — accounts, cards and credit, cash flow, assets, statements and account records.
- **Planning** — budgets, payments, recurring activity, calendar, goals, income, protection, purchases and financial intelligence.
- **More** — settings, learning, data administration and secondary utilities. More is a separate destination, not a fourth financial dashboard.

The fifteen registered modules include Home and fourteen financial feature centres grouped beneath Accounts and Planning. Contextual navigation is allowed inside a centre, but the primary navigation remains limited to Home, Accounts and Planning.

## Interface rules

1. A feature shortcut opens a complete centre, not a one-action destination.
2. Each centre owns its own overview, specialised views and saved-record register.
3. **All records** is a register of actual saved data. It must never render the former list of empty tools, generic cards, repeated descriptions or one Add button per unused collection.
4. **New record** opens a searchable, contextual record-type picker. The selected type opens its own field definition and validation. No generic form may be reused for unrelated records.
5. Empty record types remain hidden from the register. A single empty state explains how to create the first record.
6. Advanced workflows belong in the relevant centre's **Tools** view, not in a global catalogue or an unbounded page.
7. The interface must remain compact, responsive and legible. Avoid excessive vertical scrolling, horizontal overflow, decorative empty cards and full-screen modal panels.
8. The old renderWorkspace catalogue is not part of the application render path. Workspace definitions remain as a data/form registry so existing records and specialised forms can be managed without exposing the old presentation.

## Source layout

- src/app.js: application composition, navigation, state and event wiring.
- src/app/navigation/: three primary destinations and feature-centre routing.
- src/app/banking-hub-renderer.js: feature-centre overviews and specialised banking views.
- src/app/financial-records-renderer.js: unified saved-record registers across feature centres.
- src/app/workspace-panels.js: record-type definitions and field contracts.
- src/app/workspace-ui.js: compatibility accessors for workspace record definitions and collections; not a page renderer.
- src/app/settings/: persistent display preferences and settings.
- src/application/: commands and use-case orchestration.
- src/domain/core/: money, accounts, ledger and canonical financial state.
- src/domain/planning/: income occurrences, commitments and planning rules.
- src/domain/credit/: cards, credit, assets and related calculations.
- src/domain/operations/: recurring operations, bills, utilities and inventory.
- src/domain/analytics/: derived snapshots, projections and financial intelligence.
- src/domain/migration/: import, normalisation and compatibility with existing records.
- src/infrastructure/: local persistence, validation, backup and recovery.
- tests/ and e2e/: domain, regression, accessibility, navigation and browser tests.

## Financial invariants

1. The canonical ledger remains the source of truth for confirmed financial movements.
2. Money is stored as integer cents.
3. Pending and forecast entries never increase confirmed balances.
4. Internal transfers are not income or expenses.
5. Credit-card payments do not duplicate the original purchase.
6. Contributions and withdrawals are represented as transfers where appropriate, not duplicate income/expense entries.
7. Historical records, audit events, migration data and backups must be preserved during interface refactors.
8. No interface-only refactor may silently alter persisted schemas or financial calculations.

## Navigation and view behaviour

The global utility navigation remains separate from the three primary destinations. More contains Settings and Learning, while Statements remain part of Accounts/Activity. The selected feature centre must retain its own contextual tab when a record is created, edited or deleted.

Accounts > All records is a compact register of accounts, cards, assets and ledger activity. Other centres show their own core records together with saved operational records relevant to that centre. The register is not a form catalogue.

Specialist tools such as debt simulation, card charges, meter readings, recurring batch generation, stock movements and forecast simulation are exposed inside the centre responsible for them. These operations must preserve their existing domain commands and audit behaviour.

## Validation

Before declaring a full interface migration complete, run:

- npm test
- npm run check
- npm run audit:important
- npm run audit:areas
- npm run test:e2e

GitHub Actions must complete successfully. A syntax check or unit-test pass alone is not a complete browser validation.



---

## Registo histórico de implementação

Arquivo original: `docs/IMPLEMENTATION_STATUS_V1.md`.


# Porquinho V1 · Estado de implementação

Última actualização: 16/12/2026.

**Estado vigente:** as pendências descritas nas secções históricas abaixo foram trabalhadas nas actualizações posteriores. Para o estado actual e a evidência de validação, prevalece a secção final “Fecho da validação”.

## Implementado nesta fase

- Estado canónico Schema V4 com `financialWorkspace` para os domínios V10/PFX/V11/V12/V14/V15.
- Migrações aditivas V1 → V2 → V3 → V4.
- Importador V10 com preservação integral do objecto original, conversão das movimentações reconhecidas, perfil salarial V16, protecção por choque de renda, histórico de auditoria e modos de disciplina legados.
- Preservação separada de categorias, entradas pendentes, assinaturas, rotinas, calendário, obrigações anuais, mercado, compras, preços, stock, planos, partilhas, educação, cenários, ofertas, atrasos, serviços, cartões, utilidades, leituras, activos, passivos, fechos, modos e arquivo.
- Distribuição dos nove ecrãs antigos pelos quinze módulos canónicos.
- Matriz testável com 116 acções legadas, cada uma com destino único.
- Interface substituída por áreas operacionais com formulários específicos nas quinze áreas, colecções locais, criação/edição/exclusão com registo de auditoria e estados vazios accionáveis.
- Simulador de trajectória baseado na média dos três meses mais recentes e nas hipóteses de variação de rendimento/despesa.
- Acções antes confinadas aos domínios expostas na interface para despesas de projectos e reavaliação de activos.
- Geração em lote, idempotente e pendente de todos os períodos vencidos de recorrências, com tratamento de datas de fim de mês.
- Planos de parcelamento no cartão com taxa mensal simples explícita, distribuição exacta de centavos, parcelas pendentes e reserva do limite.
- Ciclos de cartão calculados por data de compra, com fecho e vencimento.
- Stock com movimentos de entrada/consumo, impedimento de saldo negativo, despesa ligada ao livro nas compras e histórico de preços.
- Motor de previsão com janela histórica de 12 meses, médias móveis recentes, cenários de variação e indicação de confiança conforme os meses com actividade.

## Ainda não concluído

A distribuição e preservação não equivalem à reimplementação de cada acção. Permanecem em aberto: edição/reversão auditável de movimentos financeiros canónicos; liquidação de parcelas e alocação de pagamentos por factura; juros rotativos/compostos e encargos reais; reconciliação de leituras e atrasos domésticos; gestão de stock por lote/validade e ajustes auditáveis; inteligência sazonal e intervalos estatísticos; reconciliação campo a campo dos esquemas V16/V17 ainda não reconhecidos; e validação manual em dispositivos físicos.

O payload legado integral permanece em `financialWorkspace.legacySource`. Dados não convertidos não são inventados nem silenciosamente descartados.

## Invariantes

- Previsões não entram no saldo até confirmação.
- Transferências não são receitas nem despesas.
- Pagamento de cartão não duplica despesas.
- Aportes para metas são transferências internas.
- Estado inválido ou formato não suportado nunca é substituído por estado vazio silenciosamente.


## Actualização de interface operacional · 16/12/2026

Os cartões “Conteúdos originais identificados”, as listas de cabeçalhos, os chips de nomes de colecções e as prévias de registos deixaram de ser renderizados nos módulos. O inventário V16.3 permanece apenas como metadado de auditoria e documentação.

As áreas operacionais usam formulários associados às colecções de trabalho. Registos destas colecções podem ser criados, editados e excluídos; cada alteração acrescenta uma entrada ao auditLog. O simulador de inteligência apresenta cenários de saldo a partir da média dos últimos três meses, com variações parametrizáveis. Orçamentos mostram consumo calculado por despesas confirmadas. Projectos permitem lançar despesas no livro universal e activos permitem registar reavaliações.

Limites desta fase: os formulários genéricos das colecções históricas não substituem toda a lógica específica de cada acção V16.3. A previsão é uma estimativa simples, não um modelo sazonal/estatístico avançado. Ainda faltam os ciclos completos de facturas e juros, geração automática de todas as recorrências vencidas, reconciliação de todos os campos legados não reconhecidos e ensaios manuais em dispositivos físicos. Os testes de navegador cobrem os quinze módulos e os fluxos automatizados disponíveis, mas não equivalem a validação física em todos os telemóveis.


## Actualização de operações avançadas · 16/12/2026

A área Rotinas agora permite gerar em lote todas as ocorrências vencidas até uma data escolhida. As ocorrências são idempotentes e permanecem pendentes para confirmação; a operação não credita nem debita o saldo automaticamente. O motor trata frequências diárias, semanais, quinzenais, mensais, trimestrais e anuais, incluindo datas ancoradas no fim do mês.

A área Crédito e património permite criar planos de parcelamento com cálculo de juros simples mensal declarado, distribuição exacta dos centavos e reserva de limite para parcelas futuras. Os ciclos de cartão são determinados pela data de compra e pelos dias de fecho/vencimento. Compras parceladas são lançamentos pendentes no livro e não entram no saldo confirmado.

A área Compras e abastecimento permite registar entradas e consumo de stock. Compras geram uma despesa confirmada e uma observação no histórico de preços; consumo reduz stock sem inventar uma despesa adicional. Quantidade negativa é bloqueada.

A previsão usa até doze meses de movimentos confirmados, exclui transferências e pendências, projecta até 36 meses e indica quando a amostra é insuficiente ou fraca. Não deve ser interpretada como aconselhamento nem como previsão estatística garantida.

Ainda exige validação adicional: alocação de pagamentos a facturas específicas, taxas de juros compostos/rotativos e encargos reais de emissores, importação de facturas externas, contagem de stock por lote/validade e reconciliação semântica dos campos V16/V17 não reconhecidos. Os dados legados brutos continuam preservados para não perder conteúdo.


A importação V16.3 também converte o perfil salarial legado em fonte de renda quando não há uma fonte equivalente, converte os parâmetros de segurança de renda num plano de protecção e preserva o histórico de auditoria e os modos de disciplina. As chaves de origem não reconhecidas são sinalizadas e o payload bruto completo permanece guardado. A reconciliação semântica de cada estrutura não reconhecida ainda não é considerada concluída.


## Complemento de funcionalidades V16.3 · 16/12/2026

### Concluído nesta etapa
- Módulo 14: cadastro de cartões agora guarda banco/emissor, finalidade (uso geral, online, presencial ou reserva) e indicação de cartão principal.
- A criação de um novo cartão principal retira essa indicação dos cartões anteriores, mantendo apenas um principal.
- Módulo 14: cartões podem ser arquivados e reactivados sem apagar compras, pagamentos ou histórico.
- Módulo 14: o painel apresenta limite total, crédito disponível estimado, utilização, compras e pagamentos do mês de referência e saldo acumulado em aberto.
- Módulo 14: simulador de amortização compara Avalanche e Bola de Neve, utiliza taxa anual quando informada e mantém compatibilidade com registos antigos que só possuem taxa mensal.
- A simulação de amortização é não-mutável: não altera saldos nem cria pagamentos.
- Foram adicionados testes unitários para metadados e ciclo de vida dos cartões, cálculo de factura e estratégias de amortização.

### Ainda exige implementação ou validação
- Os campos de finalidade e emissor dos cartões ainda não substituem uma integração com o emissor; o limite disponível continua estimado pelo livro local.
- A alocação de pagamentos parciais a facturas/ciclos específicos ainda precisa de uma modelação própria.
- Juros rotativos/compostos, encargos, multas e regras reais do emissor continuam fora do cálculo de factura.
- A simulação de amortização usa pagamentos mínimos e taxa anual/mensal informada; não é um calendário contratual de credor e não executa pagamentos.
- A edição completa do perfil do cartão e a remoção segura de cartões ainda não estão expostas na interface.
- A bateria de testes adicionada ainda precisa de execução no ambiente de CI; os resultados não foram presumidos.

- Módulo 02: painel analítico operacional com ticket médio, pequenos gastos dos últimos 30 dias, variação mensal, ranking de categorias, resumo em blocos semanais e evolução de seis meses. Apenas despesas confirmadas entram nos cálculos; transferências e pendências são excluídas.
- Foram acrescentados testes de renderização analítica que verificam a exclusão de movimentos pendentes e transferências.
- A verificação automática foi configurada em GitHub Actions para executar os testes e verificações sintácticas em pushes e pull requests. Ainda não foi possível confirmar uma execução do workflow nesta sessão.

- Módulo 08: contas domésticas agora permitem pagamentos parciais ou integrais, por conta não creditícia ou cartão activo, com cada pagamento ligado a um movimento confirmado no livro universal.
- O saldo em aberto e o estado da conta doméstica são recalculados após cada pagamento; pagamentos acima do saldo e identificadores duplicados são recusados.
- Foram acrescentados testes para pagamentos parciais, liquidação total, prevenção de duplicidade e pagamento com cartão.
- Ainda falta transportar automaticamente saldos domésticos vencidos para ciclos seguintes e reconciliar leituras de contador com valores facturados.

## Reconciliação operacional e lacunas fechadas (16/12/2026)

- Cartões: facturas agrupadas por data real de fecho, pagamentos associados a ciclo específico ou FIFO para registos antigos; juros rotativos mensais compostos e multa por atraso calculados a partir do saldo histórico em aberto. Facturas liquidadas até ao vencimento não recebem encargos.
- Contas domésticas: transporte em cadeia dos saldos não pagos mês a mês, sem replicar pagamentos anteriores; pagamentos feitos a partir de uma referência antiga são encaminhados para o ciclo actualmente activo. O transporte é executado na abertura da aplicação e pode também ser solicitado manualmente.
- Contadores: leituras sucessivas por contador calculam consumo; reconciliação compara consumo e valor estimado com a factura, guardando diferenças e estado.
- Inventário: entrada de lotes com custo e validade, despesa ligada ao livro, consumo FEFO (primeiro a expirar, primeiro a sair), bloqueio de lotes expirados e relatório de validade.
- Livro universal: edição substitui o registo anterior sem apagar a linhagem; reversão cancela a movimentação no saldo e guarda motivo e snapshot no histórico de auditoria.
- Inteligência: médias sazonais por mês do calendário, desvio-padrão e intervalo descritivo aproximado de 95%; o sistema assinala quando a amostra é insuficiente.
- Migração: perfis de cartão e leituras de contador V16/V17 normalizados; cópia integral da origem legada continua preservada para reconciliação posterior.
- Interface: ferramentas operacionais ligadas nos módulos Compromissos, Compras, Fluxo, Inteligência e Crédito; configuração de juros e multa no cadastro de cartão; pagamento por ciclo no formulário de liquidação.
- Verificação: testes unitários/regressão e verificação sintáctica executados com sucesso no commit 6d5c3d5ef29bcf19b25143c820148b7bf5da9015. Testes E2E e viewport móvel estão em execução no workflow correspondente; não declarar validação visual final até à conclusão.

## Fecho da validação

- Edição e reversão de pagamentos domésticos também actualizam o ciclo de factura associado; se a conta já foi transportada, a alteração é propagada ao saldo do ciclo activo.
- Reversão de compra de inventário encerra o lote e retira a entrada revertida do stock disponível; compras de lotes já consumidos ficam protegidas contra reversão destrutiva.
- Migração V16/V17 normaliza também facturas, histórico de pagamentos, lotes, quantidades e datas de validade, mantendo a cópia bruta de origem.
- A criação de cartão mantém o emissor opcional e inicia juros rotativos/multa em zero, sem exigir valores artificiais para concluir o cadastro.
- **Validação concluída no commit 3871a6c42693d352bf3db6095ad9496bbc2154dd:** npm test, npm run check e npm run test:e2e passaram. A suite Playwright executou em Chromium desktop e mobile, incluindo os fluxos de leitura de contador e recebimento de lote em viewport móvel.



---

## Inventário histórico de módulos

Arquivo original: `docs/MODULE_REGISTRY_V1.md`.

# Registo canónico dos 15 módulos

O registo de navegação da V1 deve conter exactamente estes 15 módulos, nesta ordem. Subáreas não contam como módulos de primeiro nível.

| Ordem | ID técnico | Rótulo |
|---:|---|---|
| 01 | `overview` | Visão geral |
| 02 | `intelligence` | Inteligência financeira |
| 03 | `cashflow` | Fluxo financeiro |
| 04 | `occasional-income` | Entradas avulsas |
| 05 | `income-work` | Renda e trabalho |
| 06 | `financial-protection` | Protecção financeira |
| 07 | `budget` | Orçamento |
| 08 | `commitments` | Compromissos |
| 09 | `routines` | Rotinas e assinaturas |
| 10 | `calendar` | Calendário financeiro |
| 11 | `shopping` | Compras e abastecimento |
| 12 | `vault` | Cofre e reservas |
| 13 | `goals-projects` | Metas e projectos |
| 14 | `credit-assets` | Crédito e património |
| 15 | `administration` | Administração e integridade |

Tutoriais, modais, filtros, páginas de detalhe e painéis analíticos são subáreas ou componentes. Não devem aparecer como destinos principais adicionais.



---

## Inventário funcional de importação

Arquivo original: `docs/REBUILD_V1_INVENTORY.md`.

# Inventário de reconstrução — Porquinho Financeiro

**Destino:** Porquinho Financeiro V1, exactamente 15 módulos.  
**Referência histórica principal:** V16.3 (commit `445722533f9cfef1ee9ad94269fc332fcfb27a37`).  
**Referência funcional extraída mais recente:** V17.1 (commit `d5ae470a604fb4f06ae3b3310b3659984fd99455`).  
**Implementação activa em `main`:** fundação FINANCIAL Power 1.0 publicada em 16/12/2026. Ainda não representa o escopo funcional completo descrito neste inventário.

## 1. Leitura da referência

A V16.3 foi publicada como um ponto de entrada HTML com um payload JavaScript comprimido e incorporado no próprio documento. A evolução V17.1 permite auditar os comportamentos em fontes separadas: `js/app.js`, `js/porquinho-v13.js`, `js/porquinho-v15.js`, `js/financial-engine.js`, `js/porquinho-v16.js`, `js/responsive.js` e `js/navigation-hub.js`.

A V17.1 tinha 15 contentores de vista, mas a sua navegação e agrupamento não correspondiam à nova taxonomia pedida. A presença de 15 vistas antigas não significa que os 15 novos módulos estejam concluídos.

## 2. Inventário funcional de origem

### Núcleo e livro
- Estado base: configurações, saldos de abertura, salário de referência, fontes de renda, categorias, transacções, entradas avulsas pendentes, orçamentos, compromissos, metas, assinaturas, rotinas, exclusões de ocorrências, produtos, carrinho, histórico de compras, obrigações anuais e dados financeiros avançados.
- Livro: receitas, despesas e transferências; data, montante em cêntimos, descrição, observação, conta, categoria, subcategoria, origem e chaves de ligação.
- Contas históricas: conta principal e cofrinho; cartões aparecem como contas especiais com prefixo `credit:`.
- Operações de metas: aportes e retiradas geram transferências no livro, com vínculo à meta.
- Entradas avulsas: pendentes e revistas; conferência pode associar gastos e saldo restante; apenas o valor efectivamente confirmado é integrado no livro.
- Renda: múltiplas fontes, estados activa/interrompida/perdida, frequências mensais, duas vezes no mês, semanais, quinzenais, anuais e variáveis, ocorrências e confirmação de recebimento.

### Planeamento e obrigações
- Orçamentos mensais por categoria, modos de limite e estimativas adaptativas.
- Compromissos previstos, pagamentos únicos e recorrentes, adiamento, pagamentos anuais e histórico de ocorrências.
- Assinaturas e rotinas por dias do mês, com pausa, retoma, exclusão e preservação dos pagamentos já registados.
- Calendário financeiro com ocorrências previstas, pagas, ignoradas e vencidas.
- Contas domésticas de água e energia, leituras, pagamentos parciais, alocações por competência, reconciliação de atrasados e correcções de ciclos.
- Compras e abastecimento: produtos, lista/carrinho, quantidades, unidades, preço unitário, checkout, histórico, preços e correcções, estoque, fila de compras e lista de desejos.

### Protecção, património e projectos
- Protecção de renda: estimativa de despesas essenciais, reserva, simulação de perda/redução de renda, interrupção de fonte e plano de acção com tarefas, responsáveis, prioridades e prazos.
- Cartões de crédito: cartões, limites, utilização, compras, facturas, pagamentos e ligação ao livro.
- Planos de compra e parcelamento: preço à vista, desconto, preço final, entrada, parcelas, taxas, manutenção, horizonte de propriedade, comparação de custo de oportunidade e registo de pagamentos.
- Metas/cofrinhos, prioridade, alvo, prazo, distribuição simulada, aporte e resgate.
- Projectos, envelopes, obrigações familiares, despesas partilhadas, acertos entre pessoas, ofertas e atrasos de recebimento.
- Casos de educação/investimento pessoal e simulações de decisão.

### Inteligência e administração
- Motor financeiro transversal com fotografia partilhada, contextos por módulo, subscrição/invalidação de cache e cenários.
- Previsões até 12 meses, cenários, robustez por mediana/MAD, tendência Theil–Sen, sazonalidade com encolhimento, dispersão e faixas de incerteza.
- Estabilidade e dependência da renda, taxa de realização suavizada, concentração de fontes, reserva, cobertura, pequenas despesas, recorrências, excesso de orçamento, colisões de compromissos e padrões suspeitos.
- Auditoria de qualidade, possíveis duplicidades, IDs repetidos, categorias órfãs, compromissos incompletos, metas sem cobertura e datas/valores inválidos.
- Alertas configuráveis, recomendações, histórico de revisão, backup JSON, importação validada, exportação CSV, snapshots de desfazer e trilho de auditoria.
- Retenção de 36 meses: a implementação V15 agrega transacções antigas por mês/categoria/tipo e ajusta saldos de abertura antes de compactar o livro; preserva pagamentos de cartão/utilidades que ainda não estejam liquidados.

## 3. Correspondência obrigatória: exactamente 15 módulos

| Nº | Módulo V1 | Origem funcional a preservar | Responsabilidade canónica V1 |
|---:|---|---|---|
| 01 | Visão geral | `renderDashboard`, resumos de calendário, métricas e gráficos V16 | Painel consolidado; gráficos gerais apenas aqui. |
| 02 | Inteligência financeira | `financial-engine.js`, `porquinho-v16.js`, previsão e diagnóstico | Uma fotografia analítica partilhada, cenários, incerteza, anomalias e recomendações. |
| 03 | Fluxo financeiro | `transactions`, `renderMovements`, importação/exportação CSV | Livro universal e única fonte de verdade para movimentos realizados. |
| 04 | Entradas avulsas | `pendingIncome`, conferência e reconciliação | Recebimentos extraordinários, pendentes, confirmados e reconciliados. |
| 05 | Renda e trabalho | `incomeSources`, perfis, ocorrências, ofertas e histórico | Fontes de renda e confirmação de recebimentos. |
| 06 | Protecção financeira | `incomeSafety`, `modes`, cenários de choque e `recoverySteps` | Reserva, capacidade de sobrevivência e planos de resposta. |
| 07 | Orçamento | `budgets`, modos de limite, premissas adaptativas | Limites de acompanhamento por categoria/subcategoria. |
| 08 | Compromissos | `plannedPayments`, obrigações anuais, adiamentos e parcelas | Obrigações com estados e ciclo de vida explícitos. |
| 09 | Rotinas e assinaturas | `subscriptions`, `routines`, auditoria e lembretes | Regras de recorrência; previsões não lançam despesas. |
| 10 | Calendário financeiro | ocorrências de renda, compromissos, recorrências e calendário de utilidades | Agenda cronológica derivada das fontes canónicas. |
| 11 | Compras e abastecimento | produtos, carrinho, histórico, preços, stock, filas e desejos | Listas/simulações isoladas até ao checkout confirmado. |
| 12 | Cofre e reservas | contas monitorizadas, metas protegidas, aportes/resgates e piso de reserva | Alocação coberta e transferências únicas no livro. |
| 13 | Metas e projectos | metas, projectos, envelopes, partilhas e obrigações familiares | Acompanhamento de objectivos sem duplicar lançamentos. |
| 14 | Crédito e património | cartões, facturas, utilidades, planos parcelados, activos/passivos e amortização | Modelo explícito de dívida, consumo, factura e pagamento. |
| 15 | Administração e integridade | configurações, categorias, saldos de abertura, retenção, auditoria, backups e recuperação | Gestão do sistema, validação e recuperação segura. |

## 4. Achados técnicos confirmados na V17.1

1. `js/app.js` tinha aproximadamente 628 KB e 2.500 linhas, concentrando estado, persistência, migração, interface, eventos, cálculos e formulários.
2. A aplicação carregava sete scripts clássicos numa ordem obrigatória e oito folhas CSS. Extensões consultavam funções e estado globais, o que criava acoplamento implícito.
3. A navegação antiga utilizava sidebar e agrupamentos de vistas; a V1 deve usar navegação horizontal no desktop e barra inferior fixa, apenas com ícones, no telemóvel.
4. O estado histórico usava `porquinho.financeiro.v4`, com fallback para `porquinho.financeiro.v3`, e declarava `SCHEMA_VERSION=10`.
5. A rotina de leitura antiga definia a versão do esquema no estado carregado e, em falha de leitura, devolvia um estado inicial em memória. A chave original não era necessariamente apagada, mas a interface podia aparentar estar vazia. A V1 deve mostrar um estado de recuperação explícito e nunca apresentar dados vazios como se fossem uma leitura bem-sucedida.
6. A retenção V15 usava uma janela de 36 meses e compactava o livro em resumos mensais, ajustando os saldos de abertura. A nova implementação deve preservar a semântica contabilística e auditar a compactação antes de a executar.
7. O motor V17.1 já continha uma bateria relevante de testes sobre transferências, metas sem cobertura, valores extremos, compromissos, cartões, duplicidades, entradas pendentes, cenários e ausência de mutação. Esses casos são requisitos de regressão, não devem ser descartados.
8. A primeira fundação publicada em V1 simplificou o produto para seis vistas e não implementa os domínios avançados. Ela é apenas uma base técnica transitória e não satisfaz o resultado final solicitado.

## 5. Riscos e correcções obrigatórias

- **Fonte de verdade única:** nenhum módulo pode manter uma segunda cópia contabilística de receitas, despesas ou transferências.
- **Cartões:** compra, reconhecimento de consumo, geração de factura e pagamento precisam de eventos relacionados e regras de contabilização explícitas.
- **Metas:** valores alocados não podem exceder o saldo real coberto; aporte/resgate e alteração da meta devem ser atómicos.
- **Recorrências:** cada ocorrência tem chave idempotente estável; gerar previsão nunca cria transacção.
- **Compromissos:** adiar altera vencimento/estado, não o estado de pagamento.
- **Migração:** detectar formato, validar integralmente, gerar cópia de segurança, migrar em memória, comparar contagens e saldos, só então confirmar a nova versão.
- **Retenção:** arquivar apenas períodos fechados e liquidados; conservar agregados auditáveis, IDs/chaves de referência e reconciliação dos saldos.
- **Falhas de armazenamento:** bloquear operações que não possam ser persistidas; nunca substituir dados inválidos por um estado vazio silenciosamente.
- **Projecções:** indicar premissas, observações disponíveis, horizonte e limitações; ausência de dados deve resultar em “insuficiente”, não em números fabricados.

## 6. Critério de conclusão da auditoria

A auditoria de referência está suficientemente mapeada para iniciar a extracção do domínio, mas não equivale à conclusão da reconstrução. Cada domínio deverá ter modelo, serviço, validação, testes unitários e testes de integração antes de ser ligado à interface dos 15 módulos.



---

## Mapa de funcionalidades de origem

Arquivo original: `docs/V16_3_CONTENT_DISTRIBUTION.md`.

# Distribuição integral de conteúdo: V16.3 para os 15 módulos

Fonte de referência: `porquinho_financeiro_v16_3_centro_analitico_compacto.html`. Este documento e a matriz executável registam os destinos funcionais atribuídos aos conteúdos identificados durante a análise do projecto. A cobertura dos títulos não deve ser confundida com uma auditoria integral de cada comportamento interno nem com a migração campo a campo de todos os dados.

## O que existia na origem

A navegação apresentava seis botões, mas o produto continha nove vistas completas: `dashboard`, `movements`, `planning`, `intelligence`, `recurring`, `income`, `occasional`, `vault` e `settings`. A auditoria identificou ainda 116 identificadores estáticos de acção `data-action`. O inventário de origem também inclui cabeçalhos, subsecções dinâmicas e camadas de versão V11 a V16.

## Distribuição dos quinze módulos

### 01. Visão geral (`overview`)

**Origem principal:** dashboard.

Painel mensal consolidado, caixa, tendências e actividade recente.

- **Resultado e posição financeira:** Receitas, despesas, resultado, saldos por conta, liquidez livre, património estimado e taxa de poupança.
- **Composição do consumo:** Categorias, maiores despesas, limites em acompanhamento e comparação entre períodos.
- **Calendário resumido:** Salário previsto, recebimentos, compromissos, assinaturas, rotinas, cartões e contas domésticas.
- **Actividade e memória:** Movimentações recentes, compras recentes, acontecimentos e fecho do período.

### 02. Inteligência financeira (`intelligence`)

**Origem principal:** intelligence.

Motor analítico transversal com previsões, cenários, estabilidade, alertas e recomendações.

- **Previsões e trajectórias:** Projecções de saldo de 3 a 12 meses, tendência, sazonalidade, liquidez livre e intervalos de incerteza.
- **Cenários e stress tests:** Cenários conservador, moderado e optimista; queda de renda, aumento de despesas e comparação de decisões.
- **Estabilidade e resiliência:** Cobertura da reserva, taxa de poupança, concentração da renda, peso dos compromissos e meses críticos.
- **Comportamento de despesas:** Pequenos gastos, despesas repetidas, variação do custo de vida, ticket médio, ranking e limites adaptativos.
- **Alertas e recomendações:** Anomalias, colisões de calendário, vencimentos, alertas de qualidade e acções sugeridas.
- **Integridade analítica:** Conciliação previsto versus realizado, confiabilidade dos recebimentos e limites dos dados.

### 03. Fluxo financeiro (`cashflow`)

**Origem principal:** movements.

Livro universal de receitas, despesas e transferências, com classificação, procura e controlo de alterações.

- **Livro de movimentos:** Criar, consultar, editar, filtrar, procurar e classificar receitas, despesas e transferências.
- **Classificação e qualidade:** Categorias, subcategorias, notas, origem, despesas partilhadas e metadados.
- **Conciliação e reversão:** Movimentos ligados a pagamentos, entradas, metas, cartões, compras e projectos.
- **Exportação do período:** Exportação CSV por período e pesquisa global.

### 04. Entradas avulsas (`occasional-income`)

**Origem principal:** occasional.

Recebimentos não recorrentes em conferência, confirmados e reconciliados sem duplicação.

- **Registar uma entrada:** Presentes, vendas, reembolsos, rendimentos extraordinários e trabalho pontual.
- **Aguardando conferência:** Dinheiro recebido mas ainda não confirmado como disponível; não entra no saldo.
- **Conferência de disponibilidade:** Quanto permanece, quanto foi consumido e despesas associadas à entrada.
- **Entradas conferidas:** Histórico, saldo restante e reconciliação posterior.

### 05. Renda e trabalho (`income-work`)

**Origem principal:** income.

Fontes recorrentes e variáveis, salário, contratos, propostas, rendimentos autónomos e atrasos.

- **Fontes e perfis de renda:** Emprego, contratos, trabalho autónomo, benefícios, frequência, datas, estado e histórico remuneratório.
- **Calendário de recebimentos:** Dia de pagamento, previsões por fonte, ocorrências e confirmação do valor recebido.
- **Ofertas e contratos:** Comparação de remuneração líquida, benefícios, custos, horas, duração e condições.
- **Serviços autónomos:** Clientes, serviços, receitas, custos associados, lucro e rendimento por hora.
- **Atrasos e divergências:** Recebimentos atrasados, esperado versus realizado, chegada e histórico.

### 06. Protecção financeira (`financial-protection`)

**Origem principal:** conteúdo repartido de outras vistas.

Reserva de segurança, cenários de perda/redução de renda e planos práticos de recuperação.

- **Reserva de emergência:** Meses de cobertura, despesas essenciais, piso de liquidez e lacuna de cobertura.
- **Choque de renda:** Simular perda total ou parcial de fonte, duração do choque e alternativas.
- **Modo de emergência e renda reduzida:** Orçamento essencial, corte discricionário e modo de contenção com premissas explícitas.
- **Plano de resposta:** Checklist, responsáveis, prioridades, prazos, progresso e revisões.

### 07. Orçamento (`budget`)

**Origem principal:** planning.

Limites por categoria, planeado versus realizado, envelopes e modos de disciplina.

- **Orçamento por categoria:** Limites mensais, subcategorias, consumo, restante e excesso.
- **Planeado versus realizado:** Comparação dos valores previstos com despesas confirmadas.
- **Envelopes e distribuição:** Alocação por envelope, categoria essencial, prioridade e importância.
- **Limites adaptativos:** Estimativas por histórico, perfil de disciplina e cenários.
- **Modos de disciplina:** Flexível, equilibrado, rigoroso e austeridade; modo automático ou manual.

### 08. Compromissos (`commitments`)

**Origem principal:** conteúdo repartido de outras vistas.

Obrigações únicas, anuais, familiares, contas domésticas e despesas com vencimento.

- **Compromissos a vencer:** Obrigações previstas, estado, vencimento, pagamento, adiamento e histórico.
- **Obrigações anuais:** Impostos, matrículas, seguros, renovações, manutenção e pagamentos anuais.
- **Obrigações familiares e partilhadas:** Despesas familiares, responsável, valor, vencimento, pagamento e acerto.
- **Contas domésticas:** Água, energia, gás, internet, telefone, aluguel, ciclos e valores fixos/variáveis.
- **Atrasos e saldo transportado:** Pagamentos parciais, saldos anteriores, abatimentos e reconciliação.

### 09. Rotinas e assinaturas (`routines`)

**Origem principal:** recurring.

Assinaturas, cobranças mensais, rotinas por dia, ocorrências recorrentes e auditoria de contratos.

- **Assinaturas e cobranças:** Valor, periodicidade, renovação, duração, utilização e prioridade.
- **Rotinas por calendário:** Despesas e tarefas por dia, semana, quinzena, mês ou ano.
- **Ocorrências e excepções:** Gerar, pagar, ignorar, saltar, reactivar ou reagendar sem duplicidade.
- **Auditoria de assinaturas:** Custo anualizado, redundância, utilidade, cancelamento e poupança.

### 10. Calendário financeiro (`calendar`)

**Origem principal:** conteúdo repartido de outras vistas.

Agenda cronológica unificada, derivada das fontes de renda e obrigações.

- **Calendário mensal:** Recebimentos, salário, compromissos, obrigações anuais, assinaturas e rotinas.
- **Radar de 7 dias:** Próximos vencimentos, entradas, pagamentos e colisões.
- **Agenda de cartões e utilidades:** Fecho, vencimento, facturas, ciclos domésticos e leituras previstas.
- **Lembretes personalizados:** Alertas por data, antecedência, gravidade e repetição.

### 11. Compras e abastecimento (`shopping`)

**Origem principal:** conteúdo repartido de outras vistas.

Planeamento de compras, abastecimento, pesquisa de preços, stock, listas e decisões de aquisição.

- **Produtos e abastecimento:** Catálogo, compras em massa, quantidades, unidades, preços e reposição.
- **Lista e carrinho:** Adicionar, remover, limpar, comparar e fechar compra com valores reais.
- **Histórico de preços:** Observações, evolução, correcções, comparação e inflação pessoal.
- **Stock e reposição:** Quantidade disponível, nível mínimo, consumo e produtos a repor.
- **Lista de desejos e pausa de impulso:** Compras desejadas, prioridade, justificativa, adiamento e reavaliação.
- **Planos de compra:** Preço à vista, entrada, desconto, parcelas, taxas, manutenção e custo total.

### 12. Cofre e reservas (`vault`)

**Origem principal:** vault.

Contas, cofrinhos, reserva livre, metas de poupança e alocação protegida.

- **Contas e saldos:** Conta principal, poupança, reservas e saldos reconciliados.
- **Objectivos de poupança:** Meta, prioridade, valor guardado, prazo e progresso.
- **Distribuição inteligente:** Simular alocação sem exceder o dinheiro livre ou o alvo.
- **Reserva livre e movimentos:** Aportes, resgates, valor não alocado e histórico de transferências.

### 13. Metas e projectos (`goals-projects`)

**Origem principal:** conteúdo repartido de outras vistas.

Objectivos, projectos, despesas associadas, educação, partilhas e planos familiares.

- **Metas e camadas de reserva:** Metas concorrentes, prioridades, alocação combinada, aportes e retiradas.
- **Projectos e orçamento:** Projectos, marcos, orçamento, despesas vinculadas, consumo e saldo.
- **Despesas partilhadas:** Participantes, proporções, valores devidos, liquidação e acertos.
- **Investimento em educação:** Custo do curso, benefício, prazo de retorno, confiança e qualidade.
- **Objectivos de aquisição:** Compras desejadas, fundos específicos e cenários.

### 14. Crédito e património (`credit-assets`)

**Origem principal:** conteúdo repartido de outras vistas.

Cartões, facturas, parcelamentos, utilidades, activos, passivos, dívida e fecho mensal.

- **Cartões e facturas:** Limite, utilização, compras, ciclos, fecho, vencimento, prestações e pagamentos.
- **Parcelamentos e juros:** Planos de compra, parcelas futuras, custos, juros e dívida remanescente.
- **Contas domésticas e consumo:** Facturas, leituras, histórico, consumo, desvios e ciclos.
- **Património e activos:** Bens, aquisição, reavaliações, depreciação e histórico.
- **Passivos e amortização:** Dívidas, saldo, taxas, amortização, estratégias e simulação.
- **Fecho mensal:** Conferência de caixa, cartões, passivos, activos e qualidade.

### 15. Administração e integridade (`administration`)

**Origem principal:** settings.

Configurações, categorias, preferências, armazenamento, backups, auditoria e retenção.

- **Configurações e saldos de abertura:** Moeda, contas, saldo inicial, salário de referência, preferências e parâmetros.
- **Categorias e subcategorias:** Taxonomia, ícones, categorias essenciais, prioridade e importância.
- **Alertas e metodologia:** Limiares, zona de risco, metodologia de cálculo, premissas e limitações.
- **Integridade e armazenamento:** Validação, duplicidades, dados órfãos, consistência e estado do armazenamento.
- **Auditoria e recuperação:** Últimas alterações, desfazer, cópias, comparação e recuperação.
- **Retenção e arquivo histórico:** Política de 36 meses, fechos arquivados e reconciliação.
- **Ajuda e tutorial:** Orientações de utilização e regras financeiras.

## Vistas antigas e destino primário

| Vista antiga | Destino primário |
|---|---|
| `view-dashboard` | Visão geral |
| `view-movements` | Fluxo financeiro |
| `view-planning` | Orçamento |
| `view-intelligence` | Inteligência financeira |
| `view-recurring` | Rotinas e assinaturas |
| `view-income` | Renda e trabalho |
| `view-occasional` | Entradas avulsas |
| `view-vault` | Cofre e reservas |
| `view-settings` | Administração e integridade |

As partes que atravessam mais de um domínio foram divididas e aparecem em `relatedViews` na matriz executável.

## Camadas avançadas preservadas

- **Base V10:** configurações, saldos de abertura, salário, fontes de renda, categorias, movimentos, entradas pendentes, orçamentos, compromissos, metas, assinaturas, rotinas, exclusões de ocorrências, produtos, carrinho, histórico de compras, obrigações anuais e estrutura avançada.
- **PFX Advanced:** planos de compra, lista de desejos, auditoria de assinaturas, educação, cenários, despesas partilhadas, metadados, envelopes, projectos, obrigações familiares, revisões, passos de recuperação, ofertas, atrasos, serviços, camadas de metas, reservas, perfis, premissas, preferências, alertas e lembretes.
- **V11:** cartões, facturas, pagamentos e contas domésticas recorrentes.
- **V12:** leituras de contador, activos, passivos/dívidas, amortização, fecho mensal, alertas revistos e parâmetros de previsão/consumo.
- **V14:** histórico/correcção de preços, stock, fila de compras e pausa de compras por impulso.
- **V15:** modos de orçamento, disciplina, automação e arquivo de retenção de 36 meses.
- **V16 FIG:** apresentação de trajectória, intervalo e cenários. A camada de apresentação não substitui o livro contabilístico.

## Inventário exacto de cabeçalhos e painéis

Além das descrições de domínio, o código mantém uma lista dos **150 cabeçalhos e títulos de painel distintos** catalogados durante a análise. Cada título tem um destino único na matriz de auditoria. Esta lista permanece no código e nesta documentação apenas para rastreabilidade; não é renderizada como uma lista no produto. Os módulos mostram formulários, controlos, cálculos e gestores operacionais no lugar do inventário textual.

O teste de distribuição verifica a contagem de 150 títulos, a unicidade e a presença de pelo menos um título em cada módulo.

## Operações antigas com destino definido

A lista abaixo contém os identificadores exactos extraídos de `data-action`. Cada um está atribuído a exactamente um módulo e coberto por `tests/module-content-distribution.test.js`.

### Visão geral

`global-search`, `go-view`, `open-notifications`, `search-open-result`

### Inteligência financeira

`apply-smart-suggestion`, `pfx-review-quarterly`, `pfx-review-weekly`, `pfx-delete-scenario`

### Fluxo financeiro

`new-transaction`, `edit-tx`, `delete-tx`, `export-csv`

### Entradas avulsas

`new-occasional`, `review-income`, `delete-pending`, `reconcile-income`, `save-income-reconciliation`, `save-review-income`, `set-review-remaining`

### Renda e trabalho

`income-confirm-receipt`, `income-edit-source`, `income-focus-form`, `income-lose-source`, `income-pause-source`, `income-reactivate-source`, `income-reset-form`, `pfx-delete-offer`, `pfx-delete-delay`, `pfx-received-delay`, `pfx-delete-service`

### Protecção financeira

`pfx-delete-recovery`, `pfx-toggle-recovery`, `pfx-save-emergency-mode`, `pfx-save-reduced-mode`

### Orçamento

`apply-adaptive-budgets`, `pfx-delete-envelope`

### Compromissos

`new-bill`, `pay-bill`, `delete-annual`, `pay-annual`, `reschedule-annual`, `save-annual-payment`, `save-annual-reschedule`, `save-bill-payment`, `pfx-delete-family`, `pfx-pay-family`

### Rotinas e assinaturas

`new-routine`, `save-routine`, `edit-routine`, `delete-routine`, `pause-routine`, `resume-routine`, `new-subscription`, `save-subscription`, `edit-subscription`, `delete-subscription`, `pause-subscription`, `resume-subscription`

### Calendário financeiro

`pay-scheduled`, `save-scheduled-payment`, `skip-scheduled`, `unskip-scheduled`, `pfx-toggle-reminder`

### Compras e abastecimento

`checkout-market`, `clear-market-list`, `remove-market-item`, `use-market-product`, `pfx-add-wishlist-item`, `pfx-archive-purchase`, `pfx-delete-purchase`, `pfx-edit-purchase`, `pfx-pay-purchase`, `pfx-pay-purchase-entry`, `pfx-reset-purchase`, `pfx-delete-wishlist`, `pfx-edit-wishlist`, `pfx-remove-wishlist-item`, `pfx-reset-wishlist`, `pfx-toggle-wishlist`

### Cofre e reservas

`new-goal`, `delete-goal`, `edit-goal`, `goal-contribute`, `goal-withdraw`, `save-goal-priority`, `pfx-vault-free-add`, `pfx-vault-free-withdraw`, `apply-goal-allocation`

### Metas e projectos

`pfx-delete-education`, `pfx-delete-project`, `pfx-edit-project`, `pfx-reset-project`, `pfx-delete-share`, `pfx-settle-share`

### Crédito e património

`pfx-v11-delete-card`, `pfx-v11-edit-card`, `pfx-v11-pay-card`, `pfx-v11-toggle-card`, `pfx-v11-delete-utility`, `pfx-v11-edit-utility`, `pfx-v11-pay-utility`, `pfx-v12-delete-asset`, `pfx-v12-delete-debt`, `pfx-v12-delete-reading`, `pfx-v12-edit-debt`, `pfx-v12-focus-reading`, `pfx-v12-reopen-month`, `pfx-v12-save-debt-edit`

### Administração e integridade

`export-json`, `reset-data`, `tutorial`, `tutorial-back`, `tutorial-next`, `tutorial-skip`, `undo-last-change`, `pfx-delete-reminder`

## Migração e preservação

O esquema V4 cria `financialWorkspace` com colecções tipadas para os domínios adicionais. O importador converte movimentos que satisfazem as regras de tipo, conta, valor e data; mapeia as colecções conhecidas; mantém PFX/V11/V12/V14/V15 em áreas próprias; e conserva o objecto de origem integral em `financialWorkspace.legacySource`. Movimentos não normalizados são reportados, não inventados nem apagados do arquivo de origem.

As secções dos módulos mostram a contagem e uma pequena prévia dos dados actualmente disponíveis. Quando não há registos, a interface informa isso explicitamente. A matriz de destino não transforma uma operação antiga em funcionalidade reimplementada automaticamente: os handlers ainda precisam de ser portados, ligados à interface e testados.

## Critério de conclusão

A distribuição estrutural cobre as nove vistas e 116 acções antigas. A reconstrução funcional só poderá ser considerada concluída quando as operações associadas a cada secção tiverem comandos V1, validação, UI e testes próprios, incluindo importação/reconciliação campo a campo de esquemas antigos ainda desconhecidos.



---

## Snapshot técnico anterior

Arquivo original: `SPANTIAL_ARCHITECTURE.md`.

# SPANTIAL_ARCHITECTURE

## Estado da reengenharia

- Repositório: `gauamers/spantial`
- Branch: `main`
- Snapshot documental: aacbf3feb4cc17b8405afcb73801ecd376951ad2
- Registo de navegação: **15 módulos**, verificados por `assertModuleRegistry()`.
- Inventário expandido observado na execução CI anterior: **200 áreas operacionais, 200 formulários e 1.283 campos**.
- Persistência: estado financeiro canónico em armazenamento local, com migrações, backup e recuperação.
- Nenhuma alteração de esquema persistido ou fórmula do livro financeiro foi introduzida nesta tranche.

## Fronteiras de responsabilidade implementadas

| Camada | Responsabilidade |
|---|---|
| `src/app.js` | composição da aplicação, estado visual, navegação, renderização final e ligação de serviços |
| `src/app/module-renderer.js` | apresentação do conteúdo dos módulos, recebendo um contexto explícito |
| `src/app/entry-operations.js` | diálogos de criação de registos-base e operações rápidas, com comandos injectados |
| `src/app/forms/workspace-form-controller.js` | abrir, criar, editar, excluir, cancelar, foco e ciclo de vida de formulários operacionais |
| `src/app/forms/field-contracts.js` | validação de esquemas, normalização e validação de valores |
| `src/app/forms/field-catalogs.js` | catálogos partilhados de unidades e selecções numéricas limitadas |
| `src/app/forms/native-controls.js` | enhancers de select, date e month, com dismiss delegado e cleanup |
| `src/app/feedback/notifications.js` | criação de notificações e ciclo de vida de timers |
| `src/app/accessibility/readability.js` | preferência de legibilidade e controlos A-/A+ |
| `src/app/forms/field-examples.js` | exemplos contextuais em campos dinâmicos |
| `src/app/forms/modal-page-lock.js` | bloqueio e restauração de scroll em modais |
| `src/app/workspace-ui.js` | resolução e renderização partilhada de painéis operacionais |
| `src/application/` | coordenação de casos de uso e comandos |
| `src/domain/` | invariantes e regras financeiras |
| `src/infrastructure/storage.js` | leitura, gravação, validação, migração e persistência |

Além dos serviços já listados, a composição também utiliza:
- `src/app/workspace-action-controller.js`: binding de acções de área, pagamentos, recorrências e alterações de cartões, com comandos injectados;
- `src/app/settings/global-settings-renderer.js`: apresentação do perfil e preferências globais a partir de catálogos injectados;
- `src/app/backup/import-controller.js`: importação de backup versionado e legado através de adaptadores de estado, storage, validação e renderização.

## Modularização de `app.js`

O ponto de composição passou de cerca de **109.201 bytes** na medição inicial desta tarefa para cerca de **55.097 bytes** após as extracções mais recentes, uma redução aproximada de **49,5%**. A redução não é o critério de qualidade por si só: os serviços extraídos recebem dependências explicitamente, e os comandos financeiros continuam na camada de aplicação/domínio.

O ficheiro ainda concentra navegação/centro de aprendizagem, configurações globais, importação de backup, fluxos especializados (inventário, medição, reconciliação, parcelas, forecast) e a composição final. Portanto, a modularização de `app.js` continua **parcial**, não concluída.

## Módulos operacionais

Os 15 identificadores continuam registados em `src/app/module-registry.js`. A apresentação de 12 módulos tem ramificação própria em `module-renderer.js); `cashflow`, `income-work` e `budget` continuam a usar a apresentação genérica baseada em descritores. Todos partilham o catálogo de painéis, o renderer de workspace, o contrato de formulários e o armazenamento. Isso oferece consistência, mas ainda não constitui 15 bounded contexts independentes. Ver `SPANTIAL_MODULE_AUDIT.md`.

## Integração analítica e circulação dos dados

- `selectFinancialProfileLedger` é a fronteira comum do livro: snapshots e previsões usam apenas contas e movimentos compatíveis com a moeda activa; transferências para contas de outra moeda ficam fora dos cálculos.
- O snapshot verifica referências cruzadas entre movimentos, contas, fontes de renda, ocorrências, compromissos, recorrências, assinaturas, contas domésticas, cartões, metas, projectos, bens e produtos de stock.
- A inteligência financeira expõe erros e avisos de integridade e transforma erros estruturais em alertas visíveis, em vez de deixar relações quebradas passarem silenciosamente.
- Envelopes de orçamento derivam o gasto realizado do livro confirmado; o valor manual `spentCents` não substitui a evidência contabilística.
- Alvos do módulo Vault alimentam a análise conjunta de reservas. A cobertura de emergência usa custos essenciais declarados ou inferidos explicitamente de metas com meses de cobertura, nunca a despesa total como substituto automático.
- Quando uma conta doméstica futura tem valor conhecido, a previsão substitui a média histórica de pagamentos de contas domésticas pelo valor agendado, evitando somar os dois.
- Movimentos cancelados deixam de suprimir ocorrências de renda recorrente.
- A aplicação, os formulários rápidos e os controlos de recorrência usam a mesma data local de referência, evitando divergências perto da meia-noite UTC.

## Invariantes financeiros preservados

1. Transferências internas não são classificadas como receita ou despesa.
2. Previsões de entrada não são saldo confirmado.
3. Pagamentos de cartão não recriam as compras já lançadas.
4. Confirmações repetidas de rendimentos ou compromissos são bloqueadas.
5. A camada de analytics deriva snapshots sem criar movimentos confirmados.
6. Migrações mantêm campos e conteúdo de origem que não reconhecem.

As extracções desta tranche não reimplementaram nem alteraram estas fórmulas; a camada visual delega nos comandos existentes.

## Dependências

O comando `npm run check` executa verificação sintáctica, análise estática de ciclos de imports relativos e guardrails CSS. A verificação estática anterior encontrou **0 ciclos** no grafo de imports analisado. O escopo não inclui dependências de estado global, callbacks, listeners, DOM ou imports dinâmicos calculados; esses acoplamentos exigem revisão separada.

## CSS

A folha foi dividida em sete folhas de conteúdo, mais o ponto de entrada `src/styles.css`. A divisão preserva a ordem original de importação. O total medido permanece em 1.555 ocorrências `!important`; não houve remoção em massa. Ver `SPANTIAL_CSS_AUDIT.md` e o inventário PostCSS gerado no CI.

## Estado

A arquitetura é mais modular e tem contratos executáveis, mas a conclusão integral ainda depende da auditoria causal das declarações CSS, da refatoração interna individual dos 15 módulos, de testes E2E aprovados nos quatro projectos Playwright, da validação WCAG manual e da regressão financeira abrangente.

