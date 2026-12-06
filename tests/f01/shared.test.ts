import { describe, expect, it } from 'vitest';
import { escapeHtml, html, raw } from '../../src/shared/html.js';
import { centsToInput, formatBRL, parseBRL } from '../../src/shared/money.js';
import { formatDateTime, parseLocalDateTime, toIsoWithOffset, toLocalInput } from '../../src/shared/time.js';
import { newId, newTicketCode } from '../../src/shared/ids.js';

describe('html', () => {
  it('escapa texto dinâmico', () => {
    expect(escapeHtml('<script>"x"&\'y\'</script>')).toBe('&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;');
    expect(html`<p>${'<b>'}</p>`.value).toBe('<p>&lt;b&gt;</p>');
  });
  it('não escapa SafeHtml e junta arrays', () => {
    expect(html`<ul>${['a', 'b'].map((x) => html`<li>${x}</li>`)}</ul>${raw('<hr>')}`.value).toBe(
      '<ul><li>a</li><li>b</li></ul><hr>',
    );
    expect(html`${null}${undefined}${false}`.value).toBe('');
  });
});

describe('money', () => {
  it.each([
    ['100', 10000],
    ['100,00', 10000],
    ['100.00', 10000],
    ['150,5', 15050],
    ['R$ 1.234,56', 123456],
    ['0,01', 1],
  ])('parseBRL(%s) = %d', (input, cents) => expect(parseBRL(input)).toBe(cents));

  it.each(['', 'abc', '-10', '10,999', '1,2,3'])('parseBRL(%s) é inválido', (input) =>
    expect(parseBRL(input)).toBeNull(),
  );

  it('formata em reais', () => {
    expect(formatBRL(35000)).toBe('R$ 350,00');
    expect(formatBRL(0)).toBe('R$ 0,00');
    expect(formatBRL(123456789)).toBe('R$ 1.234.567,89');
    expect(centsToInput(15050)).toBe('150,50');
  });
});

describe('time', () => {
  it('interpreta datetime-local em -03:00 e formata para a API', () => {
    const d = parseLocalDateTime('2026-12-05T21:00');
    expect(d?.toISOString()).toBe('2026-12-06T00:00:00.000Z');
    expect(toIsoWithOffset(d!)).toBe('2026-12-05T21:00:00-03:00');
    expect(toLocalInput(d!)).toBe('2026-12-05T21:00');
    expect(formatDateTime(d!)).toBe('05/12/2026 21:00');
  });
  it.each(['', 'amanhã', '2026-02-31T10:00', '2026-12-05 21:00'])('rejeita %s', (input) =>
    expect(parseLocalDateTime(input)).toBeNull(),
  );
});

describe('ids', () => {
  it('gera ids com prefixo e códigos de 8 caracteres', () => {
    expect(newId('evt')).toMatch(/^evt_[a-z0-9]{10}$/);
    expect(newTicketCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    const codes = new Set(Array.from({ length: 2000 }, newTicketCode));
    expect(codes.size).toBe(2000);
  });
});
