import type { OccupiedTicket } from '@/types/database.types';

export type OrderAvailabilityFields = {
  status: unknown;
  ticket_numbers?: unknown;
};

export function projectOccupiedTickets(orders: Iterable<OrderAvailabilityFields>): OccupiedTicket[] {
  const byNumber = new Map<number, OccupiedTicket['status']>();
  for (const { status, ticket_numbers: numbers } of orders) {
    if ((status !== 'paid' && status !== 'pending') || !Array.isArray(numbers)) continue;
    for (const number of numbers) {
      if (!Number.isSafeInteger(number) || number < 0 || byNumber.get(number) === 'paid') continue;
      byNumber.set(number, status);
    }
  }
  return Array.from(byNumber, ([ticket_number, status]) => ({ ticket_number, status }))
    .sort((first, second) => first.ticket_number - second.ticket_number);
}
