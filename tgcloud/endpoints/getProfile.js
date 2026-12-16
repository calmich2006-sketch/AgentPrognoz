// The platform verifies Mini App initData before invoking this endpoint.
// ctx.initData.user is therefore the authenticated Telegram user.
export default async function (_input, ctx) {
  const user = ctx.initData?.user;
  if (!user) {
    return { authenticated: false };
  }

  return {
    authenticated: true,
    id: user.id,
    firstName: user.first_name ?? null,
    username: user.username ?? null,
    languageCode: user.language_code ?? null,
  };
}
