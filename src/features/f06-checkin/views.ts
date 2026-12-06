import { html, type SafeHtml } from '../../shared/html.js';

/** Seção "Check-in" da página de gestão. O campo fica disponível também em evento cancelado (R10: vale a lista). */
export function checkinSection(eventId: string, message?: string): SafeHtml {
  return html`<section id="checkin"><h2>Check-in</h2>
${message ? html`<p class="message" id="checkin-result" role="status">${message}</p>` : ''}
<form method="post" action="/organizador/eventos/${eventId}/checkin">
  <label>Código do ingresso <input name="code" required maxlength="64" autocomplete="off" autofocus></label>
  <button type="submit">Validar entrada</button>
</form></section>`;
}
