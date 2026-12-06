import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { html } from '../../src/shared/html.js';
import { registerEventPageSection, registerManagementSection } from '../../src/features/f02-events/index.js';
import { buildTestApp, loginAs, SEED, type TestContext } from '../helpers/app.js';
import { createPublishedEvent } from '../helpers/events.js';

let ctx: TestContext;
let a: string;

beforeAll(async () => {
  ctx = await buildTestApp();
  a = await loginAs(ctx.app, SEED.organizerA);
  registerManagementSection({ id: 'zz-test-second', order: 902, render: () => html`<p>SECAO-GESTAO-2</p>` });
  registerManagementSection({ id: 'zz-test-first', order: 901, render: ({ event }) => html`<p>SECAO-GESTAO-1 ${event.id}</p>` });
  registerEventPageSection({ id: 'zz-test-public-2', order: 902, render: () => html`<p>SECAO-PUBLICA-2</p>` });
  registerEventPageSection({ id: 'zz-test-public', order: 901, render: ({ event }) => html`<p>SECAO-PUBLICA ${event.id}</p>` });
});
afterAll(async () => {
  // Remove as seções de teste para não vazar para outros arquivos.
  registerManagementSection({ id: 'zz-test-second', order: 902, render: () => html`` });
  registerManagementSection({ id: 'zz-test-first', order: 901, render: () => html`` });
  registerEventPageSection({ id: 'zz-test-public', order: 901, render: () => html`` });
  registerEventPageSection({ id: 'zz-test-public-2', order: 902, render: () => html`` });
  await ctx.close();
});

describe('F02 — pontos de extensão (F02-CA04, R04)', () => {
  it('seções registradas aparecem na página de gestão, em ordem', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const page = await ctx.app.inject({ url: `/organizador/eventos/${id}`, headers: { cookie: a } });
    const first = page.body.indexOf(`SECAO-GESTAO-1 ${id}`);
    const second = page.body.indexOf('SECAO-GESTAO-2');
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
  });

  it('seções registradas aparecem na página pública, em ordem', async () => {
    const { id } = await createPublishedEvent(ctx.app, a);
    const page = await ctx.app.inject({ url: `/eventos/${id}` });
    const first = page.body.indexOf(`SECAO-PUBLICA ${id}`);
    expect(first).toBeGreaterThan(-1);
    expect(page.body.indexOf('SECAO-PUBLICA-2')).toBeGreaterThan(first);
  });
});
