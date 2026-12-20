import {khl,cyber,finals,sealed} from '../lib/snapshots.js';
import { api, cache, db, fetch, InputFile, kv } from 'sdk';
import { onMessage } from '../lib/bot.js';

export default async function (payload) {
  await onMessage(payload,{api,cache,db,fetch,InputFile,kv,snapshots:{khl,cyber,finals,sealed}});
}
