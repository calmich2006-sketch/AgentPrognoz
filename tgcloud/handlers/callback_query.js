import { api, cache, db } from 'sdk';
import { onCallback } from '../lib/bot.js';

export default async function (payload) {
  await onCallback(payload,{api,cache,db});
}
