import { api } from 'sdk';

export default async function (message) {
  const text = message.text ?? '';
  if (!text.startsWith('/start')) return;

  const firstName = message.from?.first_name;
  const greeting = firstName ? `, ${firstName}` : '';

  await api.sendMessage({
    chat_id: message.chat.id,
    text: `Добро пожаловать в «Агент Прогноз»${greeting}!\n\nОткройте приложение через кнопку меню бота. Сейчас это стартовая версия: интерфейс и серверное подключение готовы к дальнейшей разработке.`,
  });
}
