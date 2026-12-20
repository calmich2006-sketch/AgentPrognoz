import {khl,cyber,finals,sealed} from '../lib/snapshots.js';
import { api, cache, db, fetch, InputFile, kv } from 'sdk';
import { onCallback } from '../lib/bot.js';

export default async function (payload) {
  await onCallback(payload,{api,cache,db,fetch,InputFile,kv,snapshots:{khl,cyber,finals,sealed}});
}
