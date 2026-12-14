// Cloud mode (cloud.js) against a fake Supabase client: sign-in, loading, saving, tags, offline queue and the feed.
const test = require('node:test');
const assert = require('node:assert/strict');
const {loadApp, wait} = require('./helpers');
const {createSupabaseMock} = require('./supabase-mock');
const plain = v => JSON.parse(JSON.stringify(v));   // objects made inside the app sandbox, copied for comparison

async function signedIn(){
  const mock = createSupabaseMock();
  const app = loadApp({supabase:mock.supabase});
  mock.emitAuth('INITIAL_SESSION', {user:{id:'u1', email:'p@x.com', user_metadata:{}}});
  await wait(30);
  return {mock, ...app};
}

test('cloud mode switches on only with a URL and key', () => {
  assert.equal(loadApp().run('CLOUD'), false);
  assert.equal(loadApp({supabase:createSupabaseMock().supabase}).run('CLOUD'), true);
});

test('signing in loads your visits, photos and tag requests', async () => {
  const {run} = await signedIn();
  assert.equal(run('accounts.current'), 'ploy');
  assert.deepEqual(run('Object.keys(visits)'), ['lamington']);
  assert.equal(run('visits.lamington.photo'), 'https://signed.test/u1/lamington-1.jpg');
  assert.deepEqual(run("Cloud.requests.map(r => r.from + ':' + r.park)"), ['mali:noosa']);
});

test('accepting a tag copies the stamp and marks who shared it', async () => {
  const {run, mock} = await signedIn();
  await run("respondRequest('t1', true)");
  assert.equal(run('visits.noosa.taggedBy'), 'mali');
  const insert = mock.log.find(q => q.table === 'visits' && q.op === 'insert');
  assert.equal(insert.payload.tagged_by, 'u2');
  assert.equal(insert.payload.user_id, 'u1');
  const update = mock.log.find(q => q.table === 'tags' && q.op === 'update');
  assert.deepEqual(plain(update.payload), {status:'accepted'});
});

test('saving a visit uploads the photo, upserts the visit and sends tag requests', async () => {
  const {run, mock} = await signedIn();
  const sent = await run(`(async () => {
    const v = {date:'2026-12-01', acts:[0], photo:'data:image/jpeg;base64,/9j/4AAQ', with:'Nan @mali @ploy', note:'', public:true};
    return Cloud.saveVisit('eungella', v, v.photo);
  })()`);
  assert.deepEqual([...sent], ['mali']);
  assert.ok(mock.log.find(q => q.upload && q.upload.startsWith('u1/eungella-')), 'photo goes into your own folder');
  const upsert = mock.log.find(q => q.table === 'visits' && q.op === 'upsert');
  assert.equal(upsert.opts.onConflict, 'user_id,park_id');
  const tags = mock.log.find(q => q.table === 'tags' && q.op === 'upsert');
  assert.deepEqual(plain(tags.payload), [{visit_id:'v2', from_user:'u1', to_user:'u2'}]);
});

test('a check-in without signal is queued, then synced when back online', async () => {
  const {run, mock, ctx} = await signedIn();
  ctx.navigator.onLine = false;
  await run(`(async () => {
    const v = {date:'2026-12-01', acts:[], photo:'data:image/jpeg;base64,/9j/4AAQ', with:'', note:'', public:false};
    await Cloud.saveVisit('eungella', v, v.photo); visits.eungella = v;
  })()`);
  assert.equal(run('visits.eungella.pending'), true);
  assert.equal(mock.log.filter(q => q.op === 'upsert').length, 0, 'nothing is sent while offline');
  ctx.navigator.onLine = true;
  assert.equal(await run('Cloud.flushQueue()'), 1);
  assert.equal(run('visits.eungella.pending'), false);
  assert.equal(run('visits.eungella.id'), 'v2');
});

test('sign-up and sign-in give clear errors', async () => {
  const {run} = await signedIn();
  await assert.rejects(run("Cloud.signInPassword('p@x.com', 'bad')"), /email or password is wrong/);
  await assert.rejects(run("Cloud.signUp('z@x.com', 'abcdefgh', 'ploy')"), /taken/);
  await assert.rejects(run("Cloud.signUp('taken@x.com', 'abcdefgh', 'newbie')"), /already exists/);
  assert.equal(await run("Cloud.signUp('new@x.com', 'abcdefgh', 'newbie')"), 'confirm');
});

test('the public feed can be filtered to one person', async () => {
  const {run, mock} = await signedIn();
  await run("Cloud.loadFeed('mali')");
  assert.deepEqual(run('Cloud.posts.map(p => p.u + ":" + p.p.id)'), ['mali:daintree']);
  const q = mock.log.filter(x => x.eqs && x.eqs.is_public).pop();
  assert.equal(q.eqs['author.username'], 'mali');
});
