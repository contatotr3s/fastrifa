'use client';

import { type FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import type { OrderStatus } from '@/types/database.types';

type TicketOrder = {
  id: string;
  raffleTitle: string | null;
  tickets: number[];
  status: OrderStatus;
  amount: number;
};

const labels = { pending: 'Pagamento pendente', paid: 'Pago', cancelled: 'Cancelado' } as const;
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export default function MeusBilhetesPage() {
  const [orders, setOrders] = useState<TicketOrder[] | null>(null);
  const [error, setError] = useState(false);

  const [refresh, setRefresh] = useState(0);
  const [input, setInput] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);

  async function recover(action: 'issue' | 'redeem') {
    setBusy(true);
    setRecoveryError('');
    if (action === 'issue') setRecoveryCode('');
    try {
      const response = await fetch('/api/checkout/recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, code: action === 'redeem' ? input.trim().toLowerCase() : undefined }),
      });
      if (!response.ok) throw new Error();
      if (action === 'issue') {
        const result = await response.json();
        setRecoveryCode(result.code);
      } else {
        setSessionEnded(false);
        setInput('');
        setRecoveryCode('');
        setError(false);
        setOrders(null);
        setRefresh((value) => value + 1);
      }
    } catch {
      setRecoveryError(action === 'issue' ? 'Não foi possível gerar o código.' : 'Código inválido, vencido ou já utilizado.');
    } finally {
      setBusy(false);
    }
  }

  async function endSession() {
    if (!window.confirm('Já guardou seu código de recuperação? Para voltar a ver seus bilhetes após sair, você vai precisar dele.')) return;
    setBusy(true);
    setRecoveryError('');
    try {
      const response = await fetch('/api/checkout/my-tickets', { method: 'DELETE' });
      if (!response.ok) throw new Error();
      setOrders([]);
      setInput('');
      setRecoveryCode('');
      setSessionEnded(true);
    } catch {
      setRecoveryError('Não foi possível encerrar a sessão. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  function submitRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void recover('redeem');
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/checkout/my-tickets', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Consulta indisponível.');
        return response.json();
      })
      .then(({ orders }) => setOrders(orders))
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [refresh]);

  return (
    <main className="fast-hero-stage min-h-screen px-4 py-12 text-[#0D1729]">
      <div className="mx-auto max-w-[680px] space-y-5">
        <h1 className="font-display text-3xl font-bold">Meus bilhetes</h1>
        {error ? <p role="alert">Não foi possível carregar seus bilhetes agora.</p>
          : orders === null ? <p role="status">Carregando seus bilhetes…</p>
          : orders.length === 0 ? <p role="status">{sessionEnded ? 'Sessão encerrada. Use seu código de recuperação para voltar a ver seus bilhetes.' : 'Nenhuma reserva está vinculada à sessão deste navegador.'}</p>
          : <ul className="space-y-3">
              {orders.map((order) => (
                <li key={order.id} className="fast-card rounded-2xl p-5">
                  <h2 className="font-display break-words text-lg font-bold">{order.raffleTitle ?? 'Campanha indisponível'}</h2>
                  <p className="mt-1 font-semibold">{labels[order.status]} · {money.format(order.amount)}</p>
                  <p>Cotas: {order.tickets.join(', ')}</p>
                </li>
              ))}
            </ul>}
        <section className="fast-card space-y-4 rounded-2xl p-5" aria-label="Recuperação de bilhetes">
          {orders && orders.length > 0 && (
            <div className="space-y-3">
              <p>Guarde um código de uso único para abrir os bilhetes em outro navegador. Gerar outro código invalida o anterior.</p>
              <button type="button" className="fast-btn-secondary min-h-11 rounded-full px-5 py-2 text-sm font-bold" disabled={busy} onClick={() => void recover('issue')}>
                Gerar código de recuperação
              </button>
              <button type="button" className="fast-btn-secondary min-h-11 rounded-full px-5 py-2 text-sm font-bold" disabled={busy} onClick={() => void endSession()}>
                Encerrar sessão
              </button>
              {recoveryCode && (
                <output className="block select-all break-all font-mono text-sm" aria-label="Código de recuperação">{recoveryCode}</output>
              )}
            </div>
          )}
          {orders?.length === 0 && (
            <form onSubmit={submitRecovery} className="space-y-3">
              <label htmlFor="recovery-code" className="block font-semibold">Código de recuperação</label>
              <input id="recovery-code" className="w-full rounded-xl border border-[#D9E5F7] px-3 py-2"
                autoComplete="off" spellCheck={false} maxLength={64} required value={input}
                onChange={(event) => setInput(event.target.value)} />
              <button className="fast-btn-primary min-h-11 rounded-full px-5 py-2 text-sm font-bold" disabled={busy}>Recuperar bilhetes</button>
            </form>
          )}
          {recoveryError && <p role="alert">{recoveryError}</p>}
        </section>
        <Link href="/" className="fast-btn-secondary inline-flex min-h-11 items-center rounded-full px-5 py-2 text-sm font-bold">Voltar ao início</Link>
      </div>
    </main>
  );
}
