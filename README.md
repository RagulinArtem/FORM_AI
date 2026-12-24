# Form AI

Мобильный full-stack MVP дневника силовых тренировок: фиксация веса, повторений и RPE, статистика прогресса и объяснимая рекомендация на следующее занятие.

## Что реализовано

- Персональный план по профилю: детерминированный конструктор (`POST /api/plan/generate`) подбирает упражнения, диапазоны повторений, подходы и стартовые веса по цели, уровню и недельной частоте; веса знакомых упражнений сохраняются, решения объясняются списком rationale.
- Таймер занятия, отметки выполнения и сохранение в SQLite.
- Дашборд объёма, регулярности и динамики рабочего веса.
- AI-анализ через OpenRouter со структурированным JSON-ответом; в запрос передаются реальные цель, уровень и частота профиля, но не имя пользователя.
- Детерминированный retrieval карточек текущих упражнений и правил по RPE; карточки команды, привязанные к упражнению, попадают в запрос только при наличии этого упражнения в плане.
- Ответы на вопросы о технике (`POST /api/technique/ask`): лёгкий русский стемминг находит карточки, LLM отвечает только по ним, без LLM работает grounded fallback из полей карточки; вопросы вне базы получают честный ответ о границах знаний.
- Мотивация и напоминания: сервер вычисляет серию недель с тренировками, дни с последней сессии и ожидаемый интервал по графику; на странице тренировки показывается баннер-напоминание.
- Серверное ограничение шага веса от −10% до +5%: округление идёт внутрь границы (вниз при повышении, вверх при снижении), лимит перепроверяется при применении; выход за границу блокируется.
- Аудит согласованности: веса «N кг» в тексте разбора сверяются с планом изменений, расхождения фиксируются в `trace.consistencyIssues`.
- Явно маркированный rule-based fallback при недоступности модели.
- Техника, ошибки, регрессии, прогрессии и источники упражнений.
- Четыре изолированных демо-профиля с раздельными планами, историей и рекомендациями.
- Восстановление демо-данных только текущего профиля.
- Командная обратная связь, сводка качества и CSV export.
- In-app пополнение RAG с этапами `draft → reviewed → approved`; только approved влияет на retrieval.
- AI traces: модель/режим, latency, tokens, prompt/knowledge versions, retrieved IDs и fallback reason.
- Экспорт CSV snapshot операционных метрик и копирование сводки AI-запроса для материалов защиты.

Шесть исходных тренировок каждого нового профиля — демонстрационные данные, а не реальные измерения пользователя.

## Стек

React 19, TypeScript, Vite, Tailwind CSS, Express, better-sqlite3/SQLite. Шрифты Manrope и Unbounded поставляются локально через Fontsource.

## Локальный запуск

Требуется Node.js 20+.

```bash
npm ci
cp .env.example .env
# Для реальной модели заполнить OPENROUTER_API_KEY в .env
npm run dev -- --host 0.0.0.0 --port 7100
```

Команда создаёт сборку, затем открывает preview на указанном порту; API — на `127.0.0.1:8787`. Запросы `/api` проксируются preview-сервером. Без AI-ключа приложение работает в режиме локальных правил.

Проверки:

```bash
npm run lint
npm run build
npm run validate:knowledge
npm run evaluate
npm run test:features
# При запущенном приложении:
npm run test:e2e
npm run test:team
```

## Production

```bash
npm ci
npm run build
NODE_ENV=production PORT=18700 npm start
```

Express раздаёт `dist` и обрабатывает client-side routes. Постоянная база задаётся через `DATABASE_PATH`. Текущее командное демо: `https://form.5-129-243-18.sslip.io`; общие Basic Auth credentials передаются отдельно и не хранятся в Git.

`deploy/form-ai.service` — systemd unit; `deploy/nginx-form-ai.conf` — HTTPS/Basic Auth reverse proxy. Перед миграцией базы нужен SQLite backup с учётом WAL.

## AI и шлюз

Локально backend может обращаться к OpenRouter напрямую:

```dotenv
OPENROUTER_API_KEY=...
OPENROUTER_MODEL=deepseek/deepseek-v4.1-flash
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

Если регион приложения недоступен провайдеру, используется отдельный US HTTPS-шлюз. Основному приложению нужны:

```dotenv
AI_GATEWAY_URL=https://<gateway-host>/v1/chat/completions
AI_GATEWAY_SECRET=<длинная случайная строка>
```

Есть два варианта шлюза без хранения секретов в репозитории:

- `deploy/Caddyfile.form-ai` — отдельный hostname и env-переменные в существующем Caddy;
- `gateway/server.js` — минимальный Node HTTP proxy на `127.0.0.1:8788`.

Публичный health endpoint: `GET /health`. Completion endpoint принимает `x-gateway-key`. Не публиковать `.env`, пароли, systemd overrides и ключи в Git.

## API

Все рабочие запросы принимают `X-Profile-Id` (`artem`, `teammate-2`, `teammate-3`, `teammate-4`). По умолчанию используется `artem`.

- `GET /api/health`
- `GET /api/bootstrap`
- `GET /api/exercises`
- `PUT /api/profile`
- `POST /api/profile/reset` с `{ "confirm": true }`
- `POST /api/workouts`
- `POST /api/coach/analyze`
- `POST /api/coach/apply/:id`
- `GET|POST /api/feedback`
- `GET /api/metrics`
- `GET|POST /api/knowledge/contributions`
- `PUT /api/knowledge/contributions/:id` — модерация

## Границы MVP

- Только зал и одна программа верха тела; баскетбол и стрит-воркаут не реализованы.
- Демо-профили — не регистрация и не приватные аккаунты. Для реальных пользователей нужны auth и серверная авторизация.
- Retrieval — отбор JSON/SQLite-карточек, без embeddings, pgvector и tool-calling loop.
- Нет видеоанализа техники и автоматического распознавания упражнений.
- Метрики доступны в приложении; внешние uptime-алерты ещё не настроены.
- AI не является врачом и не должен использоваться при боли или необычных симптомах.

## Данные и источники

Базовые карточки находятся в `data/`. Встроены ACSM Position Stand 2026 (PMID 41843416, DOI `10.1249/MSS.0000000000003897`) и ACSM Progression Models 2009 (PMID 19204579). In-app approved-карточки хранятся в SQLite и сразу попадают в следующий retrieval. JSON-файлы из `data/contributions/` не активируются автоматически и требуют переноса maintainer.

## Командная работа и экзамен

- `docs/TEAM_TESTING.md` — доступ, профили и приёмочные сценарии.
- `docs/RAG_CONTRIBUTING.md` — добавление и ревью источников.
- `docs/EVALUATION.md` — offline/online evaluation, ручная разметка и SLO.
- `docs/EXAM_EVIDENCE.md` — архитектура, обоснования, NFR, cost model и риски по критериям задания.
- GitHub issue forms — дополнительный канал для дефектов и материалов.
- GitHub Actions автоматически проверяет JSON-вклады в PR и `main`.
