import { api, db } from 'sdk';
import { checkout } from '../lib/payments.js';

export default async function (query) {
  await checkout(query,{api,db});
}
