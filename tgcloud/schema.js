import { table, integer, text, index } from 'sdk/db';

export const accounts = table('accounts', {
  owner: integer('owner').primaryKey(),
  identity: text('identity').notNull(),
  theme: text('theme').notNull(),
  preferences: text('preferences').notNull()
});

export const favorites = table('favorites', {
  key: text('key').primaryKey(),
  owner: integer('owner').notNull(),
  category: text('category').notNull(),
  payload: text('payload').notNull(),
  added: integer('added').notNull()
}, t => ({ byOwner: index('favorites_owner').on(t.owner, t.added) }));

export const games = table('games', {
  key: text('key').primaryKey(),
  owner: integer('owner').notNull(),
  team: integer('team').notNull(),
  rival: integer('rival').notNull(),
  started: integer('started').notNull(),
  finished: integer('finished'),
  scored: integer('scored'),
  conceded: integer('conceded'),
  delta: integer('delta')
}, t => ({ byPlayer: index('games_owner').on(t.owner, t.finished) }));

// One permanent color and one monotonically advancing reward day per account.
export const rewards = table('rewards', {
  owner: integer('owner').primaryKey(),
  color: text('color').notNull().unique(),
  day: integer('day').notNull(),
  points: integer('points').notNull()
});

// One purchase is both the debit and the permanent right to read this match.
export const unlocks = table('unlocks', {
  key: text('key').primaryKey(),
  owner: integer('owner').notNull(),
  cost: integer('cost').notNull(),
  purchased: integer('purchased').notNull(),
  updated: integer('updated').notNull(),
  payload: text('payload').notNull()
}, t => ({ byOwner: index('unlocks_owner').on(t.owner) }));

// Both purchases and demo credits are immutable, idempotent wallet entries.
export const operations = table('operations', {
  key: text('key').primaryKey(),
  owner: integer('owner').notNull(),
  delta: integer('delta').notNull(),
  begins: integer('begins').notNull(),
  ends: integer('ends').notNull(),
  added: integer('added').notNull()
}, t => ({ byOwner: index('operations_owner').on(t.owner,t.begins) }));

// Prior versions are retained for audit only, outside the daily tally.
export const forecastHistory = table('forecastHistory', {
  key: text('key').primaryKey(),
  event: text('event').notNull(),
  kick: integer('kick').notNull(),
  made: integer('made').notNull(),
  report: text('report').notNull()
});

export const archive = table('archive', {
  key: text('key').primaryKey(),
  kick: integer('kick').notNull(),
  made: integer('made').notNull(),
  report: text('report').notNull(),
  verdict: integer('verdict')
}, t => ({ byDate: index('archive_date').on(t.kick) }));

// Two immutable pre-match selections, graded separately from match cards.
export const slips = table('slips', {
  key: text('key').primaryKey(),
  day: text('day').notNull(),
  made: integer('made').notNull(),
  firstKey: text('firstKey').notNull(),
  secondKey: text('secondKey').notNull(),
  firstKick: integer('firstKick').notNull(),
  secondKick: integer('secondKick').notNull(),
  legA: text('legA').notNull(),
  legB: text('legB').notNull(),
  a: integer('a'),
  b: integer('b')
}, t => ({ byDay: index('slips_day').on(t.day) }));

// A paid invoice is itself the wallet entry. No second balance write is needed.
export const invoices = table('invoices', {
  key: text('key').primaryKey(),
  owner: integer('owner').notNull(),
  tickets: integer('tickets').notNull(),
  stars: integer('stars').notNull(),
  created: integer('created').notNull(),
  checkout: text('checkout'),
  charge: text('charge').unique(),
  paid: integer('paid'),
  refunded: integer('refunded'),
  support: integer('support')
}, t => ({ byOwner: index('invoice_owner').on(t.owner,t.created) }));

export const consents = table('consents', {
  owner: integer('owner').primaryKey(),
  version: text('version').notNull(),
  accepted: integer('accepted').notNull(),
  source: text('source').notNull(),
  revoked: integer('revoked')
});

export const privacyRequests = table('privacyRequests', {
  key: text('key').primaryKey(),
  owner: integer('owner').notNull(),
  topic: text('topic').notNull(),
  created: integer('created').notNull()
});
