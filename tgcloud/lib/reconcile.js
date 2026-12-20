import {settle} from './payments.js';

// Only called by the bot's scheduled task. Never accept transaction data via
// a Mini App endpoint. Ignore gifts, ads, affiliate earnings and withdrawals.
export async function reconcilePayment(db,tx){
  if(typeof tx?.id!=='string'||!tx.id||!Number.isSafeInteger(tx.amount)||!tx.amount||tx.nanostar_amount)return false;
  const refund=!!tx.receiver&&!tx.source;
  if(!refund&&(!tx.source||tx.receiver||tx.amount<1))return false;
  const peer=refund?tx.receiver:tx.source;
  if(peer?.type!=='user'||peer.transaction_type!=='invoice_payment'||!Number.isSafeInteger(peer.user?.id))return false;
  const owner=peer.user.id,stars=Math.abs(tx.amount);
  const byCharge=refund&&!peer.invoice_payload;
  const order=await db.get('SELECT key,charge,refunded FROM invoices WHERE owner=:id AND stars=:stars AND checkout IS NOT NULL AND '+
    (byCharge?'charge=:value':'key=:value'),{':id':owner,':stars':stars,':value':byCharge?tx.id:peer.invoice_payload||''});
  if(!order||order.refunded||(!refund&&order.charge)||peer.invoice_payload&&order.key!==peer.invoice_payload)return false;
  const receipt=await settle(db,owner,{currency:'XTR',total_amount:stars,invoice_payload:order.key,
    telegram_payment_charge_id:tx.id},refund);
  return !!receipt;
}

// Fetch from the bot-scoped API only. Advance the checkpoint after a page is
// processed. Replaying a page is safe because each charge is unique in SQLite.
export async function reconcile(db,api,kv){
  const key='stars:audit:v2';
  // Always recheck the first page. Walk older pages with overlap across
  // ticks, so the task has a bounded cost even after a long interruption.
  const cursor=await kv.get(key);
  let changed=0,next=0;
  for(const offset of [0,Number.isSafeInteger(cursor)&&cursor>0?cursor:90]){
    const {transactions:rows}=await api.getStarTransactions({offset,limit:100});
    if(!Array.isArray(rows))throw Error('Missing Stars history');
    for(const row of rows.filter(r=>r.source))changed+=Number(await reconcilePayment(db,row));
    for(const row of rows.filter(r=>r.receiver))changed+=Number(await reconcilePayment(db,row));
    next=rows.length===100?offset+90:0;
    if(!next)break;
  }
  await kv.set(key,next);
  // Aggregate for the private Serverless console. This is the bot balance,
  // not the amount currently eligible for withdrawal.
  const balance=await api.getMyStarBalance();
  if(Number.isSafeInteger(balance?.amount))await kv.set('stars:balance',{
    amount:balance.amount,nanostar_amount:balance.nanostar_amount||0,checked:Date.now()
  });
  return changed;
}
