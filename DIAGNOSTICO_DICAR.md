# Diagnóstico técnico do DiCar

**Data da análise:** 28/12/2026
**Base analisada:** commit `4be03c4` (branch `main`)
**Escopo:** todos os arquivos versionados: `api/` inteira, `public/app.html`, `public/index.html`, `public/css/style.css`, `public/manifest.json`, `vercel.json`, `package.json`. Do `.env`, só os nomes das variáveis foram lidos, não os valores.

---

## Resumo

A base é pequena e fácil de entender (Express 5 + MySQL/TiDB via `mysql2`, hospedada na Vercel, frontend em HTML/JS puro). Há bons fundamentos: todas as queries usam parâmetros (sem SQL injection), a maioria das rotas confere se o veículo pertence ao usuário, as senhas usam bcrypt e o cadastro exige confirmação por e-mail.

Mesmo assim, **há quatro falhas de segurança que precisam de correção antes de qualquer funcionalidade nova** (S1 a S4). Também há bugs que o usuário vai encontrar no uso normal: títulos com apóstrofo ("Troca d'óleo") quebram os botões, as datas ficam erradas depois das 21h e os erros não aparecem para o usuário.

A maior lacuna estrutural é que **o schema do banco não está no repositório**. Por isso, alguns pontos (B8, cascatas ao excluir um veículo, índices) não puderam ser verificados.

---

## 1. Segurança

### S1. Tomada de conta antes do cadastro (crítico)

**Onde:** `api/routes/authRoutes.js:86-90` e `:172-175`

**Como acontece:**
1. O atacante cadastra o e-mail da vítima com uma senha que ele escolhe e não confirma o código. A conta fica `verificado = FALSE`, mas com o `senha_hash` do atacante.
2. Mais tarde, a vítima entra com "Login com Google". O código encontra a conta pelo e-mail, grava o `google_id` e define `verificado = TRUE`, **sem apagar o `senha_hash` do atacante**.
3. O atacante passa a entrar na conta da vítima com a senha dele.

Além disso, o campo `email_verified` do payload do Google não é checado antes de vincular a conta pelo e-mail.

**Correção:** ao vincular via Google uma conta que ainda não foi verificada, apagar o `senha_hash` (e o código pendente). Exigir `payload.email_verified === true`. De preferência, buscar o usuário primeiro pelo `google_id`.

### S2. Acesso a pagamentos de outros usuários (IDOR) (crítico)

**Onde:** `api/routes/carroDadosRoutes.js:158-162` (DELETE pagamentos-fixos) e `:148-156` (POST pagar)

A rota confere se `veiculoId` pertence ao usuário, mas:
- `DELETE /:veiculoId/pagamentos-fixos/:pagamentoId` apaga com `WHERE id = ?`, **sem relacionar o pagamento ao veículo**;
- `POST /:veiculoId/fixos/:fixoId/pagar` insere um pagamento para qualquer `fixoId`, sem conferir se a despesa fixa é daquele veículo.

Qualquer usuário logado pode usar o próprio `veiculoId` e apagar ou criar pagamentos de outros usuários só trocando o id.

**Correção:** fazer JOIN com `despesas_fixas` e conferir `df.veiculo_id = ?` nas duas rotas. A melhoria estrutural é a A3.

### S3. JWT na URL e falta de validação CSRF no redirect do Google (alto)

**Onde:** `api/routes/authRoutes.js:196`, `public/index.html:113-121`

O redirect manda o usuário para `/index.html?google_token=<JWT>`. O token, que vale 7 dias, fica:
- no histórico do navegador;
- nos logs de acesso da Vercel e de qualquer proxy no caminho;
- possivelmente no `Referer` de requisições a terceiros feitas antes do `replaceState`.

O modo redirect do Google também envia um `g_csrf_token` (no cookie e no body) que deveria ser comparado, e hoje não é.

**Correção:** validar o `g_csrf_token` (cookie == body). Em vez de pôr o JWT na URL, gravar um cookie `HttpOnly; Secure; SameSite=Lax` de curta duração, ou passar um código de troca de uso único (com validade de segundos) que o frontend troca pelo token via POST.

