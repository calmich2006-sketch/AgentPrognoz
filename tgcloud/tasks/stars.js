import {api,db,kv} from 'sdk';
import {reconcile} from '../lib/reconcile.js';

export default async function(){
  const repaired=await reconcile(db,api,kv);
  if(repaired)console.log('Stars receipts reconciled',repaired);
}
