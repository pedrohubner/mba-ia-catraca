import { formatBRL } from '../../shared/money.js';
import { html, type SafeHtml } from '../../shared/html.js';
import type { Dashboard } from './dashboard.js';

/** Seção "Painel" da página de gestão (R12). Cada `id` envolve só o valor, para conferência por `grep`. */
export function dashboardSection(d: Dashboard): SafeHtml {
  return html`<section id="painel"><h2>Painel</h2>
<table>
  <tr><th>Confirmados</th><td id="dash-confirmed">${d.confirmed}</td></tr>
  <tr><th>Pendentes</th><td id="dash-pending">${d.pending}</td></tr>
  <tr><th>Check-ins</th><td id="dash-checkins">${d.checkins}</td></tr>
  <tr><th>Vagas disponíveis</th><td id="dash-available">${d.available}</td></tr>
  <tr><th>Receita</th><td id="dash-revenue">${formatBRL(d.revenueCents)}</td></tr>
  <tr><th>Estornados</th><td id="dash-refunded">${d.refunded}</td></tr>
</table></section>`;
}
