import type { Queryable } from '../../db/pool.js';

/**
 * Ponto de extensão (I1/R03): quantas vagas do evento estão ocupadas (pendentes + confirmados).
 * A F03 registra o contador real; até lá não existem ingressos e o valor é 0.
 */
export type OccupiedSeatsCounter = (db: Queryable, eventId: string) => Promise<number>;

let counter: OccupiedSeatsCounter = async () => 0;

export function setOccupiedSeatsCounter(fn: OccupiedSeatsCounter): void {
  counter = fn;
}

export function countOccupiedSeats(db: Queryable, eventId: string): Promise<number> {
  return counter(db, eventId);
}
