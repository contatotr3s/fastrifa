# Handoff FastRifa para Antigravity

Atualizado em 1º de dezembro de 2026.

## Abra este checkout

`C:\Users\danco\AppData\Local\FastRifaRelease\3dcb2470-cc2e-41d3-a177-e6941bd53523`

- Branch local `codex/fastrifa-checkout-privado`. HEAD de trabalho `4c6b0d0`, com o teste de regressão da criação e consulta pelo organizador.
- Repositório `contatotr3s/fastrifa`. O GitHub ainda aponta `main` para `c2fa591` e a branch de trabalho é local. Use o checkout acima para retomar o código mais recente.
- A pasta `C:\Users\danco\OneDrive\Documentos\DEV\FAST RIFA` tem alterações locais anteriores, inclusive em arquivos também editados nesta branch. Preserve essas alterações. Revise os diffs antes de integrar qualquer trabalho das duas pastas.
- Leia `AGENTS.md` e a documentação da versão instalada do Next.js em `node_modules/next/dist/docs/` antes de editar.

## Estado em produção

- Site para homologação [FastRifa](https://fastrifa.facilfast.site). Domínio alternativo [FastRifa na Vercel](https://fastrifa.vercel.app). Use o mesmo domínio durante toda a compra e a recuperação de bilhetes.
- Código publicado `4223e54`, deploy `dpl_6zN8CaP1HCxJSnaMMPaiKbhik95u`, promovido diretamente na Vercel. [Deploy da correção](https://vercel.com/erpbj/fastrifa/6zN8CaP1HCxJSnaMMPaiKbhik95u)
- Projeto Vercel `fastrifa`, equipe exibida como DEV3 e slug técnico `erpbj`. Firebase `gestanv`. As regras restritivas do Firestore já estão ativas.
- Configuração usada no deploy. `FASTRIFA_PRIVATE_CHECKOUT=true`, `FASTRIFA_PUBLIC_AVAILABILITY=true`, `NEXT_PUBLIC_FASTRIFA_PRIVATE_CHECKOUT=true` no build, `FIREBASE_SERVER_PROJECT_ID=gestanv`. `FASTRIFA_CHECKOUT_ORIGIN` aceita uma lista separada por vírgulas dos domínios autorizados. Parte dessa configuração foi passada ao deploy via CLI. Confira a configuração do próximo deploy antes de promover e preserve o segredo `FIREBASE_SERVER_CREDENTIALS` no ambiente de produção da Vercel.
- O código publicado fixa `firebase-admin@13.10.0` para evitar a falha de carregamento do Firebase Auth observada na Vercel com a versão 14. A promoção do hotfix reutilizou as regras já ativas. Um retorno ao app anterior ao checkout privado exige coordenar a versão do site com as regras do Firestore.
- Backup das regras anteriores em `C:\Users\danco\AppData\Local\FastRifaRelease\rules-backup-rMI73K`. Essa pasta contém o código das regras e o identificador da versão anterior.

## O que foi corrigido e verificado

- A página pública consulta uma projeção sem a chave Pix, o telefone do organizador e os dados dos pedidos. O checkout entrega o Pix ao comprador depois de gravar a reserva.
- A reserva é transacional para os canais público, parceiro e organizador. **Meus bilhetes** usa sessão própria e permite recuperação com código de uso único.
- Os links de convite e repasse passam pelo servidor. Convites novos geram uma credencial pessoal; links de venda antigos podem precisar ser reemitidos pelo organizador.
- O erro `1525612895` nas URLs de campanha vinha de uma chamada com URL relativa durante a geração dos metadados no servidor. O hotfix usa a consulta pública do Firebase Admin nessa etapa. As duas campanhas que falhavam responderam com HTTP 200 e título correto nos dois domínios após a promoção.
- A criação redireciona para o ID gravado pelo Firebase. Links administrativos antigos por slug são resolvidos com a conta do organizador e os pedidos são consultados pelo ID real. Criação, leitura pelo ID e pelo slug passaram no emulador. O TypeScript e o build do hotfix passaram.

## Retome pela homologação autenticada

1. Abra [Painel da FastRifa](https://fastrifa.facilfast.site/admin). Em **Suas campanhas**, confira se a rifa da tentativa anterior já foi criada. Abra a campanha pelo painel antes de criar outra.
2. Crie uma rifa de teste e confirme que o painel abre após salvar. Use a opção de divulgação para abrir o link público em uma janela anônima.
3. Reserve a mesma cota em dois navegadores. Uma reserva deve ser aceita. Confira o Pix após a reserva, confirme o pagamento no painel e veja se a cota muda para **Paga**.
4. Abra [Meus bilhetes](https://fastrifa.facilfast.site/meus-bilhetes) no navegador da compra. Gere um código e recupere a mesma reserva em outro navegador, no mesmo domínio. Confirme que o código só funciona uma vez.
5. Registre o resultado antes de convidar compradores. A compra completa e a criação autenticada com a conta do usuário ainda aguardam homologação em produção.

Para o teste local das regras, use o Firestore Emulator em `127.0.0.1:8190`, o projeto fictício `demo-fastrifa-checkout-local` e execute `node --test tests/checkout-private-rules.test.mjs` com `FIRESTORE_EMULATOR_HOST=127.0.0.1:8190`. O build usa `npm ci` e `npm run build`.
