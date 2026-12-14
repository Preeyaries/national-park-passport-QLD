// Database access rules (supabase/schema.sql) run inside PGlite, an in-memory Postgres.
// Supabase's auth and storage schemas are replaced by small stand-ins.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', X = '33333333-3333-3333-3333-333333333333';
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create schema auth; create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema public, auth, storage to anon, authenticated;`);
await db.exec(fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
await db.exec(`grant all on all tables in schema public, storage to anon, authenticated;
  grant execute on all functions in schema auth, storage to anon, authenticated;
  insert into auth.users values ('${A}', 'a@x'), ('${B}', 'b@x'), ('${X}', 'x@x');`);

// Runs SQL as a signed-in user (uid) or as a visitor who is not signed in (null)
async function as(uid, sql){
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}; select set_config('request.jwt.sub', '${uid || ''}', false);`);
  try { return (await db.query(sql)).rows; } finally { await db.exec('reset role'); }
}
const denied = /row-level security|violates/;

let visitId;
test('profiles: you can only create your own, with a valid username', async () => {
  await as(A, `insert into profiles (id, username) values ('${A}', 'ploy')`);
  await as(B, `insert into profiles (id, username) values ('${B}', 'mali')`);
  await as(X, `insert into profiles (id, username) values ('${X}', 'tomq')`);
  await assert.rejects(as(A, `insert into profiles (id, username) values ('${X}', 'fake')`), denied);
  await assert.rejects(as(A, `update profiles set username = 'bad name' where id = '${A}'`), /check constraint/);
});

test('visits: only your own, never in the future, private by default', async () => {
  visitId = (await as(A, `insert into visits (user_id, park_id, visited_on, photo_path, went_with)
    values ('${A}', 'noosa', '2026-10-10', '${A}/noosa-1.jpg', '@mali') returning id`))[0].id;
  await assert.rejects(as(A, `insert into visits (user_id, park_id, visited_on) values ('${B}', 'noosa', '2026-10-10')`), denied);
  await assert.rejects(as(A, `insert into visits (user_id, park_id, visited_on) values ('${A}', 'eungella', current_date + 3)`), /check constraint/);
  assert.equal((await as(B, `select id from visits where id = '${visitId}'`)).length, 0);
  assert.equal((await as(null, `select id from visits where id = '${visitId}'`)).length, 0);
  assert.equal((await as(B, `delete from visits where id = '${visitId}' returning id`)).length, 0);
});

test('verified only takes the two allowed values', async () => {
  await as(A, `update visits set verified = 'photo' where id = '${visitId}'`);
  await assert.rejects(as(A, `update visits set verified = 'trust me' where id = '${visitId}'`), /check constraint/);
});

test('tags: only from your own visit, pending, and only the friend can answer', async () => {
  await assert.rejects(as(B, `insert into tags (visit_id, from_user, to_user) values ('${visitId}', '${B}', '${X}')`), denied);
  await assert.rejects(as(A, `insert into tags (visit_id, from_user, to_user, status) values ('${visitId}', '${A}', '${X}', 'accepted')`), denied);
  const tag = (await as(A, `insert into tags (visit_id, from_user, to_user) values ('${visitId}', '${A}', '${B}') returning id`))[0].id;
  assert.equal((await as(B, `select id from visits where id = '${visitId}'`)).length, 1, 'the tagged friend can see the visit');
  assert.equal((await as(X, `select id from visits where id = '${visitId}'`)).length, 0, 'nobody else can');
  assert.equal((await as(A, `update tags set status = 'accepted' where id = '${tag}' returning id`)).length, 0, 'you cannot accept for your friend');
  assert.equal((await as(B, `update tags set status = 'accepted' where id = '${tag}' returning status`))[0].status, 'accepted');
});

test('photos: upload only into your folder, read only through a visit you can see', async () => {
  await db.exec(`insert into storage.objects (bucket_id, name) values ('photos', '${A}/noosa-1.jpg')`);
  await assert.rejects(as(B, `insert into storage.objects (bucket_id, name) values ('photos', '${A}/hack.jpg')`), denied);
  assert.equal((await as(B, `insert into storage.objects (bucket_id, name) values ('photos', '${B}/own.jpg') returning name`)).length, 1);
  assert.equal((await as(B, `select name from storage.objects where name = '${A}/noosa-1.jpg'`)).length, 1);
  assert.equal((await as(X, `select name from storage.objects where name = '${A}/noosa-1.jpg'`)).length, 0);
});

test('public visits and their photos are open to everyone', async () => {
  await as(A, `update visits set is_public = true where id = '${visitId}'`);
  assert.equal((await as(null, `select v.id from visits v join profiles p on p.id = v.user_id where v.id = '${visitId}'`)).length, 1);
  assert.equal((await as(null, `select name from storage.objects where name = '${A}/noosa-1.jpg'`)).length, 1);
});
