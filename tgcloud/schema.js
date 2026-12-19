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
