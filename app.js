(() => {
  const tg = window.Telegram?.WebApp;

  if (tg) {
    tg.ready();
    tg.expand();

    // Keep the shell visually aligned with Telegram's theme when available.
    if (tg.themeParams?.bg_color) {
      document.documentElement.style.setProperty("--telegram-bg", tg.themeParams.bg_color);
    }
  }

  // The app intentionally has no product functionality yet.
  // Never send initData to a server without validating it there first.
  window.AgentPrognoz = {
    version: "0.1.0",
    telegramAvailable: Boolean(tg)
  };
})();
