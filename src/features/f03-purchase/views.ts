import { html, layout, type LayoutUser, type SafeHtml } from '../../shared/html.js';
import { TICKET_STATUS_LABEL, type UserTicket } from './tickets.js';

export const SOLD_OUT = 'Ingressos esgotados';
export const INVALID_CARD = 'Número do cartão deve ter 16 dígitos.';

export function purchaseSection(opts: {
  eventId: string;
  available: number;
  user: { role: 'participant' | 'organizer' } | null;
  message?: string;
}): SafeHtml {
  const { eventId, available, user, message } = opts;
  const flash = message ? html`<p class="message" role="alert">${message}</p>` : '';

  let body: SafeHtml;
  if (available <= 0) {
    body = html`<p class="sold-out"><strong>${SOLD_OUT}</strong></p>`;
  } else if (!user) {
    body = html`<p>Vagas disponíveis: ${available}</p>
<p><a href="/entrar?next=${encodeURIComponent(`/eventos/${eventId}`)}">Entre como participante para comprar</a> ou <a href="/cadastro">crie sua conta</a>.</p>`;
  } else if (user.role !== 'participant') {
    body = html`<p>Vagas disponíveis: ${available}</p><p>Organizadores não compram pela vitrine.</p>`;
  } else {
    body = html`<p>Vagas disponíveis: ${available}</p>
<form method="post" action="/eventos/${eventId}/comprar">
  <label>Número do cartão (16 dígitos)
    <input name="cardNumber" inputmode="numeric" pattern="[0-9]{16}" maxlength="16" required placeholder="4000000000000001">
  </label>
  <button type="submit">Comprar 1 ingresso</button>
</form>`;
  }
  // Quando a mensagem já é "Ingressos esgotados", não repete.
  const showFlash = message && !(available <= 0 && message === SOLD_OUT);
  return html`<section id="compra"><h2>Ingressos</h2>${showFlash ? flash : ''}${body}</section>`;
}

export function myTicketsPage(user: LayoutUser, tickets: UserTicket[], notice?: string): string {
  const rows = tickets.map(
    (t) => html`<tr>
      <td><a href="/eventos/${t.event_id}">${t.event_name}</a></td>
      <td class="status">${TICKET_STATUS_LABEL[t.status]}</td>
      <td class="code"><code>${t.code}</code></td>
    </tr>`,
  );
  return layout({
    title: 'Meus ingressos',
    user,
    body: html`<h1>Meus ingressos</h1>
${notice ? html`<p class="notice" role="status">${notice}</p>` : ''}
${
  tickets.length
    ? html`<table><thead><tr><th>Evento</th><th>Status</th><th>Código</th></tr></thead><tbody>${rows}</tbody></table>
<p>Recarregue a página para ver o status atualizado.</p>`
    : html`<p>Você ainda não comprou ingressos.</p>`
}`,
  });
}
