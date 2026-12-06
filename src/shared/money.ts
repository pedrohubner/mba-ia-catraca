/**
 * Converte o preço digitado em reais para centavos.
 * Aceita "100", "100,5", "100,00", "100.00", "1.234,56" e "R$ 150,00". Devolve null se inválido.
 */
export function parseBRL(input: string): number | null {
  let s = input.trim().replace(/^R\$\s*/i, '');
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [intPart = '0', frac = ''] = s.split('.');
  return Number(intPart) * 100 + Number(frac.padEnd(2, '0'));
}

/** 35000 → "R$ 350,00" */
export function formatBRL(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const reais = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const centavos = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}R$ ${reais},${centavos}`;
}

/** 15000 → "150,00" (valor para preencher o formulário). */
export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}
