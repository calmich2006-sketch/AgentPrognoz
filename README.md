# Агент Прогноз

Стартовый проект Telegram Mini App на официальном Telegram Serverless (tgcloud). Сейчас это намеренно минимальная версия: оболочка приложения, команда `/start` и тестовый endpoint профиля. Прогнозы, платежи и пользовательская база ещё не добавлены.

## Состав проекта

- `public/` — frontend, который Telegram Serverless публикует как Mini App.
- `tgcloud/handlers/message.js` — отвечает на `/start`.
- `tgcloud/endpoints/getProfile.js` — возвращает подтверждённый Telegram-профиль.
- `tgcloud/schema.js` — схема будущей SQLite-базы.
- `tgcloud.jsonc` — указывает CLI, что frontend находится в `public/`.

## Запуск

Требуется Node.js 18+ и бот, для которого включён Serverless в @BotFather.

```bash
npm create @tgcloud/bot .
npx tgcloud login
npx tgcloud status
npx tgcloud push
```

Создатель проекта добавляет CLI и недостающие служебные файлы, не перезаписывая уже существующие. При входе используйте **CLI Access Token** из @BotFather → бот → Serverless → CLI Access. Это не Bot Token.

После `npx tgcloud push` скопируйте URL Mini App, который напечатает CLI. Затем в @BotFather выполните `/setmenubutton`, задайте текст кнопки «Открыть приложение» и вставьте этот URL.

## Проверка

```bash
npx tgcloud run handlers/message '{ chat: { id: 123 }, text: "/start", from: { first_name: "Test" } }'
npx tgcloud run endpoints/getProfile '{}' --ctx '{ initData: { user: { id: 123, first_name: "Test" } } }'
```

Подробности: [инструкция по Telegram Serverless](serverless/README.md).

## Безопасность

Не создавайте отдельный webhook и не реализуйте самостоятельную проверку `initData`: Telegram Serverless маршрутизирует handlers и проверяет Mini App initData до вызова endpoint. Не публикуйте секретные токены.
