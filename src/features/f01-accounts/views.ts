import { html, layout, type LayoutUser } from '../../shared/html.js';

export function signupPage(
  user: LayoutUser | null,
  values: { name?: string; email?: string } = {},
  error?: string,
): string {
  return layout({
    title: 'Criar conta',
    user,
    body: html`<h1>Criar conta de participante</h1>
${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<form method="post" action="/cadastro">
  <label>Nome <input name="name" value="${values.name ?? ''}" required maxlength="100"></label>
  <label>E-mail <input name="email" type="email" value="${values.email ?? ''}" required></label>
  <label>Senha <input name="password" type="password" required minlength="6"></label>
  <button type="submit">Criar conta</button>
</form>
<p>Já tem conta? <a href="/entrar">Entrar</a></p>`,
  });
}

export function loginPage(user: LayoutUser | null, values: { email?: string; next?: string } = {}, error?: string): string {
  return layout({
    title: 'Entrar',
    user,
    body: html`<h1>Entrar</h1>
${error ? html`<p class="error" role="alert">${error}</p>` : ''}
<form method="post" action="/entrar">
  <input type="hidden" name="next" value="${values.next ?? ''}">
  <label>E-mail <input name="email" type="email" value="${values.email ?? ''}" required></label>
  <label>Senha <input name="password" type="password" required></label>
  <button type="submit">Entrar</button>
</form>
<p>Participante novo? <a href="/cadastro">Criar conta</a></p>`,
  });
}

export function homePlaceholder(user: LayoutUser | null): string {
  return layout({
    title: 'Vitrine',
    user,
    body: html`<h1>Vitrine de eventos</h1><p>Nenhum evento à venda no momento.</p>`,
  });
}

export function organizerHome(user: LayoutUser): string {
  return layout({
    title: 'Área do organizador',
    user,
    body: html`<h1>Área do organizador</h1>
<p>Olá, ${user.name}.</p>
<p><a href="/organizador/eventos">Meus eventos</a></p>`,
  });
}