### S4. Injeção de HTML no e-mail transacional (alto)

**Onde:** `api/routes/authRoutes.js:54`

O `nome` informado no cadastro é inserido sem escape no HTML do e-mail. Somado ao S1 (qualquer pessoa pode iniciar um cadastro com qualquer e-mail), isso permite mandar **e-mails de phishing com o remetente oficial do DiCar** para qualquer endereço, com links e conteúdo do atacante.

**Correção:** escapar `nome` (`& < > " '`) antes de interpolar e limitar o tamanho do campo (ex.: 80 caracteres).

### S5. Proteção fraca contra força bruta nos códigos (médio/alto)

**Onde:** `api/routes/authRoutes.js:23-27`, `:33-35`, `:107-126`, `:223-247`

- O `express-rate-limit` usa armazenamento em memória. Na Vercel (serverless), cada instância tem o próprio contador e ele zera a cada cold start.
- Sem `app.set('trust proxy', ...)`, o IP visto tende a ser o do proxy da Vercel. O limite pode acabar compartilhado entre todos os usuários (bloqueando quem não devia) ou simplesmente não proteger ninguém.
- O código de 6 dígitos é gerado com `Math.random()`, que não é criptograficamente seguro.
- O código fica salvo em texto puro no banco.
- Não há contador de tentativas por conta: com vários IPs, dá para testar as 900 mil combinações.
- A mesma coluna `codigo_verificacao` serve para confirmar o cadastro e para recuperar a senha.
- `/google` e `/google-redirect` não têm rate limit.
- `codigo.trim()` sem checar `codigo` primeiro gera um erro 500 (`:112`, `:234`).

**Correção:** `crypto.randomInt(100000, 1000000)`; salvar o hash do código (SHA-256 basta, já que expira); coluna `tentativas_codigo`, invalidando o código após 5 erros; coluna `codigo_tipo` (`CADASTRO`/`RESET`); rate limit com store persistente (tabela no próprio MySQL ou Upstash Redis) e `trust proxy` configurado.

### S6. XSS e HTML quebrado no frontend (médio)

**Onde:** `public/app.html:397`, `:459-479`, `:546-558`, `:671-683`, `:551`, `:674`

- Todo dado do usuário (modelo, título, links) entra por `innerHTML` sem escape.
- Os handlers usam `onclick='abrirConcluir(${JSON.stringify(p)})'`. Qualquer apóstrofo nos dados fecha o atributo (ver B1) e abre espaço para injeção.
- `link_comprovante` e `link_pasta_drive` aceitam `javascript:...` e são renderizados como `href`.

Hoje o impacto é XSS contra o próprio usuário (cada um vê só os próprios dados). Isso vira vulnerabilidade real assim que houver compartilhamento de veículo entre usuários, e o token no `localStorage` seria exposto.

**Correção:** função `esc()` para todo texto interpolado; guardar só o `id` em `data-id` e usar delegação de eventos (`addEventListener`) com lookup em um `Map` local; aceitar apenas URLs `https:` no backend e no frontend.

### S7. Pontos de endurecimento (baixo)

- `cors()` aberto para qualquer origem (`api/index.js:11`). Como o front e a API estão no mesmo domínio, CORS nem é necessário.
- JWT de 7 dias no `localStorage`, sem como revogar (logout, troca de senha). Sugestão: coluna `token_version` no usuário, conferida no middleware.
- As mensagens revelam quais e-mails estão cadastrados: "Este e-mail já está cadastrado" e "Esta conta usa Login com Google".
- O `auth.js` devolve 403 para token inválido (o correto é 401), e o frontend desloga em **qualquer** 403, inclusive "Acesso negado" de regra de negócio.
- Faltam headers de segurança (CSP, `X-Content-Type-Options`, etc.). O `helmet` resolve.

---

## 2. Bugs funcionais

### B1. Apóstrofo quebra os botões

**Onde:** `public/app.html:462`, `:473`, `:475`, `:557`, `:679`, `:682`, `:702`

