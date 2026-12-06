# F01 — Contrato de avaliação

Feature: Fundação, harness e contas · PRD: F01-CA01…CA08 · Cross-feature atribuídos: nenhum (XF-01 fica no contrato da F02)

## Pré-requisitos de ambiente

- Docker em execução, Bash, `curl`. Nada de Node no host é necessário.
- Porta 3000 livre.
- Repositório no commit avaliado, sem alterações locais (`git status --porcelain` vazio).
- Variáveis usadas abaixo: `WEB=http://localhost:3000`. Se `localhost` resolver para outro serviço em `[::1]:3000` na máquina do avaliador, use `WEB=http://127.0.0.1:3000`.

## Itens

| # | Item | Como verificar | Esperado |
|---|---|---|---|
| C01 | Subida a partir de clone limpo | `git clone <repo> /tmp/catraca-eval && cd /tmp/catraca-eval && git checkout <sha> && ./scripts/up.sh` (sem nenhum outro passo, sem `.env`) | sai com código 0 |
| C02 | Health | `curl -s -o /dev/null -w "%{http_code}" $WEB/health` | `200` |
| C03 | Seed: organizador A entra | `curl -s -c a.txt -o /dev/null -w "%{http_code} %{redirect_url}" -d "email=organizador.a@catraca.dev&password=catraca123" $WEB/entrar` | `302` para `/organizador/eventos` |
| C04 | Seed: organizador B entra | idem com `organizador.b@catraca.dev` | `302` para `/organizador/eventos` |
| C05 | Seed: participante entra | idem com `participante@catraca.dev` | `302` para `/` |
| C06 | Login inválido | `curl -s -w "%{http_code}" -d "email=organizador.a@catraca.dev&password=errada" $WEB/entrar` | `401` e HTML com `E-mail ou senha inválidos` |
| C07 | Cadastro de participante | `curl -s -c p.txt -o /dev/null -w "%{http_code}" -d "name=Teste&email=novo$RANDOM@example.com&password=segredo1" $WEB/cadastro`, depois `curl -s -b p.txt $WEB/` | `302`; a página mostra o nome `Teste` e o link `Sair` |
| C08 | Cadastro: e-mail repetido | repetir o POST de C07 com o mesmo e-mail | `422` e `E-mail já cadastrado` |
| C09 | Cadastro: e-mail mal formado / campo vazio | POST com `email=semarroba` e outro com `name=` vazio | `422` nos dois, com mensagem de erro |
| C10 | Cadastro sempre cria participante | POST em `/cadastro` com `role=organizer` extra no corpo; com o cookie, `curl -s -o /dev/null -w "%{http_code}" -b p2.txt $WEB/organizador/eventos` | `403` |
| C11 | Logout | `curl -s -b p.txt -c p.txt -X POST $WEB/sair`, depois `curl -s -b p.txt $WEB/` | a página volta a mostrar `Entrar` e não mostra `Sair` |
| C12 | Visitante fora da área do organizador | `curl -s -o /dev/null -w "%{http_code} %{redirect_url}" $WEB/organizador/eventos` e `$WEB/organizador/eventos/evt_qualquer` | `302` para `/entrar…` nas duas |
| C13 | Participante fora da área do organizador | com o cookie de C05: `GET /organizador/eventos` e `GET /organizador/eventos/evt_qualquer` | `403` com `Acesso restrito a organizadores`, sem dados de eventos |
| C14 | Organizador entra na área | com o cookie de C03: `GET /organizador` | `200` |
| C15 | Gates passam | `./scripts/gates.sh; echo "exit=$?"` | saída mostra typecheck e testes do Vitest passando; `exit=0` |
| C16 | Gates falham de verdade | alterar temporariamente uma asserção em `tests/f01/` (ex.: esperar `201` onde é `302`), rodar `./scripts/gates.sh; echo "exit=$?"` e desfazer com `git checkout -- tests` | `exit` ≠ 0 |
| C17 | Derrubar encerra tudo | `./scripts/down.sh`; `docker ps --filter label=com.docker.compose.project=catraca -q \| wc -l`; `curl -s -m 3 $WEB/health; echo "curl=$?"` | `0` containers; `curl` com erro de conexão (código ≠ 0) |
| C18 | Subir de novo, seed idempotente | `./scripts/up.sh` de novo; repetir C03 e C05; `docker compose -p catraca exec -T db psql -U catraca -tAc "select count(*) from users where email like '%@catraca.dev'"` | sobe com código 0; logins funcionam; contagem = `3` |
| C19 | Modo padrão sem chave | `grep -rniE "stripe\|api[_-]?secret\|payment[_-]?key" docker-compose.yml .env* 2>/dev/null`; C01 já subiu sem `.env` | nenhuma chave de pagamento exigida |
| C20 | AGENTS.md / CLAUDE.md | ler `AGENTS.md` e `CLAUDE.md` | `AGENTS.md` tem os comandos `./scripts/up.sh`, `./scripts/down.sh`, `./scripts/gates.sh`, regras do projeto e mapa de artefatos; `CLAUDE.md` aponta para `AGENTS.md` |
| C21 | Texto do usuário é escapado | cadastrar com `name=<script>x</script>` e abrir `/` com o cookie | o HTML contém `&lt;script&gt;`, não `<script>x` |

Ao terminar: `./scripts/down.sh` e apagar o clone temporário.

## Mapeamento critério → itens

| Critério PRD | Itens |
|---|---|
| F01-CA01 | C01, C02, C19 |
| F01-CA02 | C03, C04, C05, C06 |
| F01-CA03 | C17, C18 |
| F01-CA04 | C15, C16 |
| F01-CA05 | C07, C08, C09, C11, C21 |
| F01-CA06 | C10 |
| F01-CA07 (R13) | C12, C13, C14 |
| F01-CA08 | C20 |
