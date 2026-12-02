# HANDOFF_FASTRIFA

Documento de continuidade técnica da plataforma **FastRifa** (atualizado em **01/12/2026**) para retomada imediata em outra IDE/sessão.

---

## 1. Repositório Oficial e Controle de Versão

- **Workspace oficial único:** `C:\Users\danco\OneDrive\Documentos\DEV\FAST RIFA`
- **Branch principal:** `main`
- **Último commit de código/segurança:** `27dc203` (sobre `8496b8d`)
- **Worktree temporário anterior:** `C:\Users\danco\AppData\Local\FastRifaRelease\3dcb2470-cc2e-41d3-a177-e6941bd53523` (branch `codex/fastrifa-checkout-privado`) já foi integrado em `main` (`8496b8d`) e não precisa mais ser utilizado.
- **Backup local de pré-sincronização:** alterações antigas do diretório OneDrive foram preservadas no `git stash` sob a descrição `"backup pre-sync main 2026-12-01"`.

---

## 2. Ambiente de Produção, Deploy e Variáveis

- **URLs de Produção:** `https://fastrifa.facilfast.site` e `https://fastrifa.vercel.app`
- **Projeto Vercel:** `erpbj/fastrifa`
- **Deploy ativo mais recente (`READY`):** `dpl_EVPiKX7XMUsKRWyt5DwavmdqseLn`
- **Variáveis de ambiente permanentes em `Production` (Vercel):**
  - `FASTRIFA_PRIVATE_CHECKOUT=true` (Secret)
  - `NEXT_PUBLIC_FASTRIFA_PRIVATE_CHECKOUT=true` (Config)
  - `FASTRIFA_PUBLIC_AVAILABILITY=true` (Secret)
  - `FIREBASE_SERVER_PROJECT_ID=gestanv` (Secret)
  - `FASTRIFA_CHECKOUT_ORIGIN=https://fastrifa.facilfast.site,https://fastrifa.vercel.app` (Secret)
  - Preservadas: `FIREBASE_SERVER_CREDENTIALS` (Secret), `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_FIREBASE_*`
- **Servidor de desenvolvimento local:** `npm run dev` na porta `3000` (`http://localhost:3000`).

---

## 3. Firebase (`gestanv`)

- **Projeto Firebase:** `gestanv` (gerenciado no console pela conta `contatotr3s@gmail.com`)
- **Firestore Rules:** `firestore.rules` atualizado e publicado em produção (`firebase deploy --only firestore:rules --project gestanv`).
- **Conta Master verificada:** `dancos3@gmail.com`
- **Conta bridge desativada:** `leitor.publico@fastrifa.com` (UID `RcfeuVxkabNPasGn0IkMIxPqWo72`) marcada como **Desativada** no Firebase Authentication após remoção da leitura pública anônima/bridge no cliente.

---

## 4. Homologação Autenticada em Produção (APROVADA em 01/12/2026)

Validada ponta a ponta em `https://fastrifa.facilfast.site`:
- **Criação autenticada:** campanha `Homologacao Checkout Privado 01-12` criada (`/admin/rifas/aJ9HcEYkHYKb6hhaZHRz`) e publicada em `/rifinha/homologacao/jyxt`.
- **Sigilo pré-reserva e concorrência transacional:** reserva na cota `#007` com HTTP `201` para o primeiro comprador e HTTP `409` na tentativa concorrente.
- **Confirmação PIX e resgate privado:** confirmação de pagamento (`R$ 1.00`) e resgate em `/meus-bilhetes` com código único retornando HTTP `200` no 1º resgate e `403 Forbidden` na tentativa subsequente.
- **Observação de limpeza:** a campanha de teste `Homologacao Checkout Privado 01-12` (`/admin/rifas/aJ9HcEYkHYKb6hhaZHRz`) permanece ativa no painel caso queira excluí-la manualmente.

---

## 5. Auditorias de Segurança e Endurecimento Aplicado (`27dc203`)

