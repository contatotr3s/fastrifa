import type { OccupiedTicket } from '@/types/database.types';

export const privateCheckoutPreview = process.env.NEXT_PUBLIC_FASTRIFA_PRIVATE_CHECKOUT === 'true';

export async function fetchPublicAvailability(raffleId: string, signal?: AbortSignal): Promise<OccupiedTicket[]> {
  const response = await fetch('/api/checkout/availability/' + encodeURIComponent(raffleId), { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Não foi possível consultar as cotas.');
  return (await response.json()).occupied;
}

export function subscribeToPublicAvailability(
  raffleId: string,
  onUpdate: (tickets: OccupiedTicket[]) => void,
) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function poll() {
    try {
      if (!document.hidden) {
        const tickets = await fetchPublicAvailability(raffleId, controller.signal);
        if (!controller.signal.aborted) onUpdate(tickets);
      }
    } catch {
      // Preserva a última disponibilidade confirmada se a conexão falhar.
    } finally {
      if (!controller.signal.aborted) timer = setTimeout(poll, 15_000);
    }
  }

  void poll();
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
