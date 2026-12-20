import { api, cache, db } from 'sdk';
import { onMessage } from '../lib/bot.js';

export default async function (payload) {
  await onMessage(payload,{api,cache,db});
}
