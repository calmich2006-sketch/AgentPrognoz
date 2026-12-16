(() => {
  const tg = window.Telegram?.WebApp;
  const greeting = document.getElementById('greeting');
  const description = document.getElementById('description');
  const state = document.getElementById('connection-state');

  if (!tg) {
    state.textContent = 'ПРЕДПРОСМОТР ВНЕ TELEGRAM';
    return;
  }

  tg.ready();
  tg.expand();

  if (tg.themeParams?.bg_color) {
    document.documentElement.style.setProperty('--telegram-bg', tg.themeParams.bg_color);
  }

  // Serverless.call sends initData to Telegram's backend, which verifies it
  // before the endpoint receives ctx.initData.user.
  if (tg.Serverless?.call) {
    tg.Serverless.call('getProfile', {}, (error, profile) => {
      if (error) {
        state.textContent = 'ПРИЛОЖЕНИЕ ЗАПУЩЕНО · ПРОФИЛЬ НЕ ЗАГРУЖЕН';
        console.error('getProfile failed:', error);
        return;
      }

      if (profile?.authenticated) {
        greeting.textContent = profile.firstName
          ? `Добро пожаловать, ${profile.firstName}.`
          : 'Добро пожаловать.';
        description.textContent = 'Telegram-профиль успешно получен через Serverless. Основные функции приложения появятся здесь.';
        state.textContent = 'TELEGRAM SERVERLESS ПОДКЛЮЧЁН';
      }
    });
  } else {
    state.textContent = 'ОТКРОЙТЕ ПРИЛОЖЕНИЕ ЧЕРЕЗ TELEGRAM';
  }
})();
