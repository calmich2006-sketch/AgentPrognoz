// One fixed opening credit per account, including pre-existing accounts.
// All entries in this expression are server-owned. Never increment on login.
const openingCredit=100;
export const packs=[{tickets:100,stars:50},{tickets:200,stars:100},{tickets:500,stars:150},{tickets:1000,stars:200}];
export const balanceSQL=`(${openingCredit}
  + COALESCE((SELECT sum(tickets) FROM invoices WHERE owner=:id AND charge IS NOT NULL AND refunded IS NULL),0)
  + COALESCE((SELECT points FROM rewards WHERE owner=:id),0)
  + COALESCE((SELECT sum(delta) FROM games WHERE owner=:id AND finished IS NOT NULL),0)
  + COALESCE((SELECT sum(delta) FROM operations WHERE owner=:id),0)
  - COALESCE((SELECT sum(cost) FROM unlocks WHERE owner=:id),0))`;

// The Mini App and the chat share one idempotent wallet ledger.
export async function postOperation(db,id,key,delta,now,begins=0,ends=0){
  if(delta!==-400)throw Error('Invalid day price');
  const owner={':id':id};
  const args={...owner,':key':key,':delta':delta,':start':begins,':end':ends,':now':now};
  const changed=await db.run(`INSERT INTO operations(key,owner,delta,begins,ends,added)
    SELECT :key,:id,:delta,:start,:end,:now WHERE EXISTS(SELECT 1 FROM accounts WHERE owner=:id)
    AND (:delta>0 OR ${balanceSQL}>=-:delta) ON CONFLICT(key) DO NOTHING`,args);
  const exists=await db.get('SELECT delta FROM operations WHERE owner=:id AND key=:key',{...owner,':key':key});
  const wallet=await db.get('SELECT '+balanceSQL+' AS balance',owner);
  return {status:exists?'ok':'insufficient',balance:wallet.balance,change:changed.rowsAffected===1?delta:0};
}
