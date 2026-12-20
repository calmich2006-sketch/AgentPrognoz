import {allowed} from './privacy.js';
import { packs, balanceSQL } from './wallet.js';

export async function newInvoice(db,id,amount){
  const pack=packs.find(p=>p.tickets===amount);
  if(!pack||!Number.isSafeInteger(id)||id<1)throw Error('Invalid order');
  const {key}=await db.get("SELECT 'ap1_' || lower(hex(randomblob(16))) AS key",{});
  await db.run('INSERT INTO invoices(key,owner,tickets,stars,created) VALUES(:key,:id,:n,:stars,:now)',
    {':key':key,':id':id,':n':amount,':stars':pack.stars,':now':Date.now()});
  const title=amount+' билетов';
  return {key,params:{title,description:'Билеты для открытия прогнозов в «Агент Прогноз». Без вывода и обмена на деньги. Помощь — /paysupport.',
    payload:key,provider_token:'',currency:'XTR',prices:[{label:title,amount:pack.stars}]}};
}

export async function checkInvoice(db,id,key){
  const row=await db.get(`SELECT tickets,paid,refunded,${balanceSQL} AS balance FROM invoices WHERE key=:key AND owner=:id`,
    {':key':key,':id':id});
  return row?{...row,status:row.refunded?'refunded':row.paid?'paid':'pending'}:{status:'unknown'};
}

function paymentInfo(id,p){
  if(!Number.isSafeInteger(id)||id<1||p?.currency!=='XTR'||!Number.isSafeInteger(p.total_amount)||
    !/^ap1_[a-f0-9]{32}$/.test(p.invoice_payload))return null;
  return {':id':id,':key':p.invoice_payload,':cost':p.total_amount};
}

export async function checkout(q,{api,db}){
  let ok=false;
  try{
    const args=paymentInfo(q.from?.id,q);
    if(args&&await allowed(db,q.from.id)){
      const lock=await db.run(`UPDATE invoices SET checkout=:query
        WHERE owner=:id AND key=:key AND stars=:cost AND created>=:min AND charge IS NULL
          AND (checkout IS NULL OR checkout=:query)`,
        {...args,':min':Date.now()-3600000,':query':q.id});
      ok=lock.rowsAffected===1;
    }
  }catch{console.warn('Invoice validation unavailable')}
  await api.answerPreCheckoutQuery({pre_checkout_query_id:q.id,ok,
    ...(ok?{}:{error_message:'Счёт устарел или уже использован. Открой новый счёт через /shop.'})});
}

// Only the Telegram message handler can call this path. One database change both
// stores the unique charge and credits the account, even across update retries.
export async function settle(db,id,p,refund=false){
  const args=paymentInfo(id,p);
  const charge=p?.telegram_payment_charge_id;
  if(!args||typeof charge!=='string'||!charge)return null;
  const set=refund?'refunded=:now, charge=:charge':'paid=:now, charge=:charge';
  const condition=refund?'(charge=:charge OR charge IS NULL)':'charge IS NULL';
  const result=await db.run(`UPDATE invoices SET ${set} WHERE owner=:id AND key=:key
    AND stars=:cost AND checkout IS NOT NULL AND refunded IS NULL AND ${condition}`,
    {...args,':now':Date.now(),':charge':charge});
  if(!result.rowsAffected)return null;
  return checkInvoice(db,id,p.invoice_payload);
}

