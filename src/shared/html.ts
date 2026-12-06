/** HTML já seguro (escapado ou montado por `html`). Só ele é inserido sem escape. */
export class SafeHtml {
  constructor(readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/** Marca uma string como HTML confiável. Use só com conteúdo literal do código. */
export function raw(value: string): SafeHtml {
  return new SafeHtml(value);
}

function render(value: unknown): string {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeHtml(value);
}

/** Template tag: interpolações são escapadas, exceto SafeHtml e arrays de SafeHtml. */
export function html(strings: TemplateStringsArray, ...values: unknown[]): SafeHtml {
  let out = strings[0] ?? '';
  values.forEach((v, i) => {
    out += render(v) + (strings[i + 1] ?? '');
  });
  return new SafeHtml(out);
}

export interface LayoutUser {
  name: string;
  role: 'participant' | 'organizer';
}

export interface LayoutOptions {
  title: string;
  user: LayoutUser | null;
  body: SafeHtml;
}

export function layout({ title, user, body }: LayoutOptions): string {
  const nav: SafeHtml[] = [html`<a href="/">Vitrine</a>`];
  if (user?.role === 'participant') nav.push(html`<a href="/meus-ingressos">Meus ingressos</a>`);
  if (user?.role === 'organizer') nav.push(html`<a href="/organizador/eventos">Área do organizador</a>`);
  const session = user
    ? html`<span class="user">${user.name}</span>
        <form method="post" action="/sair" class="inline"><button type="submit">Sair</button></form>`
    : html`<a href="/entrar">Entrar</a> <a href="/cadastro">Cadastrar</a>`;

  return html`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Catraca</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 960px; margin: 0 auto; padding: 1rem; }
  header { display: flex; gap: 1rem; align-items: center; border-bottom: 1px solid #ccc; padding-bottom: .5rem; }
  header .spacer { flex: 1; }
  form.inline { display: inline; }
  .error { color: #b00020; } .notice { color: #0b6b2b; }
  .message { font-size: 1.25rem; font-weight: bold; padding: .5rem; border: 2px solid #333; }
  table { border-collapse: collapse; } td, th { border: 1px solid #ccc; padding: .25rem .5rem; text-align: left; }
  label { display: block; margin: .5rem 0; }
</style>
</head>
<body>
<header><strong>Catraca</strong> ${nav} <span class="spacer"></span> ${session}</header>
<main>
${body}
</main>
</body>
</html>`.value;
}

/** Página simples de erro (403/404), sem nenhum dado do recurso pedido. */
export function errorPage(user: LayoutUser | null, title: string, message: string): string {
  return layout({ title, user, body: html`<h1>${title}</h1><p>${message}</p>` });
}
