import { db } from 'sdk';

// First writer wins. Never replace a prediction after seeing the result.
export async function publish(key,report){
  const now=Date.now();
  if(!report||report.live||report.kick<=now)return null;
  await db.run(`INSERT INTO archive(key,kick,made,report) VALUES(:key,:kick,:now,:report)
    ON CONFLICT(key) DO UPDATE SET kick=excluded.kick,made=excluded.made,report=excluded.report,verdict=NULL
    WHERE archive.kick<>excluded.kick AND archive.kick>:now AND archive.verdict IS NULL`,
    {':key':key,':kick':report.kick,':now':now,':report':JSON.stringify(report)});
  const row=await db.get('SELECT report FROM archive WHERE key=:key',{':key':key});
  const stored=row?JSON.parse(row.report):null;
  return stored?.kick===report.kick&&stored.kick>Date.now()?stored:null;
}
