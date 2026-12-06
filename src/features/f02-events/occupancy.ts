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

/** Contador registrado no momento (os testes usam para restaurar depois de trocar por um falso). */
export function getOccupiedSeatsCounter(): OccupiedSeatsCounter {
  return counter;
}

export function countOccupiedSeats(db: Queryable, eventId: string): Promise<number> {
  return counter(db, eventId);
}
