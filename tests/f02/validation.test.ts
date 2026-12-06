import { describe, expect, it } from 'vitest';
import { parseEventForm } from '../../src/features/f02-events/validation.js';

const NOW = new Date('2026-12-06T15:00:00-03:00');
const base = { name: 'Show', venue: 'Bar', startsAt: '2027-01-10T21:00', capacity: '2', price: '100,00' };

describe('F02 — validação (R01)', () => {
  it('aceita evento válido', () => {
    const r = parseEventForm(base, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.values.priceCents).toBe(10000);
      expect(r.values.capacity).toBe(2);
      expect(r.values.startsAt.toISOString()).toBe('2027-01-11T00:00:00.000Z');
    }
  });

  it('data igual ou anterior ao agora é rejeitada', () => {
    for (const startsAt of ['2026-12-06T15:00', '2026-12-05T21:00']) {
      const r = parseEventForm({ ...base, startsAt }, NOW);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors).toContain('A data de início precisa estar no futuro.');
    }
  });

  it('junta todos os erros', () => {
    const r = parseEventForm({}, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(5);
  });
});
