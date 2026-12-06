import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setOccupiedSeatsCounter } from '../../src/features/f02-events/index.js';
import { countOccupiedSeats } from '../../src/features/f02-events/occupancy.js';
import { buildTestApp, loginAs, postForm, SEED, type TestContext } from '../helpers/app.js';
import { createPublishedEvent } from '../helpers/events.js';

let ctx: TestContext;
let a: string;
let original: typeof countOccupiedSeats;

beforeAll(async () => {
  ctx = await buildTestApp();
  a = await loginAs(ctx.app, SEED.organizerA);
  // Guarda o contador registrado pelas features (o real, a partir da F03) para restaurar depois.
  original = (db, id) => countOccupiedSeats(db, id);
});
afterEach(() => {
  const restore = original;
  setOccupiedSeatsCounter(async (db, id) => restore(db, id));
});
afterAll(async () => {
  await ctx.close();
});

describe('F02 — lotação x vagas ocupadas (F02-CA06, R03)', () => {
  it('rejeita lotação menor que as vagas ocupadas', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 2 });
    setOccupiedSeatsCounter(async (_db, eventId) => (eventId === id ? 2 : 0));

    const res = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, { ...fields, capacity: '1' }, a);
    expect(res.statusCode).toBe(422);
    expect(res.body).toContain('A lotação não pode ficar menor que as vagas ocupadas (2)');
    const { rows } = await ctx.pool.query('SELECT capacity FROM events WHERE id = $1', [id]);
    expect(rows[0].capacity).toBe(2);
  });

  it('aceita aumentar ou igualar às vagas ocupadas', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 2 });
    setOccupiedSeatsCounter(async (_db, eventId) => (eventId === id ? 2 : 0));

    const same = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, { ...fields, capacity: '2' }, a);
    expect(same.statusCode).toBe(302);
    const more = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, { ...fields, capacity: '3' }, a);
    expect(more.statusCode).toBe(302);
    const { rows } = await ctx.pool.query('SELECT capacity FROM events WHERE id = $1', [id]);
    expect(rows[0].capacity).toBe(3);
  });

  it('conta as vagas sob o lock do evento (I2)', async () => {
    const { id, fields } = await createPublishedEvent(ctx.app, a, { capacity: 2 });
    let sawLock = false;
    setOccupiedSeatsCounter(async (db, eventId) => {
      if (eventId === id) {
        const { rows } = await db.query(
          `SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
            WHERE l.locktype = 'tuple' OR (l.mode = 'RowShareLock' AND a.pid = pg_backend_pid())`,
        );
        sawLock = rows[0].n > 0;
      }
      return 0;
    });
    const res = await postForm(ctx.app, `/organizador/eventos/${id}/editar`, { ...fields, capacity: '4' }, a);
    expect(res.statusCode).toBe(302);
    expect(sawLock).toBe(true);
  });
});
