// App logic in demo mode: data, stamps, sign-in, friend tags, map and year recap.
const test = require('node:test');
const assert = require('node:assert/strict');
const {loadApp} = require('./helpers');

test('every park has an id, a stamp label, things to do and a map pin inside Queensland', () => {
  const {run} = loadApp();
  const bad = run(`PARKS.filter(p => !p.label || !p.acts.length || !COORDS[p.id] ||
    COORDS[p.id][0] > -10 || COORDS[p.id][0] < -29.2 || COORDS[p.id][1] < 137.9 || COORDS[p.id][1] > 153.6).map(p => p.id)`);
  assert.deepEqual(bad, []);
  assert.equal(run('PARKS.length'), 50);
  assert.equal(run('new Set(PARKS.map(p => p.id)).size'), 50);
});

test('sample passport has three stamps and earns the right secret stamps', () => {
  const {run} = loadApp();
  assert.deepEqual(run('visitedParks().map(p => p.id)').sort(), ['girraween', 'lamington', 'noosa']);
  // Girraween visited in September: wildflower season
  assert.deepEqual(run('earnedIds()').sort(), ['g-first', 's-girraween']);
});

test('booklet has a two-page spread for every park, after the front pages', () => {
  const {run} = loadApp();
  assert.equal(run("buildPages().filter(p => p.type === 'parkL').length"), 50);
  assert.equal(run("pageOfPark('lamington') % 2"), 0, 'a park always starts on a left page');
});

test('demo sign-up and sign-in check the email, username and password', async () => {
  const {run} = loadApp();
  await run("demoSignUp('ploy@x.com', 'secret123', 'ploy')");
  assert.equal(run('accounts.current'), 'ploy');
  assert.ok(!run('JSON.stringify(accounts)').includes('secret123'), 'the password itself is never stored');
  run('signOut()');
  await assert.rejects(run("demoSignUp('ploy@x.com', 'secret123', 'other')"), /already exists/);
  await assert.rejects(run("demoSignUp('new@x.com', 'secret123', 'mali')"), /taken/);
  await assert.rejects(run("demoSignIn('ploy@x.com', 'wrong')"), /wrong/);
  await assert.rejects(run("demoSignIn('nobody@x.com', 'secret123')"), /no account/);
  await run("demoSignIn('ploy@x.com', 'secret123')");
  assert.equal(run('accounts.current'), 'ploy');
});

test('a tagged friend only gets the stamp after accepting', async () => {
  const {run} = loadApp();
  run("accounts.users.ploy = {email:'p@x', visits}; signIn('ploy')");
  const sent = run("applyTags('eungella', 'Nan, @mali, @tomq, @nobody and @ploy', '2026-11-01', null)");
  assert.deepEqual([...sent], ['mali', 'tomq'], 'only real users, never yourself');
  assert.equal(run("!!accounts.users.mali.visits.eungella"), false);
  run("signIn('mali')");
  const req = run("myRequests().find(r => r.park === 'eungella').id");
  await run(`respondRequest('${req}', true)`);
  assert.equal(run('visits.eungella.taggedBy'), 'ploy');
  run("signIn('tomq')");
  await run(`respondRequest(myRequests().find(r => r.park === 'eungella').id, false)`);
  assert.equal(run('!!visits.eungella'), false, 'declining gives no stamp');
});

test('public feed shows only public visits', () => {
  const {run, els} = loadApp();
  run("tab = 'community'; render()");
  const before = (els['#view'].innerHTML.match(/<article/g) || []).length;
  run("accounts.users.mali.visits.noosa.public = false; render()");
  assert.equal((els['#view'].innerHTML.match(/<article/g) || []).length, before - 1);
});

test('map filters visited and not-yet parks', () => {
  const {run} = loadApp();
  assert.equal(run("mapFilter = 'visited'; mapParks().length"), 3);
  assert.equal(run("mapFilter = 'todo'; mapParks().length"), 47);
  assert.equal(run("mapFilter = 'all'; mapParks().length"), 50);
});

test('year recap counts parks, months, regions and secret stamps', () => {
  const {run} = loadApp();
  const r = run('yearRecap(2026)');
  assert.equal(r.list.length, 3);
  assert.deepEqual([...r.months], [0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
  assert.equal(r.regions, 2);
  assert.equal(r.top.region.id, 'seq');
  assert.deepEqual([...r.secrets], ['Wildflower Season']);
  assert.deepEqual([...run('visitYears()')], [2026]);
});
