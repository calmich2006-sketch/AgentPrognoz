import { kv } from 'sdk';

const ADMIN_TELEGRAM_ID = 8547252242;

export default async function (input, ctx) {
  const user = ctx.initData?.user;
  if (!user || Number(user.id) !== ADMIN_TELEGRAM_ID) {
    return { ok: false, error: 'FORBIDDEN' };
  }

  const apiKey = typeof input?.apiKey === 'string' ? input.apiKey.trim() : '';
  if (apiKey.length < 20 || apiKey.length > 300) {
    return { ok: false, error: 'INVALID_KEY' };
  }

  // The key is stored server-side only. Never return it or log it.
  await kv.set('unabated:apiKey', apiKey);
  return { ok: true };
}
