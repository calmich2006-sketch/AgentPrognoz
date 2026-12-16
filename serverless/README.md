# Serverless: схема интеграции

Этот каталог пока содержит только документацию. Реализация зависит от выбранного провайдера.

## Рекомендуемая схема

```
Telegram Bot
   | webhook updates
   v
Serverless function: /api/telegram-webhook
   | Telegram Bot API (secret token)
   v
Telegram

Telegram Mini App (index.html)
   | HTTPS fetch
   v
Serverless function: /api/*
   | validate initData, business logic
   v
Database / external forecast providers
```

## Переменные окружения

Создайте их в панели serverless-провайдера, не в репозитории:

- `TELEGRAM_BOT_TOKEN` — токен от BotFather.
- `TELEGRAM_WEBHOOK_SECRET` — случайная длинная строка для проверки заголовка webhook.
- `APP_BASE_URL` — публичный HTTPS URL приложения.
- `ALLOWED_ORIGIN` — домен Mini App для CORS, если API размещён отдельно.

## Порядок запуска

1. Опубликовать статические файлы Mini App на HTTPS-хостинге.
2. Создать serverless endpoint для webhook Telegram.
3. Проверять секрет webhook через заголовок `X-Telegram-Bot-Api-Secret-Token`.
4. Отвечать Telegram быстро (HTTP 200); тяжёлые задачи выполнять асинхронно.
5. Создать API endpoint для Mini App.
6. На каждом защищённом запросе отправлять с клиента `Telegram.WebApp.initData` в заголовке, например `Authorization: tma <initData>`.
7. На сервере проверять подпись `initData` по официальному алгоритму Telegram и проверять `auth_date`. Не использовать `initDataUnsafe` как доказательство личности.
8. После проверки извлекать Telegram user ID и применять бизнес-логику.
9. Настроить webhook через метод Telegram Bot API `setWebhook`, указав HTTPS URL функции и `secret_token`.

## Ключевые правила безопасности

- Не публиковать bot token, webhook secret и ключи сторонних API.
- Не хранить секреты в клиентском коде.
- Ограничивать CORS своим доменом.
- Проверять входные данные и права пользователя на сервере.
- Для длительных вычислений использовать очередь/фоновые задачи, а не держать webhook открытым.
- Хранение состояния и расписаний выносить в базу данных или managed KV/storage; файловая система serverless обычно не подходит для постоянных данных.

## Что нужно уточнить перед реализацией

Название serverless-платформы и её ограничения (runtime, регион, лимиты времени выполнения, cron/queues, переменные окружения). После этого можно добавить точные файлы конфигурации, endpoint webhook и API без предположений о хостинге.