Uma pendência ou manutenção chamada **"Troca d'óleo"** (muito comum em português) gera `onclick='abrirConcluir({"titulo":"Troca d'óleo",...})'`. O atributo termina no apóstrofo e os botões **Concluir/OK/Editar** daquele item param de funcionar. A correção é a mesma do S6.

### B2. Data padrão errada depois das 21h

**Onde:** `public/app.html:356-357`

`new Date().toISOString().split('T')[0]` devolve a data em **UTC**. No horário de Brasília (UTC-3), entre 21h e 23h59 todos os formulários vêm com a data de amanhã, e no último dia do mês o filtro "Controle Mensal" já abre no mês seguinte.

**Correção:** montar a data local (`getFullYear/getMonth/getDate`) ou usar `toLocaleDateString('sv-SE')`.

### B3. Erros silenciosos e registros duplicados

**Onde:** `public/app.html:362-370` e submits em `:710-827`

- Só o submit de parcela tem `try/catch`. Nos outros, se a API falha, o modal continua aberto sem nenhuma mensagem (a promise rejeitada some no console).
- Respostas 500 do Express 5 vêm em HTML, então o `res.json()` lança exceção e a mensagem real se perde.
- Os botões não são desabilitados durante a requisição: clique duplo gera registros duplicados.
- Os `deletar*()` também não tratam erro.

**Correção:** um wrapper `submeter(form, fn)` que desabilita o botão, mostra loading, trata o erro com o modal padrão e reabilita o botão no final. No `api()`, conferir o `content-type` antes do `.json()`.

### B4. Sugestão do número da parcela pode bater com uma existente

**Onde:** `public/app.html:579`

`parc-num = parcelas.length + 1`. Se o usuário apaga a parcela 3 de 5, a próxima sugestão é 5, que já existe (aparece o erro `ER_DUP_ENTRY`). A sugestão também é preenchida uma vez só, ao carregar o financiamento, e não ao abrir o modal.

**Correção:** sugerir `max(numero_parcela) + 1`, ou o primeiro número que falta.

### B5. "Gasto acumulado no mês" mostra um número enganoso

**Onde:** `public/app.html:691`

- O valor depende do mês escolhido no filtro da **aba Custos**: ao navegar para março, o card do Início passa a mostrar março sem avisar.
- Ele soma só as despesas fixas pagas e a gasolina; **ignora manutenções e parcelas do financiamento**.

**Correção:** o Início deve mostrar sempre o mês atual, com um endpoint de resumo (`/api/dados/:veiculoId/resumo/:mesAno`) que some todas as categorias.

### B6. Concluir pendência não é atômico

**Onde:** `api/routes/carroDadosRoutes.js:51-58`

O INSERT na tabela de manutenções e o DELETE da pendência rodam sem transação. Uma falha entre os dois gera dados duplicados ou perdidos.

**Correção:** `const conn = await db.getConnection(); await conn.beginTransaction(); ... commit/rollback`.

### B7. Respostas de sucesso falsas e falta de validação

**Onde:** todos os `PUT`, `DELETE` e `POST` de `carroDadosRoutes.js`; `veiculosRoutes.js:32-43`

- Os PUTs respondem "atualizado!" mesmo com `affectedRows === 0` (id inexistente ou de outro veículo).
- Não há validação no servidor: `prioridade` fora de `ALTA/MEDIA/BAIXA`, valores negativos, `dia_vencimento` igual a 45, `titulo` vazio ou com 10 mil caracteres, datas inválidas e `mesAno` fora do formato `YYYY-MM` são todos aceitos.
- Os campos de link aceitam qualquer esquema (ver S6).

### B8. Formato de `data_proxima` (descartado após ler o schema)

O schema mostra `data_proxima varchar(7)`, compatível com o `"YYYY-MM"` do `<input type="month">`, e a exibição `"2027-03"` → `"03/2027"` funciona. **Não é bug.** Fica só a recomendação de validar o formato no backend (B7).

### B9. Outros detalhes

