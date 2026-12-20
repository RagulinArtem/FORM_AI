# Form AI

Мобильный full-stack MVP дневника силовых тренировок: фиксация веса, повторений и RPE, статистика прогресса и объяснимая рекомендация на следующее занятие.

## Что реализовано

- Программа из четырёх упражнений для верха тела и журнал фактических подходов.
- Таймер занятия, отметки выполнения и сохранение в SQLite.
- Дашборд объёма, регулярности и динамики рабочего веса.
- AI-анализ последних тренировок через OpenRouter со структурированным JSON-ответом.
- Retrieval карточек выполненных упражнений и правил адаптации по RPE.
- Серверное ограничение шага веса: от −10% до +5%; применение только после действия пользователя.
- Rule-based fallback при недоступности модели.
- Просмотр техники, ошибок, регрессий, прогрессий и источников.
- Профиль с целью, опытом и недельной частотой тренировок.

Шесть исходных тренировок в SQLite — демонстрационные данные для наполнения дашборда, а не реальные измерения пользователя.

## Стек

React 19, TypeScript, Vite, Tailwind CSS, Express, better-sqlite3/SQLite. Шрифты Manrope и Unbounded поставляются локально через Fontsource.

## Локальный запуск

Требуется Node.js 20+.

```bash
npm install
cp .env.example .env
# Заполнить OPENROUTER_API_KEY в .env
npm run dev -- --host 0.0.0.0 --port 7100
```

Команда сначала создаёт свежую сборку, затем открывает локальный preview на указанном порту; API — на `127.0.0.1:8787`. Запросы `/api` проксируются preview-сервером.

Проверки:

```bash
npm run build
npm run lint
```

## Production

```bash
npm ci
npm run build
NODE_ENV=production PORT=18700 npm start
```

Express раздаёт `dist` и обрабатывает client-side routes. В production каталог базы следует вынести в постоянное хранилище через `DATABASE_PATH`. Для одиночного приватного MVP внешний доступ можно ограничить Nginx Basic Auth и HTTPS.

## AI и шлюз

Локально backend может обращаться к OpenRouter напрямую:

```dotenv
OPENROUTER_API_KEY=...
OPENROUTER_MODEL=deepseek/deepseek-v4.1-flash
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

Для сервера, где OpenRouter недоступен, предусмотрен `gateway/server.js`. Он запускается отдельно на американском VPS, хранит OpenRouter key только в своём окружении и принимает запросы на `POST /v1/chat/completions` с заголовком `x-gateway-key`. Основному приложению тогда нужны:

```dotenv
AI_GATEWAY_URL=https://<gateway-host>/v1/chat/completions
AI_GATEWAY_SECRET=<длинная случайная строка>
```

Публичный health endpoint шлюза: `GET /health`. Шлюз должен быть доступен только по HTTPS. Не публиковать `.env`, пароли и ключи в Git.

## API

- `GET /api/health`
- `GET /api/bootstrap`
- `GET /api/exercises`
- `PUT /api/profile`
- `POST /api/workouts`
- `POST /api/coach/analyze`
- `POST /api/coach/apply/:id`

## Границы MVP

- Только зал и одна программа верха тела; баскетбол и стрит-воркаут не реализованы.
- Один локальный профиль, без регистрации и синхронизации между устройствами.
- Retrieval — детерминированный отбор JSON-карточек и правил, без pgvector и полноценного tool-calling loop.
- Нет видеоанализа техники и автоматического распознавания упражнений.
- AI не является врачом и не должен использоваться при боли или необычных симптомах.

## Данные и источники

Карточки и правила находятся в `data/`. Встроены ссылки на ACSM Position Stand 2026 (PMID 41843416, DOI `10.1249/MSS.0000000000003897`) и ACSM Progression Models 2009 (PMID 19204579). Для расширения базы нужна отдельная редакторская проверка формулировок и источников.
