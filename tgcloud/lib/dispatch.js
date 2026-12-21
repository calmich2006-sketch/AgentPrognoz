// Telegram Serverless permits ten enqueues per invocation. Leave the last
// slot for the rest of the batch and submit that continuation first.
export async function dispatch(tasks,jobs){
 if(jobs.length>10){
   await tasks.enqueue('capture',{kind:'dispatch',jobs:jobs.slice(9)});
   jobs=jobs.slice(0,9);
 }
 for(const job of jobs)await tasks.enqueue('capture',job);
}
