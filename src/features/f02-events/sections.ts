import type { FastifyReply } from 'fastify';
import type { AppDeps } from '../../deps.js';
import type { SafeHtml } from '../../shared/html.js';
import type { SessionUser } from '../f01-accounts/users.js';
import type { EventRow } from './repo.js';
import { managementPage, publicEventPage } from './views.js';

export interface Flash {
  /** id da seção que deve exibir a mensagem. */
  section: string;
  message: string;
}

export interface ManagementContext {
  event: EventRow;
  user: SessionUser;
  deps: AppDeps;
  flash?: Flash;
  /** Mensagens da própria F02 (erros de edição, sucesso). */
  notice?: string;
  errors?: string[];
  formValues?: Record<string, string>;
}

export interface EventPageContext {
  event: EventRow;
  user: SessionUser | null;
  deps: AppDeps;
  flash?: Flash;
}

export interface Section<C> {
  id: string;
  /** Menor aparece primeiro. */
  order: number;
  render(ctx: C): SafeHtml | Promise<SafeHtml>;
}

const managementSections = new Map<string, Section<ManagementContext>>();
const eventPageSections = new Map<string, Section<EventPageContext>>();

/** Ponto de extensão da página de gestão (R04): check-in, cancelamento e painel se plugam aqui. */
export function registerManagementSection(section: Section<ManagementContext>): void {
  managementSections.set(section.id, section);
}

/** Ponto de extensão da página pública do evento: a compra (F03) se pluga aqui. */
export function registerEventPageSection(section: Section<EventPageContext>): void {
  eventPageSections.set(section.id, section);
}

async function renderSections<C>(sections: Map<string, Section<C>>, ctx: C): Promise<SafeHtml[]> {
  const ordered = [...sections.values()].sort((a, b) => a.order - b.order);
  const out: SafeHtml[] = [];
  for (const s of ordered) out.push(await s.render(ctx));
  return out;
}

export async function renderManagementPage(reply: FastifyReply, ctx: ManagementContext, statusCode = 200) {
  const sections = await renderSections(managementSections, ctx);
  return reply.code(statusCode).type('text/html; charset=utf-8').send(managementPage(ctx, sections));
}

export async function renderEventPage(reply: FastifyReply, ctx: EventPageContext, statusCode = 200) {
  const sections = await renderSections(eventPageSections, ctx);
  return reply.code(statusCode).type('text/html; charset=utf-8').send(publicEventPage(ctx, sections));
}
