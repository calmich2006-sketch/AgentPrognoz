# Telegram Serverless для AgentPrognoz

Проект использует официальный Telegram Serverless (tgcloud). Отдельный VPS, собственный webhook endpoint и ручная проверка initData не нужны.

## Структура

- `public/` — статический Mini App frontend.
- `tgcloud/handlers/message.js` — обработчик команды /start.
- `tgcloud/endpoints/getProfile.js` — защищённый endpoint профиля.
- `tgcloud/schema.js` — таблицы SQLite.
- `tgcloud.jsonc` — конфигурация публикации frontend.

## Подключить проект к своему боту

В терминале, в корне клонированного репозитория (Node.js 18+):

```bash
npm create @tgcloud/bot .
```

Команда добавляет CLI и недостающие файлы, не перезаписывая существующие. Затем:

```bash
npx tgcloud login
npx tgcloud status
```

Вставьте CLI Access Token из @BotFather → ваш бот → Serverless → CLI Access → Access token. Это отдельный токен формата `app<id>:<secret>`, не Bot Token. Не присылайте его в чат и не коммитьте в Git.

## Проверка и публикация

```bash
npx tgcloud run handlers/message '{ chat: { id: 123 }, text: "/start", from: { first_name: "Test" } }'
npx tgcloud run endpoints/getProfile '{}' --ctx '{ initData: { user: { id: 123, first_name: "Test" } } }'
npx tgcloud push
```

После push CLI выведет URL Mini App вида `https://app<app_id>.tgcloud.ai/`. Скопируйте именно фактический URL из вывода CLI.

## Привязать Mini App в BotFather

1. Откройте @BotFather и выберите бота.
2. Используйте `/setmenubutton` (или настройки Main Mini App, если хотите отдельную кнопку запуска в профиле бота).
3. Укажите текст кнопки, например «Открыть приложение».
4. Вставьте фактический HTTPS URL, полученный после `npx tgcloud push`.
5. Откройте бота, отправьте `/start`, затем запустите приложение кнопкой меню.

## Что уже реализовано

- Telegram Serverless получает команду `/start` и отвечает приветствием.
- Mini App размещается на инфраструктуре Telegram Serverless.
- Mini App вызывает endpoint `getProfile`.
- Платформа сама проверяет initData и передаёт подтверждённого пользователя в `ctx.initData.user`.
- Профиль определяется только по ctx.initData.user.id. Тема, фильтры, избранное и результаты серий восстанавливаются при входе и возвращении в приложение.
- Поисковый запрос и открытая вкладка действуют в текущем сеансе. Старые общие списки и неподтверждённые балансы из браузера не импортируются. Для восстановления на другом устройстве дождитесь сохранения на сервере. Повторить неудачную отправку можно до закрытия приложения.
- Баланс складывается из результатов завершённых серий и ежедневных бонусов. При первом входе за день по Москве сервер начисляет 10 единиц валюты. Пропущенные дни не оплачиваются. Таблица rewards хранит постоянный уникальный HEX-цвет, последний день начисления и накопленные бонусы. Сервер проверяет порядок и окончание серии, но сами удары рассчитывает клиент. Валюта предназначена для личной статистики.
- Локальная проверка на Node 22.13+ выполняется командой `node --test tests/accounts.mjs`.

## Разработка

После изменения frontend снова выполните `npx tgcloud push`: здесь нет отдельной папки build, так как `static.source` указывает прямо на `public`.

После изменения модулей в `tgcloud/` используйте `npx tgcloud status`, затем `npx tgcloud push`.

После публикации нужна миграция `npx tgcloud migrate --safe`. Она создаёт новые таблицы и индексы. Проверьте успешное применение схемы в журнале публикации.

## Безопасность

- Никогда не помещайте Bot Token или CLI Access Token в frontend, репозиторий или сообщения.
- Не используйте `initDataUnsafe` как подтверждение личности.
- Для Mini App endpoint используйте `ctx.initData`: Telegram Serverless проверяет подпись до вызова endpoint.
- Не создавайте свой webhook через setWebhook: Serverless управляет webhook на основе активных handlers.