### Resultados das Auditorias (sobre `8496b8d`)
- **`/security-scan` (ECC AgentShield):** Score **80/100 (Grade B)** no projeto (`filesScanned: 3`, **0 achados reais** em código/config; alertas em `package-lock.json` são falsos positivos do detector `secrets-azure-key` sobre hashes Base64 `sha512`).
- **`/security-audit` (Cloudflare, `run-3`):** executada em perfil `quick` source-only (`C:\Users\danco\security-audit-skill\fastrifa\run-3\`), validada com **0 erros** via `validateDocument()` (`13` unidades no coverage ledger; `14` registros em `findings.json`: `0 confirmed`, `12 needs_validation`, `2 rejected`).

### Correções Implementadas e Publicadas (`27dc203`)
- **`firestore.rules`:** `profiles` create/update exigindo `isRealAuth()` com trava de `role`; `raffles` update exigindo `isRealAuth()` e `user_id` imutável; `partner_payouts` update restrito a Master e delete restrito ao status `pending_confirmation`.
- **Remoção de acesso bridge no cliente:** removida senha/credencial bridge de `src/lib/firebase/config.ts`, bloqueado uso em `src/lib/firebase/auth-context.tsx` e alinhada checagem `emailVerified` em `src/components/admin-guard.tsx`.
- **Mídia e XSS:** bloqueio de SVG inline e validação por allowlist de redirect em `src/app/api/raffle/[slug]/logo/route.ts`; sanitização com `escapeHtml` em `PhysicalCardModal.handlePrintDirect` (`src/components/physical-card-modal.tsx`).
- **Checkout e disponibilidade privada:** bloqueio de campanhas `draft` em `src/lib/checkout/public-raffle.ts` e `src/app/api/checkout/availability/[raffleId]/route.ts`; `Cache-Control: no-store` em `/api/checkout/reservations` e `/api/checkout/availability/[raffleId]`; contagem via `.reduce()` em `src/app/api/checkout/recovery/route.ts`; limite de 3 reservas `pending` por telefone ou sessão em `src/lib/checkout/reservation.ts`.
- **Painel de parceiros:** correção de `getManagedRaffle(id, isMaster)` em `src/app/admin/rifas/[id]/parceiros/page.tsx`.
- **Headers, infraestrutura e ambiente:** headers de segurança globais (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`) e `no-store` ampliado em `next.config.ts`; guarda de emulador em `src/lib/firebase/server-firestore.ts`; documentação atualizada em `.env.example`.

---

## 6. Validações Técnicas Recentes

- `npx tsc --noEmit` e `npm run build` (19/19 páginas): executados com sucesso após as alterações de `27dc203`.
- Verificação HTTP em produção após deploy `dpl_EVPiKX7XMUsKRWyt5DwavmdqseLn`:
  - `HOME` -> HTTP `200` com headers de segurança ativos
  - `/rifinha/homologacao/jyxt` -> HTTP `200`
  - `/api/checkout/my-tickets` -> HTTP `200`
  - `/api/checkout/availability/aJ9HcEYkHYKb6hhaZHRz` -> HTTP `200`
  - `/api/raffle/homologacao-jyxt/logo` -> HTTP `200` (`image/webp`)

---

## 7. Regras Obrigatórias do Projeto (`AGENTS.md`)

- **Design System Fastdev (inalterável):** nunca modificar `globals.css` ou `tailwind.config.*` descaracterizando a identidade visual; usar sempre `.fast-btn-primary`, `.fast-btn-secondary`, `.fast-glass-pill` e `.fast-card`, respeitando `raffle.brand_color`.
- **Next.js 16+:** consultar `node_modules/next/dist/docs/` antes de alterar convenções do framework.
- **Ambiente Windows PowerShell:** não usar `&&` (usar `;` ou `if ($LASTEXITCODE -eq 0)`). Em comandos Git com colchetes (`[id]`, `[slug]`), usar aspas simples.

---

## 8. Próximos Passos para Retomar na Nova IDE

1. **Endurecimento opcional / borda:**
   - Configurar rate limiting no WAF da Vercel/Cloudflare para `/api/checkout/reservations` e `/api/checkout/roulette`.
   - Avaliar TTL / expiração automática de reservas `pending` e proteção adicional contra farming na roleta.
   - Opcionalmente rodar um `run-4` no emulador (`127.0.0.1:8190`) com `checkout-private-rules.test.mjs` / `checkout-private.test.mjs` para revalidar dinamicamente as regras de `27dc203`.
2. **Melhorias UX / produto (não bloqueantes):**
   - Exibir o título da campanha e botão para encerrar sessão de comprador em `/meus-bilhetes`.
   - Excluir a rifa de homologação `Homologacao Checkout Privado 01-12` pelo painel quando desejar.
   - Checar se algum `Uncaught SyntaxError` aparece no console do Chrome real em uso normal (anteriormente observado apenas no navegador embutido).
   - Avaliar evolução para gateway PIX automático (webhook) e exportação CSV/Excel.
3. **Estratégia de negócio (adiada pelo usuário para a próxima etapa):**
   - Estruturar o **plano de monetização e lançamento** da FastRifa (take-rate, plano SaaS Pro ou add-ons).
