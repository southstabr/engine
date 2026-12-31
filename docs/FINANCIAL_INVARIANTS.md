# Invariantes financeiros do Finance

Este documento descreve as regras que o código actual deve preservar. Não é uma lista de funcionalidades futuras.

## Livro e saldos

1. Dinheiro é representado por inteiros seguros em centavos. Valores fraccionários não podem ser fonte de verdade financeira.
2. Apenas movimentações com estado `confirmed`, data válida e data não posterior à referência do cálculo alteram saldos.
3. A data padrão de referência é a data do calendário local do dispositivo. Cálculos históricos devem fornecer uma data explícita.
4. Uma receita pendente ou previsão não aumenta a liquidez confirmada.
5. Uma despesa pendente ou cancelada não reduz o saldo confirmado.
6. Uma transferência interna debita uma conta e credita outra pelo mesmo valor; não é receita, despesa nem resultado operacional.
7. Movimentações que não sejam transferências não podem conter conta de destino.
8. O destino de uma transferência deve existir e ser diferente da origem.
9. Valores fora do intervalo de inteiros seguros interrompem o cálculo; nunca devem ser arredondados silenciosamente.

## Cartões e compras

1. Uma compra no cartão é reconhecida uma vez como despesa na conta de crédito.
2. O pagamento da factura é uma transferência para a conta do cartão, não uma segunda despesa.
3. Limite disponível, compras confirmadas, pagamentos e parcelas pendentes são agregados em centavos inteiros.
4. Mês de factura deve ser uma chave de calendário válida no formato `AAAA-MM`.
5. Compra parcelada permanece separada por vencimento e estado; parcelas pendentes não são compras liquidadas.

## Metas e reservas

1. Aporte e resgate são transferências internas entre uma conta de origem/destino e a conta de reserva da meta.
2. O progresso financeiro deriva de transferências confirmadas associadas à meta, não de valores digitados numa área paralela de planeamento.
3. O progresso líquido é igual a aportes confirmados para a conta de reserva menos resgates confirmados dessa conta.
4. Transferências datadas no futuro não aumentam o progresso ou a liquidez presente.
5. Um resgate não pode exceder o progresso líquido nem o saldo confirmado disponível na conta de reserva.
6. Desactivar uma meta impede novos aportes, mas não elimina o direito de recuperar fundos já acumulados.

## Persistência e compatibilidade

1. O runtime publicado é `index.html` → `src/finance/app.js`. Em produção, os perfis financeiros pertencem à conta autenticada e a fonte persistente de verdade é o Cloudflare D1, através do Worker `finance-api`.
2. O runtime mantém uma cópia de trabalho em memória durante a sessão. Essa memória não substitui a gravação remota: uma alteração só pode ser apresentada como guardada depois de a sincronização D1 ser confirmada. Conflitos e falhas permanecem estados explícitos.
3. O conteúdo remoto de perfis e registos é cifrado antes de ser persistido no D1. O esquema remoto mantém perfis, registos, backups, auditoria e operações idempotentes separados por utilizador e moeda.
4. O conteúdo legado encontrado no navegador é tratado como origem de migração, não como armazenamento activo em produção. A importação exige decisão explícita, gravação remota, leitura de verificação e só depois remove as chaves exactas que foram importadas. Outros formatos legados não reconhecidos permanecem preservados.
5. Em `localhost` e `127.0.0.1`, o runtime pode usar armazenamento local para desenvolvimento e testes; esta excepção não se aplica ao domínio publicado.
6. O formato V4 pertence à árvore modular alternativa em `src/app.js`, `src/application/`, `src/domain/` e `src/infrastructure/`. Essa árvore não é o runtime servido pelo entrypoint publicado e não deve ser confundida com o formato de perfil V2 utilizado por `src/finance/` nem com as migrações SQL do D1.
7. Dados inválidos não são corrigidos nem descartados silenciosamente. Um erro de gravação não deve ser apresentado como sucesso; a última versão persistida deve ser preservada.
8. Valores monetários usam inteiros seguros em centavos. A separação por moeda não converte saldos automaticamente nem mistura perfis BRL, CAD e USD.

## Limitações confirmadas

- A configuração `retentionEnabled` / `retentionMonths: 36` pertence à árvore modular alternativa; um processo de arquivo/expurgo de 36 meses ainda não foi implementado e validado. Não assumir que a retenção está operacional no runtime publicado.
- A validação estrutural cobre as colecções, identificadores e regras canónicas principais; não constitui ainda um esquema semântico completo para os 200 formulários ou todas as relações entre áreas.
- A compatibilidade de navegador testada automaticamente continua centrada em Chromium. Firefox, WebKit e auditoria automatizada completa de leitores de ecrã não foram validados nesta tranche.

## Verificação

O workflow de Finance na `MAIN` executou com sucesso `npm test`, `npm run check` e `npm run test:e2e` no commit de alinhamento arquitectural de 28 de Dezembro de 2026. A aprovação desses testes cobre o código e os fluxos incluídos no workflow; não substitui a validação de navegadores adicionais nem comprova funcionalidades que não façam parte do runtime publicado.