- ~~Excluir um veículo depende de `ON DELETE CASCADE`~~ **Confirmado no schema:** todas as tabelas filhas têm `ON DELETE CASCADE` (usuário → veículos → pendências, manutenções, parcelas, despesas fixas → pagamentos, abastecimentos). Excluir um veículo apaga todo o histórico dele, como o `confirm()` avisa.
- Colunas que existem no banco e não são usadas: `abastecimentos.litros`, `manutencoes.categoria`, `manutencoes.local_servico`, `pendencias.categoria`, `pendencias.custo_estimado`. São uma boa base para as oportunidades de produto (consumo km/l, categorias, custo estimado de pendências).
- `POST /fixos/:fixoId/pagar` devolvia erro 500 ao pagar duas vezes no mesmo mês (o banco tem `uk_pagamento_mes`). Corrigido junto com o S2: agora responde com uma mensagem clara.
- Com zero veículos, o select mostra "Adicionar veículo" como opção e as abas ficam vazias, sem orientação.
- O valor padrão do ano do veículo é fixo em `2004` (`app.html:144`, `:405`).
- A busca de custos usa `DATE_FORMAT(data_abastecimento, '%Y-%m') = ?`, que impede o uso de índice. O ideal é um intervalo `>= início AND < início do mês seguinte` (irrelevante no volume atual).

---

## 3. Arquitetura e engenharia

### A1. Schema do banco fora do repositório (alta prioridade)

Não há `schema.sql`, migrations nem seed. Consequências:
- ninguém consegue subir o ambiente do zero;
- não dá para revisar FKs, cascatas, índices, `UNIQUE` (o `ER_DUP_ENTRY` de parcelas indica que existe um, mas não está documentado) e tipos de coluna;
- mudanças no banco não têm histórico.

**Ação:** exportar o `SHOW CREATE TABLE` de todas as tabelas para `db/migrations/001_inicial.sql` e adotar migrations numeradas (um script simples ou uma ferramenta como `dbmate`).

### A2. Sem testes, lint ou CI

O `npm test` só falha. Recomendações:
- testes de integração da API (`node:test` ou `vitest` + `supertest`) com um MySQL de teste, cobrindo **primeiro autenticação e posse de dados**, que é onde estão S1, S2 e S5;
- ESLint + Prettier;
- GitHub Actions rodando lint e testes a cada push.

### A3. Checagem de dono do veículo repetida

`validarDonoVeiculo` é chamado manualmente em 17 rotas. Esquecer uma vez gera um IDOR, e foi o que quase aconteceu no S2 (a checagem existe, mas não cobre o recurso filho). **Ação:** `router.param('veiculoId', ...)`, que valida uma vez e anexa `req.veiculo`. As queries de recursos filhos devem sempre filtrar por `veiculo_id`.

### A4. Sem tratamento central de erros e sem validação de entrada

- `carroDadosRoutes.js` não tem nenhum `try/catch`. O Express 5 encaminha as rejeições ao handler padrão, que responde em HTML e, fora de produção, expõe o stack trace.
- **Ação:** middleware de erro no `index.js` que sempre responde `{ erro }` em JSON e registra o log; validação de schema por rota (ex.: `zod`).

### A5. Frontend monolítico

`app.html` tem 830 linhas com HTML, estado e lógica misturados e funções globais. Ainda não precisa de framework, mas vale:
- separar em `public/js/api.js`, `public/js/render/*.js` e `public/js/forms.js` (ES modules nativos, sem build);
- centralizar o estado (veículo ativo, mês) e as funções de renderização;
- tirar os estilos inline para o CSS.

### A6. Configuração e dependências

- A dependência `resend` está instalada e não é usada. Gmail SMTP em produção tem limite diário baixo, exige senha de app e costuma cair em spam. **Trocar para o Resend** (com domínio verificado) resolve as duas coisas.
- O Google Client ID está fixo no `index.html:220` e repetido no `.env`. Expor via `/api/config` ou manter um único lugar documentado.
- `db.js` usa por padrão a porta 4000 e o banco `dicar_db` (TiDB), um acoplamento implícito que não está documentado.
- `express.static` dentro da função serverless duplica o que o `vercel.json` já faz.
- Não há README com setup local, variáveis necessárias e deploy.

