# ConcursoWatch — Monitoramento Inteligente de Concursos Públicos

![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)
![Angular 19](https://img.shields.io/badge/Angular-19-DD0031?logo=angular&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_%2B_RLS-3ECF8E?logo=supabase&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Google_Gemini-Structured_Outputs-8E75B2?logo=googlegemini&logoColor=white)
![Cost](https://img.shields.io/badge/Infra_Cost-%240%2Fmonth_(100%25_Free_Tier)-brightgreen)

Plataforma fullstack para monitoramento automatizado de **novos editais, retificações, prazos e alertas no Telegram**, projetada para operar com **custo zero (100% Free Tier, sem cartão de crédito)**.

---

## Arquitetura do Sistema

```mermaid
flowchart LR
    GA["GitHub Actions\n(Cron a cada 6h)"] --> W["Python Worker\n(httpx + BS4 + Strategy/Adapter)"]
    W -->|"SHA-256 igual"| SKIP["Ignora\n(0 tokens gastos)"]
    W -->|"Novo ou Retificado"| PDF["Extrator Local PDF\n(pypdf + pdfplumber)"]
    PDF -->|"Seções relevantes"| AI["Google Gemini API\n(Structured Outputs / Pydantic)"]
    AI --> DB[("Supabase PostgreSQL\n+ RLS + Full-Text Search")]
    W -->|"Matching de Perfis"| TG["Telegram Bot API\n(Imediato & Digest Diário)"]
    FE["Frontend Angular 19\n(Vercel Hobby)"] -->|"anon key (RLS SELECT)"| DB
```

---

## Diferenciais de Engenharia

- **Economia Agressiva de Tokens (SHA-256 + Filtragem Local):** o worker normaliza cada edital e gera um hash SHA-256 antes de baixar PDFs ou chamar a IA. Apenas editais inéditos ou retificados passam pela extração local de PDF (`pypdf` com *fallback* para `pdfplumber`) e pela pontuação de seções relevantes.
- **Gemini Structured Outputs com Pydantic:** respostas garantidas em JSON tipado (`EditalStructuredOutput` e `RetificacaoDiffOutput`), incluindo *score* de confiança (`confianca_extracao`) e resumo semântico de mudanças entre versões.
- **Extensibilidade via *Strategy/Adapter*:** novas bancas e portais são adicionados herdando de `ScraperAdapter` em `worker/src/concurso_watch/scrapers/`, com *retries* exponenciais (`tenacity`), *rate limiting* e `User-Agent` explícito.
- **Segurança por Padrão (RLS):** o frontend Angular utiliza exclusivamente a `anon key` do Supabase com *Row Level Security* habilitado (`SELECT` público e escrita isolada por `auth.uid()`), enquanto o worker opera via `service_role` em *GitHub Secrets*.
- **Modo Demo Automático:** sem credenciais configuradas, o frontend inicializa com dados demonstrativos locais para avaliação imediata.

---

## Estrutura do Monorepo

```text
concurso-web/
├── .github/workflows/monitor.yml   # Cron a cada 6h + testes unitários
├── supabase/schema.sql             # Tabelas, índices GIN/FTS, triggers e RLS
├── worker/                         # Pipeline Python 3.12+ (coleta, PDF, Gemini, Telegram)
│   ├── src/concurso_watch/
│   └── tests/                      # Testes unitários (pytest)
├── frontend/                       # Angular 19 + Tailwind CSS + Playwright E2E
│   ├── src/app/
│   └── e2e/
├── docker-compose.yml              # Ambiente local em 1 comando
└── .env.example
```

---

## Como Rodar Localmente com Docker

1. Copie o arquivo de variáveis de ambiente:
   ```bash
   cp .env.example .env
   ```
2. Suba o frontend Angular (disponível em `http://localhost:4200` em Modo Demo imediato):
   ```bash
   docker compose up frontend
   ```
3. Execute os testes unitários do worker Python:
   ```bash
   docker compose --profile test run --rm worker-test
   ```
4. Execute o worker completo (requer `.env` preenchido):
   ```bash
   docker compose --profile worker run --rm worker
   ```

---

## Testes E2E (Playwright)

```bash
cd frontend
npm install
npx playwright install chromium
npm run test:e2e
```

---

## Guia de Deploy 100% Gratuito

1. **Banco de Dados (Supabase Free Tier):**
   - Crie um projeto no [Supabase](https://supabase.com/) e execute [supabase/schema.sql](supabase/schema.sql) no **SQL Editor**.
2. **IA (Google AI Studio Free Tier):**
   - Gere sua chave em [aistudio.google.com](https://aistudio.google.com/) (`GEMINI_API_KEY`).
3. **Bot do Telegram:**
   - Crie um bot gratuito via `@BotFather` e obtenha o `TELEGRAM_BOT_TOKEN`.
4. **Automação (GitHub Actions em repositório público):**
   - Em **Settings > Secrets and variables > Actions**, cadastre:
     - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `TELEGRAM_BOT_TOKEN`.
   - O workflow [.github/workflows/monitor.yml](.github/workflows/monitor.yml) rodará automaticamente a cada 6 horas.
5. **Frontend (Vercel Hobby):**
   - Importe o repositório na Vercel apontando o *Root Directory* para `frontend/`, *Build Command* `npm run build` e *Output Directory* `dist/concurso-watch/browser`.
