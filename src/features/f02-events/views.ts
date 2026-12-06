import { html, layout, type LayoutUser, type SafeHtml } from '../../shared/html.js';
import { centsToInput, formatBRL } from '../../shared/money.js';
import { formatDateTime, toLocalInput } from '../../shared/time.js';
import { STATUS_LABEL, type EventRow } from './repo.js';
import type { EventPageContext, ManagementContext } from './sections.js';

function errorsBlock(errors?: string[]): SafeHtml | '' {
  if (!errors?.length) return '';
  return html`<ul class="error" role="alert">${errors.map((e) => html`<li>${e}</li>`)}</ul>`;
}

function eventFields(v: Record<string, string>): SafeHtml {
  return html`
  <label>Nome <input name="name" value="${v.name ?? ''}" required maxlength="200"></label>
  <label>Data e hora de início <input name="startsAt" type="datetime-local" value="${v.startsAt ?? ''}" required></label>
  <label>Local <input name="venue" value="${v.venue ?? ''}" required maxlength="200"></label>
  <label>Lotação <input name="capacity" type="number" min="1" step="1" value="${v.capacity ?? ''}" required></label>
  <label>Preço (R$) <input name="price" inputmode="decimal" value="${v.price ?? ''}" required placeholder="100,00"></label>`;
}

export function eventToForm(e: EventRow): Record<string, string> {
  return {
    name: e.name,
    startsAt: toLocalInput(e.starts_at),
    venue: e.venue,
    capacity: String(e.capacity),
    price: centsToInput(e.price_cents),
  };
}

export function organizerListPage(user: LayoutUser, events: EventRow[]): string {
  const rows = events.map(
    (e) => html`<tr>
      <td><a href="/organizador/eventos/${e.id}">${e.name}</a></td>
      <td>${formatDateTime(e.starts_at)}</td>
      <td>${e.venue}</td>
      <td>${STATUS_LABEL[e.status]}</td>
    </tr>`,
  );
  return layout({
    title: 'Meus eventos',
    user,
    body: html`<h1>Meus eventos</h1>
<p><a href="/organizador/eventos/novo">Novo evento</a></p>
${
  events.length
    ? html`<table><thead><tr><th>Evento</th><th>Início</th><th>Local</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`
    : html`<p>Você ainda não tem eventos.</p>`
}`,
  });
}

export function newEventPage(user: LayoutUser, values: Record<string, string> = {}, errors?: string[]): string {
  return layout({
    title: 'Novo evento',
    user,
    body: html`<h1>Novo evento</h1>
${errorsBlock(errors)}
<form method="post" action="/organizador/eventos/novo">
  ${eventFields(values)}
  <button type="submit">Criar rascunho</button>
</form>
<p><a href="/organizador/eventos">Voltar</a></p>`,
  });
}

export function managementPage(ctx: ManagementContext, sections: SafeHtml[]): string {
  const e = ctx.event;
  const editable = e.status !== 'cancelled';
  const values = ctx.formValues ?? eventToForm(e);
  return layout({
    title: `Gestão · ${e.name}`,
    user: ctx.user,
    body: html`<h1>${e.name}</h1>
${ctx.notice ? html`<p class="notice" role="status">${ctx.notice}</p>` : ''}
${errorsBlock(ctx.errors)}
<dl>
  <dt>Status</dt><dd id="event-status">${STATUS_LABEL[e.status]}</dd>
  <dt>Início</dt><dd>${formatDateTime(e.starts_at)}</dd>
  <dt>Local</dt><dd>${e.venue}</dd>
  <dt>Lotação</dt><dd id="event-capacity">${e.capacity}</dd>
  <dt>Preço</dt><dd id="event-price">${formatBRL(e.price_cents)}</dd>
</dl>
${e.status === 'published' ? html`<p><a href="/eventos/${e.id}">Ver página pública</a></p>` : ''}
${
  e.status === 'draft'
    ? html`<form method="post" action="/organizador/eventos/${e.id}/publicar"><button type="submit">Publicar</button></form>`
    : ''
}
${sections}
${
  editable
    ? html`<section id="editar"><h2>Editar evento</h2>
<form method="post" action="/organizador/eventos/${e.id}/editar">
  ${eventFields(values)}
  <button type="submit">Salvar</button>
</form></section>`
    : html`<p>Evento cancelado: não pode ser editado nem publicado.</p>`
}
<p><a href="/organizador/eventos">Voltar para meus eventos</a></p>`,
  });
}

export function showcasePage(user: LayoutUser | null, events: EventRow[]): string {
  const items = events.map(
    (e) => html`<li class="event">
      <a href="/eventos/${e.id}"><strong>${e.name}</strong></a> —
      ${formatDateTime(e.starts_at)} · ${e.venue} · ${formatBRL(e.price_cents)}
    </li>`,
  );
  return layout({
    title: 'Vitrine',
    user,
    body: html`<h1>Vitrine de eventos</h1>
${events.length ? html`<ul>${items}</ul>` : html`<p>Nenhum evento à venda no momento.</p>`}`,
  });
}

export function publicEventPage(ctx: EventPageContext, sections: SafeHtml[]): string {
  const e = ctx.event;
  return layout({
    title: e.name,
    user: ctx.user,
    body: html`<h1>${e.name}</h1>
<dl>
  <dt>Início</dt><dd>${formatDateTime(e.starts_at)}</dd>
  <dt>Local</dt><dd>${e.venue}</dd>
  <dt>Preço</dt><dd>${formatBRL(e.price_cents)}</dd>
</dl>
${sections}
<p><a href="/">Voltar para a vitrine</a></p>`,
  });
}