### A7. E-mail diferencia maiúsculas de minúsculas (descoberto no schema)

**Onde:** tabela `usuarios`, collation `utf8mb4_bin`; todas as buscas `WHERE email = ?` em `authRoutes.js`

Com a collation binária, `Joao@Gmail.com` e `joao@gmail.com` são e-mails **diferentes**, inclusive para o `UNIQUE KEY email`. Consequências:
- a mesma pessoa pode acabar com duas contas;
- quem se cadastrou com maiúscula e tenta entrar com minúscula recebe "E-mail ou senha inválidos";
- o Google devolve o e-mail em minúsculas, então o vínculo por e-mail falha e cria uma conta nova vazia.

**Correção (Fase 1):** normalizar com `email.trim().toLowerCase()` em todas as rotas. Antes disso, rodar uma query de leitura para encontrar duplicatas (`SELECT LOWER(email), COUNT(*) FROM usuarios GROUP BY 1 HAVING COUNT(*) > 1`) e então uma migration que converte os e-mails existentes para minúsculas.

---

## 4. Produto e UX/UI

### Desempenho e PWA

- `public/img/logo.jpeg` tem **1,16 MB** e é usada como logo, favicon e ícone PWA. Isso pesa no primeiro carregamento em 4G. **Ação:** gerar PNG/WebP em 32, 192 e 512 px (cada um com menos de 30 KB).
- O `manifest.json` declara um JPEG como `512x512`, sem ícone `maskable`.
- Não há service worker: o app não instala de verdade nem abre offline.

### Acessibilidade

- Os atalhos rápidos do Início são `<div onclick>`, que não recebem foco nem funcionam pelo teclado. Devem ser `<button>`.
- Os `<label>` não têm `for` ligado aos inputs, o que atrapalha leitores de tela.
- Os botões só com ícone têm apenas `title`; falta `aria-label`.
- Os modais não fecham com Esc nem com clique fora, não prendem o foco e não têm `role="dialog"`/`aria-modal`.
- Textos de 11 a 12,5px em `--text-sec` provavelmente não atingem o contraste AA.
- Não há estado de foco visível em botões (só em inputs: `style.css:69`).

### Consistência e feedback

- O login usa modal customizado, mas o app usa `alert()` e `confirm()` nativos. Unificar com um modal de confirmação próprio.
- Não há estados de carregamento (skeleton/spinner) nem mensagens de sucesso (toast).
- Telas vazias sem ação: o ideal é um onboarding do tipo "Cadastre seu primeiro carro" com um botão claro.
- "Nenhuma pendência pendente no momento" é redundante. Melhor: "Nenhuma pendência no momento".
- O contador mostra "pendência(s)"; fazer a pluralização correta.
- Rótulos de prioridade como "MEDIA" aparecem sem acento e em caixa alta; mapear para "Média".

### Oportunidades de produto (por valor)

1. **Hodômetro por veículo + lembretes.** Os campos `km_proxima` e `data_proxima` já existem, mas nada os usa. Guardar o km atual do carro e mostrar no Início "Troca de óleo em 800 km" / "Licenciamento vence em 12 dias" é o recurso central de um diário do carro.
2. **Abastecimento completo.** Litros, preço por litro, km no momento e tanque cheio, para calcular consumo (km/l) e custo por km.
3. **Relatórios.** Custo total do carro por mês e por ano, por categoria (combustível, manutenção, fixos, financiamento), com gráfico simples e exportação em CSV.
4. **Comprovantes.** Upload direto (ex.: Vercel Blob) em vez de link manual do Drive.
5. **Mais adiante:** compartilhar um veículo com outra pessoa (exige resolver o S6 antes), notificações push e categorias personalizadas.

**Métricas sugeridas:** usuários ativos por semana, registros por usuário por mês, % de manutenções com `km_proxima` preenchido (adoção de lembretes) e retenção em 30 dias.

---

## 5. Plano de ação priorizado

