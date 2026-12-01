'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { OrderStatus } from '@/types/database.types';

type TicketOrder = {
  id: string;
  tickets: number[];
  status: OrderStatus;
  amount: number;
};

const labels = { pending: 'Pagamento pendente', paid: 'Pago', cancelled: 'Cancelado' } as const;
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export default function MeusBilhetesPage() {
  const [orders, setOrders] = useState<TicketOrder[] | null>(null);
  const [error, setError] = useState(false);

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
  }, []);

  return (
    <main className="ora-hero-stage min-h-screen px-4 py-12 text-[#0D1729]">
      <div className="mx-auto max-w-[680px] space-y-5">
        <h1 className="font-display text-3xl font-bold">Meus bilhetes</h1>
        {error ? <p role="alert">Não foi possível carregar seus bilhetes agora.</p>
          : orders === null ? <p role="status">Carregando seus bilhetes…</p>
          : orders.length === 0 ? <p>Nenhuma reserva está vinculada à sessão deste navegador.</p>
          : <ul className="space-y-3">
              {orders.map((order) => (
                <li key={order.id} className="ora-card rounded-2xl p-5">
                  <p className="font-semibold">{labels[order.status]} · {money.format(order.amount)}</p>
                  <p>Cotas: {order.tickets.join(', ')}</p>
                </li>
              ))}
            </ul>}
        <Link href="/" className="ora-btn-secondary inline-flex px-5 py-2">Voltar ao início</Link>
      </div>
    </main>
  );
}
