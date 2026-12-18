import { kv, fetch } from 'sdk';

const ADMIN_TELEGRAM_ID = 8547252242;

export default async function (_input, ctx) {
  const user = ctx.initData?.user;
  if (!user || Number(user.id) !== ADMIN_TELEGRAM_ID) {
    return { ok: false, error: 'FORBIDDEN' };
  }

  const apiKey = await kv.get('unabated:apiKey');
  if (typeof apiKey !== 'string' || !apiKey) {
    return { ok: false, error: 'KEY_NOT_CONFIGURED' };
  }

  const response = await fetch('https://data.unabated.com/league', {
    headers: { 'X-Api-Key': apiKey, Accept: 'application/json' }
  });
  if (!response.ok) {
    return { ok: false, error: 'UPSTREAM_HTTP_' + response.status };
  }

  const body = await response.json();
  if (body?.success !== true || !Array.isArray(body?.data)) {
    return { ok: false, error: 'UPSTREAM_RESPONSE_INVALID', messages: body?.messages ?? [] };
  }

  return {
    ok: true,
    leagues: body.data.map(item => ({
      id: item.id ?? null,
      name: item.name ?? null,
      fullName: item.fullName ?? null
    }))
  };
}