| Fase | Itens | Esforço estimado | Justificativa |
|---|---|---|---|
| **0. Urgente** | S1, S2, S3, S4 | ~1 dia | Podem ser explorados hoje, em produção |
| **1. Base** | A1 (schema versionado), A2 (testes de auth e posse de dados + CI), A3, A4, S5, A7 | 2–3 dias | Sem isso, toda correção futura é feita no escuro |
| **2. Bugs visíveis** | B1/S6, B2, B3, B4, B6, B7, B8 | 1–2 dias | São os problemas que o usuário sente no dia a dia |
| **3. UX** | Logo/ícones otimizados, acessibilidade, modais consistentes, loading e estados vazios, B5 | ~2 dias | Qualidade percebida e retenção |
| **4. Produto** | Hodômetro + lembretes → consumo → relatórios | Incremental | Diferencial do produto |
| **5. Evolução** | Modularizar o frontend (A5), trocar Gmail por Resend (A6), revogação de sessão, CORS restrito e headers (S7), README | Contínuo | Escala e manutenção |

### Status (28/12/2026)

| Item | Status |
|---|---|
| S1 | Corrigido localmente (`authRoutes.js`: `email_verified`, busca por `google_id`, limpeza da senha de conta não confirmada). Sem commit. |
| S2 | Corrigido localmente (`carroDadosRoutes.js`: posse checada em `pagar` e no `DELETE` de pagamento). Sem commit. |
| S3 | Corrigido localmente (`authRoutes.js` + `index.html`: validação do `g_csrf_token`, token no fragmento `#`). Sem commit. **Testar em preview da Vercel antes de produção.** |
| S4 | Corrigido localmente (`authRoutes.js`: escape do nome + limite de 100 caracteres). Sem commit. |
| A1 | Parcial: `db/schema.sql` criado a partir do dump. Faltam as migrations numeradas. |
| S1–S4 | Em produção desde `5cb41c0`, junto com a melhoria de entregabilidade do e-mail (texto puro + cabeçalhos). |
| A2 | Feito na branch `feat/fase-1-base`: testes com `node:test` (sem dependências novas) + CI no GitHub Actions. Lint ainda pendente. |
| A3 | Feito na branch `feat/fase-1-base`: `router.param('veiculoId')` em `api/middlewares/donoVeiculo.js`; veículo de outro usuário agora responde 404. |
| A4 | Feito na branch `feat/fase-1-base`: `api/validacao.js` + middleware central de erro em `api/index.js`. Cobre também a parte de validação do B7 e os links `javascript:` do S6 no backend. |
| A7 | Query de duplicatas rodada em produção em 28/12/2026: **nenhuma duplicata**, então a normalização pode ser feita sem mesclar contas. |

### Forma de execução sugerida

- Um commit por item, cada um com teste quando aplicável.
- A Fase 0 pode ir direto para produção assim que estiver revisada.
- Antes da Fase 1, é preciso o **schema atual do banco** (`SHOW CREATE TABLE` de `usuarios`, `veiculos`, `parcelas_pagas`, `pendencias`, `manutencoes`, `despesas_fixas`, `pagamentos_fixos`, `abastecimentos`). Ele também é necessário para fechar o B8 e o B9.

---

## Apêndice: mapa rápido do código

| Arquivo | Responsabilidade |
|---|---|
| `api/index.js` | App Express, montagem das rotas, health check |
| `api/config/db.js` | Pool MySQL/TiDB com TLS |
| `api/middlewares/auth.js` | Validação do JWT Bearer, define `req.usuarioId` |
| `api/routes/authRoutes.js` | Cadastro, verificação de e-mail, login, Google (JSON e redirect), recuperação de senha |
| `api/routes/veiculosRoutes.js` | CRUD de veículos, financiamento e parcelas |
| `api/routes/carroDadosRoutes.js` | Pendências, manutenções, despesas fixas e pagamentos, abastecimentos |
| `public/index.html` | Telas de autenticação + Google Identity Services |
| `public/app.html` | App inteiro (4 abas, 8 modais, toda a lógica do cliente) |
| `public/css/style.css` | Estilos (mobile-first, um breakpoint em 768px) |
| `vercel.json` | Rewrites: `/api/*` → função, resto → `public/` |
