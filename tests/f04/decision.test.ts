import { describe, expect, it } from 'vitest';
import { decide, pickDelayMs } from '../../src/features/f04-gateway/decision.js';

describe('F04 — tabela de decisão (R08, F04-CA01..03, F04-CA07)', () => {
  it.each([
    ['4000000000000001', 'approved', 2_000, 4_500],
    ['4000000000000002', 'declined', 2_000, 4_500],
    ['4000000000000003', 'approved', 31_000, 39_000],
    ['4000000000000004', 'declined', 31_000, 39_000],
    ['4000000000000009', 'declined', 2_000, 4_500],
    ['1234567812340000', 'declined', 2_000, 4_500],
  ])('final de %s → %s em %i–%i ms', (card, outcome, minMs, maxMs) => {
    expect(decide(card)).toEqual({ outcome, minMs, maxMs });
  });

  it('as faixas ficam dentro das do brief (2–5 s e 30–40 s)', () => {
    for (const card of ['0001', '0002', '0009'].map((f) => `400000000000${f}`)) {
      const r = decide(card);
      expect(r.minMs).toBeGreaterThanOrEqual(2_000);
      expect(r.maxMs).toBeLessThanOrEqual(5_000);
    }
    for (const card of ['0003', '0004'].map((f) => `400000000000${f}`)) {
      const r = decide(card);
      expect(r.minMs).toBeGreaterThanOrEqual(30_000);
      expect(r.maxMs).toBeLessThanOrEqual(40_000);
    }
  });

  it('sorteio uniforme na faixa: extremos e meio', () => {
    const rule = decide('4000000000000001');
    expect(pickDelayMs(rule, 1, () => 0)).toBe(2_000);
    expect(pickDelayMs(rule, 1, () => 0.5)).toBe(3_250);
    expect(pickDelayMs(rule, 1, () => 0.999999)).toBeLessThan(4_500);
  });

  it('modo padrão (escala 1) sorteia sempre dentro da faixa', () => {
    for (const card of ['4000000000000001', '4000000000000003']) {
      const rule = decide(card);
      for (let i = 0; i < 200; i += 1) {
        const ms = pickDelayMs(rule, 1);
        expect(ms).toBeGreaterThanOrEqual(rule.minMs);
        expect(ms).toBeLessThanOrEqual(rule.maxMs);
      }
    }
  });

  it('a escala multiplica o atraso (gates: 0.01)', () => {
    expect(pickDelayMs(decide('4000000000000001'), 0.01, () => 0)).toBeCloseTo(20);
    expect(pickDelayMs(decide('4000000000000003'), 0.01, () => 1)).toBeCloseTo(390);
    expect(pickDelayMs(decide('4000000000000004'), 0, () => 0.5)).toBe(0);
  });
});
