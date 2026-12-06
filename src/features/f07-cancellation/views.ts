import { html, type SafeHtml } from '../../shared/html.js';
import { formatDateTime } from '../../shared/time.js';
import type { EventRow } from '../f02-events/index.js';

export const CANCEL_MESSAGES = {
  notPublished: 'Só eventos publicados podem ser cancelados.',
  alreadyCancelled: 'Este evento já foi cancelado.',
} as const;

/** Seção "Cancelamento" da página de gestão: botão só em evento publicado. */
export function cancelSection(event: EventRow): SafeHtml {
  let body: SafeHtml;
  if (event.status === 'published') {
    body = html`<p>Cancelamento irreversível: confirmados serão estornados e pendentes cancelados.</p>
<form method="post" action="/organizador/eventos/${event.id}/cancelar">
  <button type="submit">Cancelar evento</button>
</form>`;
  } else if (event.status === 'cancelled') {
    body = event.cancelled_at
      ? html`<p>Evento cancelado em ${formatDateTime(event.cancelled_at)}.</p>`
      : html`<p>Evento cancelado.</p>`;
  } else {
    body = html`<p>${CANCEL_MESSAGES.notPublished}</p>`;
  }
  return html`<section id="cancelamento"><h2>Cancelamento</h2>
${body}</section>`;
}
