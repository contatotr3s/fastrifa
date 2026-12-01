# Migração do checkout para dados privados

O endpoint GET /api/checkout/availability/{raffleId} está desativado por padrão. Em um ambiente separado, configure FASTRIFA_PUBLIC_AVAILABILITY=true e FIREBASE_SERVER_PROJECT_ID com o projeto de teste. Use identidade do servidor via Application Default Credentials ou, se necessário, FIREBASE_SERVER_CREDENTIALS como segredo do ambiente. No emulador, use FIRESTORE_EMULATOR_HOST e um ID de projeto fictício. Nunca use variáveis NEXT_PUBLIC para credenciais.

O endpoint retorna somente número e estado da cota. Ainda não é a fonte das telas públicas. Antes da transição:

1. Trocar as consultas e assinaturas da página pública e da cartela pela disponibilidade. Mover o acompanhamento de promoções do próprio comprador para sua sessão. Os avisos públicos só podem usar estatísticas sem dados pessoais. A marca pública deve vir de campos públicos da campanha.
2. Implementar autorização específica para as vendas do parceiro e desvincular a credencial de parceria dos identificadores públicos. Revisar o painel do organizador com consultas restritas à sua campanha.
3. Migrar a criação, confirmação, liberação e cancelamento para operações coerentes com o bloqueio de cada cota. Contabilizar pedidos legados, validar os valores e comissões no servidor e retirar a permissão de gravação legada no momento da virada. Validar concorrência e repetição de pedidos com os dois fluxos, público e parceiro.
4. Vincular pedidos novos a uma sessão de visitante. Servir Meus bilhetes a partir dela, sempre checando a titularidade de cada pedido. Recuperação em outro navegador exige prova do contato. Não conceder acesso a pedidos legados apenas pela existência do telefone cadastrado.
5. Em ambiente separado, testar comprador anônimo, retorno com sessão válida e expirada, dois organizadores e dois compradores concorrentes. Só depois restringir as leituras e gravações legadas em produção. As regras atuais não foram alteradas por este commit.
