// App logic: state, booklet pages, check-in and stamps. Depends on data.js.
const KEY = 'qld-parks-passport-v1';
const SAMPLES = {
  lamington:{date:'2026-03-14', acts:[0,1], photo:null, with:'Two classmates', note:'Mist on the Border Track all morning. We heard whipbirds the whole way.', sample:true},
  noosa:{date:'2026-05-02', acts:[0], photo:null, sample:true},
  girraween:{date:'2026-09-06', acts:[0], photo:null, sample:true}
};
let visits = load();
// ---- Accounts in demo mode: stored in this browser, no password, no server ----
// With Supabase configured (config.js), cloud.js handles accounts instead and CLOUD is true.
const ACC_KEY = KEY + '-accounts-v1';
const DEMO_USERS = {
  mali:{email:'mali@example.com', demo:true, visits:{
    daintree:{date:'2026-07-18', acts:[0,1], photo:null, with:'@tomq', note:'Mossman Gorge water was freezing. Worth it.', public:true},
    noosa:{date:'2026-08-30', acts:[0,1], photo:null, with:'', note:'Counted four koalas near Tea Tree Bay.', public:true}}},
  tomq:{email:'tomq@example.com', demo:true, visits:{
    kgari:{date:'2026-08-09', acts:[0,2], photo:null, with:'', note:'Lake McKenzie before the tour buses arrived.', public:true},
    daintree:{date:'2026-07-18', acts:[], photo:null, with:'@mali', note:'', public:false, taggedBy:'mali'}}}
};
let accounts = {users:{}, current:null};
try { const raw = localStorage.getItem(ACC_KEY); if (raw) accounts = JSON.parse(raw); } catch(e){}
for (const u in DEMO_USERS) if (!accounts.users[u]) accounts.users[u] = JSON.parse(JSON.stringify(DEMO_USERS[u]));
accounts.requests = accounts.requests || [];
if (!accounts.seeded){   // one example tag request so the accept flow can be tried as @mali
  accounts.requests.push({id:'seed-tomq-magnetic', from:'tomq', to:'mali', park:'magnetic', date:'2026-09-20', photo:null, status:'pending'});
  accounts.seeded = true;
}
if (!CLOUD && accounts.current && accounts.users[accounts.current]) visits = accounts.users[accounts.current].visits; else accounts.current = null;
let feedUser = null;
const TAG_RE = /@([a-z0-9_]{3,20})/gi;
function saveAccounts(){ try { localStorage.setItem(ACC_KEY, JSON.stringify(accounts)); } catch(e){} }
function signIn(u){ accounts.current = u; visits = accounts.users[u].visits; saveAccounts(); render(); if ($('#dlg').open) $('#dlg').close(); toast('Signed in as @' + u); }
function signOut(){ if (CLOUD) return Cloud.signOut(); accounts.current = null; saveAccounts(); visits = load(); render(); toast('Signed out'); }
// Demo mode: send a tag request to every tagged friend. They get the stamp only after accepting.
// Returns the usernames a request was sent to.
function applyTags(id, withStr, date, photo){
  const sent = [], me = accounts.current;
  if (!me) return sent;
  for (const m of withStr.matchAll(TAG_RE)){
    const u = m[1].toLowerCase(), usr = accounts.users[u];
    if (!usr || u === me || sent.includes(u) || usr.visits[id]) continue;
    if (accounts.requests.some(r => r.to === u && r.park === id && r.status === 'pending')) continue;
    accounts.requests.push({id:'r' + Date.now().toString(36) + sent.length, from:me, to:u, park:id, date, photo, status:'pending'});
    sent.push(u);
  }
  return sent;
}
function myRequests(){
  if (!accounts.current) return [];
  return CLOUD ? Cloud.requests : accounts.requests.filter(r => r.to === accounts.current && r.status === 'pending');
}
async function respondRequest(rid, accept){
  if (CLOUD) return Cloud.respond(rid, accept);
  const r = accounts.requests.find(x => x.id === rid);
  if (!r) return;
  r.status = accept ? 'accepted' : 'declined';
  if (accept && !visits[r.park]) visits[r.park] = {date:r.date, acts:[], photo:r.photo, with:'@' + r.from, note:'', public:false, taggedBy:r.from};
  saveAccounts();
}
function knownUsers(){ return CLOUD ? [...Cloud.known] : Object.keys(accounts.users).filter(u => u !== accounts.current); }
function openRequests(){
  const list = myRequests();
  $('#dlgBody').innerHTML = '<div class="dlg-head"><div><span class="eyebrow">Friends</span><h2 id="dlgTitle">Tag requests</h2></div><button class="x" id="dlgClose" aria-label="Close">✕</button></div>' +
    (list.length ? '<ul class="reqs">' + list.map(r => {
      const p = parkById[r.park];
      return '<li class="req">' + (r.photo ? '<img src="' + esc(r.photo) + '" alt="Photo from @' + esc(r.from) + '">' : '') +
        '<div><p><b>@' + esc(r.from) + '</b> says you were with them at <b>' + esc(p ? p.name : r.park) + '</b> on ' + niceDate(r.date) + '.</p>' +
        '<div class="actions"><button class="btn small" data-req="' + esc(r.id) + '" data-accept="1">Accept and add the stamp</button>' +
        '<button class="btn ghost small" data-req="' + esc(r.id) + '">Decline</button></div></div></li>';
    }).join('') + '</ul>' : '<p class="muted">No tag requests right now.</p>');
  const dlg = $('#dlg'); if (!dlg.open) dlg.showModal();
  $('#dlgClose').onclick = () => dlg.close();
}
function tagHTML(str){ return esc(str).replace(TAG_RE, (m, u) => (CLOUD || accounts.users[u.toLowerCase()]) ? '<button type="button" class="ulink" data-user="' + u.toLowerCase() + '">@' + u.toLowerCase() + '</button>' : m); }
function renderAcct(){
  const n = myRequests().length;
  const extra = (navigator.onLine === false ? '<span class="pill">Offline</span>' : '') +
    (installPrompt ? '<button class="btn ghost small" id="installBtn">Install app</button>' : '');
  $('#acct').innerHTML = extra + (accounts.current
    ? '<span>Signed in as <b>@' + esc(accounts.current) + '</b></span>' +
      (n ? '<button class="btn small" id="reqBtn">Tag requests (' + n + ')</button>' : '') +
      '<button class="btn ghost small" id="signOut">Sign out</button>'
    : '<button class="btn ghost small" id="signIn">Sign in or create account</button><span class="muted">Sign in to tag friends and post publicly.</span>');
}
// ---- Sign in and sign up with email and password ----
// Demo mode keeps only a hash of the password in this browser. Cloud mode uses Supabase Auth.
async function hashPw(email, pw){
  const text = email + ':' + pw;
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return 'sha256:' + [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch(e){   // crypto.subtle needs https or localhost, so a page opened as a file falls back to a simple hash
    let h = 0x811c9dc5;
    for (const c of text){ h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return 'fnv:' + h.toString(16);
  }
}
async function demoSignIn(email, pw){
  const u = Object.keys(accounts.users).find(k => accounts.users[k].email === email);
  if (!u) throw new Error('There is no account with this email. Create one instead.');
  const usr = accounts.users[u], h = await hashPw(email, pw);
  if (usr.pw && usr.pw !== h) throw new Error('The email or password is wrong.');
  if (!usr.pw) usr.pw = h;   // demo accounts made before passwords existed keep the first password used
  signIn(u);
}
async function demoSignUp(email, pw, name){
  if (Object.keys(accounts.users).some(k => accounts.users[k].email === email)) throw new Error('An account with this email already exists. Sign in instead.');
  if (accounts.users[name]) throw new Error('@' + name + ' is taken. Try another username.');
  accounts.users[name] = {email, pw: await hashPw(email, pw), visits};
  signIn(name);
}
function openAuth(mode, email){
  const up = mode === 'up';
  $('#dlgBody').innerHTML = '<div class="dlg-head"><div><span class="eyebrow">Account</span><h2 id="dlgTitle">' + (up ? 'Create an account' : 'Sign in') + '</h2></div><button class="x" id="dlgClose" aria-label="Close">✕</button></div>' +
    '<div class="authtabs"><button type="button" class="tab" aria-pressed="' + !up + '" data-authmode="in">Sign in</button>' +
    '<button type="button" class="tab" aria-pressed="' + up + '" data-authmode="up">Create account</button></div>' +
    '<form id="auth" class="sec" novalidate><div class="form">' +
    '<label class="field" style="grid-column:1/-1"><span>Email</span><input type="email" id="authEmail" autocomplete="email" placeholder="you@example.com" value="' + esc(email || '') + '"></label>' +
    (up ? '<label class="field" style="grid-column:1/-1"><span>Username</span><input type="text" id="authUser" maxlength="20" autocomplete="username" placeholder="for example ploy_hikes"></label>' : '') +
    '<label class="field" style="grid-column:1/-1"><span>Password' + (up ? ' (at least 8 characters)' : '') + '</span><input type="password" id="authPw" autocomplete="' + (up ? 'new-password' : 'current-password') + '"></label>' +
    '<label class="check"><input type="checkbox" id="authShow"><span>Show password</span></label>' +
    '</div><p class="err" role="alert" id="authErr" hidden></p><p class="ok" id="authOk" hidden></p>' +
    '<div class="actions" style="margin-top:12px"><button class="btn" type="submit" id="authGo">' + (up ? 'Create account' : 'Sign in') + '</button>' +
    (up ? '' : '<button type="button" class="btn ghost" id="forgotPw">Forgot password?</button>') + '</div></form>' +
    (CLOUD
      ? '<div class="sec"><h3>Or</h3><button type="button" class="btn ghost" id="googleIn">Continue with Google</button></div>'
      : '<div class="sec"><h3>Demo accounts to try</h3><div class="actions">' + Object.keys(accounts.users).filter(u => accounts.users[u].demo).map(u => '<button type="button" class="btn ghost small" data-demo="' + u + '">@' + u + '</button>').join('') + '</div></div>' +
        '<p class="muted">Demo mode: accounts stay in this browser only, with the password stored as a hash. Connect Supabase to sign in from any device.</p>');
  const dlg = $('#dlg'); if (!dlg.open) dlg.showModal();
  $('#dlgClose').onclick = () => dlg.close();
  const err = $('#authErr'), ok = $('#authOk');
  const fail = m => { ok.hidden = true; err.textContent = m; err.hidden = false; };
  const note = m => { err.hidden = true; ok.textContent = m; ok.hidden = false; };
  document.querySelectorAll('[data-authmode]').forEach(b => { b.onclick = () => openAuth(b.dataset.authmode, $('#authEmail').value.trim()); });
  $('#authShow').onchange = e => { $('#authPw').type = e.target.checked ? 'text' : 'password'; };
  if ($('#googleIn')) $('#googleIn').onclick = () => Cloud.signInGoogle().catch(e => fail(e.message));
  if ($('#forgotPw')) $('#forgotPw').onclick = async () => {
    const em = $('#authEmail').value.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) return fail('Type your email above first, then press Forgot password.');
    if (!CLOUD) return fail('Demo mode cannot reset passwords. Create a new demo account instead.');
    try { await Cloud.resetPassword(em); note('If ' + em + ' has an account, a reset link is on its way. Open it on this device.'); }
    catch(e){ fail(e.message); }
  };
  $('#auth').onsubmit = async ev => {
    ev.preventDefault();
    const em = $('#authEmail').value.trim().toLowerCase(), pw = $('#authPw').value;
    const name = up ? $('#authUser').value.trim().toLowerCase() : '';
    if (!/^\S+@\S+\.\S+$/.test(em)) return fail('Enter a valid email address, like you@example.com.');
    if (up && !/^[a-z0-9_]{3,20}$/.test(name)) return fail('Choose a username of 3 to 20 characters. Use lowercase letters, numbers or underscores.');
    if (up && pw.length < 8) return fail('Use a password of at least 8 characters.');
    if (!up && !pw) return fail('Enter your password.');
    const go = $('#authGo'); go.disabled = true;
    try {
      if (!CLOUD){ await (up ? demoSignUp(em, pw, name) : demoSignIn(em, pw)); return; }
      if (!up){ await Cloud.signInPassword(em, pw); dlg.close(); return; }
      if (await Cloud.signUp(em, pw, name) === 'signed-in'){ dlg.close(); return; }
      $('#auth').outerHTML = '<p class="ok">Almost there. We sent a confirmation link to <b>' + esc(em) + '</b>. Open it on this device to finish creating your account.</p>';
    } catch(e){ fail(e.message); }
    finally { go.disabled = false; }
  };
}
// Public posts: from Supabase in cloud mode (null while loading), from the demo accounts otherwise.
function feedPosts(){
  if (CLOUD){
    if (Cloud.feedFor !== (feedUser || '*')){ Cloud.loadFeed(feedUser); return null; }
    return Cloud.posts;
  }
  const posts = [];
  for (const u in accounts.users) for (const id in accounts.users[u].visits){
    const v = accounts.users[u].visits[id];
    if (v.public && parkById[id] && (!feedUser || feedUser === u)) posts.push({u, p:parkById[id], v, demo:accounts.users[u].demo});
  }
  return posts.sort((a, b) => a.v.date < b.v.date ? 1 : -1);
}
function renderFeed(){
  const posts = feedPosts();
  const status = posts === null ? '<div class="none">Loading posts…</div>'
    : CLOUD && Cloud.feedError ? '<div class="none">' + esc(Cloud.feedError) + '</div>'
    : posts.length ? '' : '<div class="none">No public posts yet. Tick "Share this visit on the public feed" when you check in.</div>';
  return '<div class="pages"><div class="feed-head"><div><h2 class="feed-title">' + (feedUser ? 'Posts by @' + esc(feedUser) : 'Community posts') + '</h2>' +
    '<span class="muted">Visits that travellers chose to share. Private visits never appear here.</span></div>' +
    (feedUser ? '<button class="btn ghost small" id="feedAll">Show everyone</button>' : '') + '</div>' +
    status +
    '<div class="feed">' + (posts || []).map(({u, p, v, demo}) =>
      '<article class="post"><header class="post-head"><span class="avatar" style="background:var(--ink-' + regionById[p.region].ink + ')">' + esc(u[0]) + '</span>' +
      '<div><button type="button" class="ulink" data-user="' + u + '">@' + esc(u) + '</button><br><span class="muted">' + niceDate(v.date) + ' at <button type="button" class="ulink" data-park="' + p.id + '">' + esc(p.name) + '</button></span></div>' +
      '<div class="post-stamp">' + stampSVG(p, v) + '</div></header>' +
      (v.photo ? '<img class="snap" src="' + v.photo + '" alt="Photo by @' + esc(u) + ' at ' + esc(p.name) + '">' : parkArt(p)) +
      (v.note ? '<p class="post-note">' + esc(v.note) + '</p>' : '') +
      (v.with ? '<p class="muted">With ' + tagHTML(v.with) + '</p>' : '') +
      (demo ? '<div><span class="pill">Demo post</span></div>' : '') + '</article>').join('') +
    '</div></div>';
}

// ---- Install as an app and work offline (service worker in sw.js) ----
let installPrompt = null;
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost'))
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; renderAcct(); });
window.addEventListener('appinstalled', () => { installPrompt = null; renderAcct(); toast('Installed. Open QLD Parks Passport from your home screen.'); });
window.addEventListener('online', () => { renderAcct(); toast('Back online'); if (CLOUD) Cloud.flushQueue(); });
window.addEventListener('offline', () => { renderAcct(); toast('You are offline. New check-ins are saved on this device.'); });

let tab = 'passport', regionFilter = 'all', query = '', justStamped = null;
let bookPos = 1;
let holder = '';
try { holder = localStorage.getItem(KEY + '-name') || ''; } catch(e){}
const twoUp = window.matchMedia('(min-width: 760px)');
const MILESTONES = ['g-ten','g-25','g-all'];

function load(){
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch(e){}
  return JSON.parse(JSON.stringify(SAMPLES));
}
function save(){ if (CLOUD && accounts.current) return; if (accounts.current) return saveAccounts(); try { localStorage.setItem(KEY, JSON.stringify(visits)); } catch(e){} }

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const MON = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function parts(iso){ const [y,m,d] = iso.split('-').map(Number); return {y,m,d}; }
function niceDate(iso){ const {y,m,d} = parts(iso); return d + ' ' + MON[m-1][0] + MON[m-1].slice(1).toLowerCase() + ' ' + y; }
function todayISO(){ const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth()+1).padStart(2,'0') + '-' + String(t.getDate()).padStart(2,'0'); }
function hash(s){ let h = 0; for (const c of s) h = (h*31 + c.charCodeAt(0)) | 0; return h; }

function visitedParks(){ return PARKS.filter(p => visits[p.id]); }
function parkSecretEarned(p){
  const v = visits[p.id]; if (!v || !p.secret) return false;
  if (p.secret.m) return p.secret.m.includes(parts(v.date).m);
  return (v.acts || []).includes(p.secret.a);
}
function allSecrets(){
  const vp = visitedParks();
  const park = PARKS.filter(p => p.secret).map(p => ({id:'s-'+p.id, n:p.secret.n, h:p.secret.h, where:p.name, got:parkSecretEarned(p)}));
  const glob = GLOBAL_SECRETS.map(s => ({id:s.id, n:s.n, h:s.h, where:'Any park', got:s.test(vp)}));
  return glob.concat(park);
}
function earnedIds(){ return allSecrets().filter(s => s.got).map(s => s.id); }

function stampSVG(p, v, cls){
  const ink = 'var(--ink-' + regionById[p.region].ink + ')';
  const rot = (Math.abs(hash(p.id)) % 17) - 8;
  const d = parts(v.date);
  return '<svg viewBox="0 0 100 100" role="img" aria-label="Stamp for ' + esc(p.name) + ', ' + niceDate(v.date) + '">' +
    '<g class="stamp ' + (cls||'') + '"><g transform="rotate(' + rot + ' 50 50)" fill="none" stroke="' + ink + '">' +
    '<circle cx="50" cy="50" r="47.5" stroke-width="2.2"/><circle cx="50" cy="50" r="30" stroke-width="1"/>' +
    '<circle cx="9.5" cy="52" r="1.4" fill="' + ink + '" stroke="none"/><circle cx="90.5" cy="52" r="1.4" fill="' + ink + '" stroke="none"/>' +
    '<text fill="' + ink + '" stroke="none" font-size="' + (p.label.length > 17 ? 7 : 8.4) + '" text-anchor="middle"><textPath href="#arcT" startOffset="50%">' + esc(p.label) + '</textPath></text>' +
    '<text fill="' + ink + '" stroke="none" font-size="6.2" text-anchor="middle"><textPath href="#arcB" startOffset="50%">QUEENSLAND NATIONAL PARK</textPath></text>' +
    '<text class="date" x="50" y="48" fill="' + ink + '" stroke="none" font-size="11" text-anchor="middle">' + String(d.d).padStart(2,'0') + ' ' + MON[d.m-1] + '</text>' +
    '<text class="date" x="50" y="60" fill="' + ink + '" stroke="none" font-size="9" text-anchor="middle">' + d.y + '</text>' +
    '</g></g></svg>';
}
function emptySVG(){
  return '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="empty-ring" cx="50" cy="50" r="46"/></svg>';
}
function secretSVG(s){
  if (!s.got) return '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="empty-ring" cx="50" cy="50" r="46"/><text class="empty-q" x="50" y="59" text-anchor="middle">?</text></svg>';
  const ink = 'var(--secret)';
  const rot = (Math.abs(hash(s.id)) % 15) - 7;
  let star = '';
  for (let i = 0; i < 10; i++){ const r = i % 2 ? 6 : 14, a = Math.PI * i / 5 - Math.PI / 2; star += (50 + r*Math.cos(a)).toFixed(1) + ',' + (50 + r*Math.sin(a)).toFixed(1) + ' '; }
  return '<svg viewBox="0 0 100 100" role="img" aria-label="Secret stamp: ' + esc(s.n) + '"><g class="stamp"><g transform="rotate(' + rot + ' 50 50)" fill="none" stroke="' + ink + '">' +
    '<circle cx="50" cy="50" r="47.5" stroke-width="2.2" stroke-dasharray="5 2.5"/><circle cx="50" cy="50" r="30" stroke-width="1"/>' +
    '<text fill="' + ink + '" stroke="none" font-size="' + (s.n.length > 15 ? 7.4 : 8.4) + '" text-anchor="middle"><textPath href="#arcT" startOffset="50%">' + esc(s.n.toUpperCase()) + '</textPath></text>' +
    '<text fill="' + ink + '" stroke="none" font-size="6.2" text-anchor="middle"><textPath href="#arcB" startOffset="50%">SECRET STAMP</textPath></text>' +
    '<polygon points="' + star + '" fill="' + ink + '" stroke="none"/></g></g></svg>';
}

function renderStats(){
  const vp = visitedParks(), sec = allSecrets();
  $('#stats').innerHTML =
    '<div class="stat"><b>' + vp.length + ' / ' + PARKS.length + '</b><span>Park stamps</span></div>' +
    '<div class="stat"><b>' + sec.filter(s => s.got).length + ' / ' + sec.length + '</b><span>Secret stamps</span></div>' +
    '<div class="stat"><b>' + new Set(vp.map(p => p.region)).size + ' / ' + REGIONS.length + '</b><span>Regions</span></div>';
  $('#sampleNotice').hidden = !Object.values(visits).some(v => v.sample);
}

// ---- Park photos from Wikipedia (lead image of each park article) ----
const WIKI_API = 'https://en.wikipedia.org/w/api.php?format=json&origin=*&action=query&redirects=1';
const PHOTO_KEY = KEY + '-photos-v2';
let wikiPhotos = {};
try { wikiPhotos = JSON.parse(localStorage.getItem(PHOTO_KEY) || '{}'); } catch(e){}
function wikiTitle(p){ return WIKI[p.id] || p.name.replace(/ \(.*\)$/, '') + ' National Park'; }
async function wikiQuery(params){ const r = await fetch(WIKI_API + '&' + params); if (!r.ok) throw new Error('Wikipedia ' + r.status); return r.json(); }
const chunk = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
const isPhoto = name => name && !/\.svg$|map|locator|logo|icon/i.test(name);
const plain = html => String(html || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
  .replace(/^No machine-readable author provided\.\s*/i, '').replace(/\s+assumed\b.*$/i, '');
const IMG = 'prop=pageimages&piprop=thumbnail%7Cname&pithumbsize=800&pilimit=50';
function takeImage(p, page){
  if (!page || !page.thumbnail || !isPhoto(page.pageimage)) return false;
  wikiPhotos[p.id] = {src:page.thumbnail.source, file:page.pageimage, credit:'', link:'https://en.wikipedia.org/wiki/' + encodeURIComponent(page.title.replace(/ /g, '_'))};
  return true;
}
async function loadWikiPhotos(){
  if (!USE_WIKIPEDIA_PHOTOS) return;
  let need = PARKS.filter(p => !PHOTOS[p.id] && !wikiPhotos[p.id]), gotFixed = 0;
  if (!need.length) return;
  const fixed = need.filter(p => WIKI_FILE[p.id]);
  if (fixed.length){   // parks with a chosen Commons file: one query gives the picture and its credit
    try {
      const data = await wikiQuery('prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=800&titles=' + encodeURIComponent(fixed.map(p => 'File:' + WIKI_FILE[p.id]).join('|')));
      const pages = Object.values((data.query || {}).pages || {});
      for (const p of fixed){
        const pg = pages.find(x => x.title === ('File:' + WIKI_FILE[p.id]).replace(/_/g, ' ')), ii = pg && pg.imageinfo && pg.imageinfo[0];
        if (!ii) continue;
        const m = ii.extmetadata || {};
        wikiPhotos[p.id] = {src:ii.thumburl || ii.url, file:WIKI_FILE[p.id], link:ii.descriptionurl,
          credit:[plain(m.Artist && m.Artist.value).slice(0, 60), plain(m.LicenseShortName && m.LicenseShortName.value)].filter(Boolean).join(', ')};
        gotFixed++;
      }
    } catch(e){}
    need = need.filter(p => !WIKI_FILE[p.id]);
  }
  const missed = [];
  for (const group of chunk(need, 20)){
    const data = await wikiQuery(IMG + '&titles=' + encodeURIComponent(group.map(wikiTitle).join('|')));
    const q = data.query || {}, pages = Object.values(q.pages || {});
    for (const p of group){
      let t = wikiTitle(p);
      const n = (q.normalized || []).find(x => x.from === t); if (n) t = n.to;
      const rd = (q.redirects || []).find(x => x.from === t); if (rd) t = rd.to;
      if (!takeImage(p, pages.find(pg => pg.title === t))) missed.push(p);
    }
  }
  for (const p of missed){   // fall back to a search for the park name
    try {
      const data = await wikiQuery(IMG + '&generator=search&gsrlimit=3&gsrsearch=' + encodeURIComponent(wikiTitle(p) + ' Queensland'));
      const pages = Object.values((data.query || {}).pages || {}).sort((a, b) => a.index - b.index);
      pages.some(pg => takeImage(p, pg));
    } catch(e){}
  }
  const got = need.filter(p => wikiPhotos[p.id]);
  for (const group of chunk(got, 20)){   // author and licence for the credit line
    try {
      const data = await wikiQuery('prop=imageinfo&iiprop=extmetadata%7Curl&titles=' + encodeURIComponent(group.map(p => 'File:' + wikiPhotos[p.id].file).join('|')));
      const pages = Object.values((data.query || {}).pages || {});
      for (const p of group){
        const want = ('File:' + wikiPhotos[p.id].file).replace(/_/g, ' ');
        const pg = pages.find(x => x.title === want), ii = pg && pg.imageinfo && pg.imageinfo[0];
        if (!ii) continue;
        const m = ii.extmetadata || {};
        const artist = plain(m.Artist && m.Artist.value).slice(0, 60), lic = plain(m.LicenseShortName && m.LicenseShortName.value);
        wikiPhotos[p.id].credit = [artist, lic].filter(Boolean).join(', ');
        if (ii.descriptionurl) wikiPhotos[p.id].link = ii.descriptionurl;
      }
    } catch(e){}
  }
  try { localStorage.setItem(PHOTO_KEY, JSON.stringify(wikiPhotos)); } catch(e){}
  if ((got.length || gotFixed) && document.activeElement && document.activeElement.id !== 'holderName') render();
}

function buildPages(){
  const pages = [{type:'holder', key:'holder'}];
  REGIONS.forEach(r => {
    const ps = PARKS.filter(p => p.region === r.id);
    for (let i = 0; i < ps.length; i += 6) pages.push({type:'parks', region:r, all:ps, parks:ps.slice(i, i+6), key:i === 0 ? r.id : null});
  });
  pages.push({type:'rewards', key:'rewards'});
  const sec = allSecrets().filter(x => !MILESTONES.includes(x.id));
  for (let i = 0; i < sec.length; i += 6) pages.push({type:'secrets', items:sec.slice(i, i+6), key:i === 0 ? 'secrets' : null});
  if (pages.length % 2) pages.push({type:'blank'});
  PARKS.forEach((p, i) => pages.push({type:'parkL', park:p, key:i === 0 ? 'parkpages' : null}, {type:'parkR', park:p}));
  return pages;
}
function pageOfPark(id){ return buildPages().findIndex(pg => pg.type === 'parkL' && pg.park.id === id); }
function goPark(id){ tab = 'passport'; bookPos = pageOfPark(id); render(); $('#view').scrollIntoView({block:'start'}); }

function parkArt(p){
  if (PHOTOS[p.id]) return '<img class="art" src="' + esc(PHOTOS[p.id]) + '" alt="' + esc(p.name) + '">';
  const w = wikiPhotos[p.id];
  if (w) return '<figure class="artfig"><img class="art" src="' + esc(w.src) + '" alt="' + esc(p.name) + '" loading="lazy">' +
    '<figcaption class="credit">Photo: <a href="' + esc(w.link) + '" target="_blank" rel="noopener">' + esc(w.credit || 'see source') + '</a>, via Wikimedia Commons</figcaption></figure>';
  const h = Math.abs(hash(p.id)), ink = 'var(--ink-' + regionById[p.region].ink + ')';
  const ridge = (base, amp, seed) => { let d = 'M0 90 L0 ' + base; for (let k = 0; k <= 8; k++) d += ' L' + (k*15) + ' ' + (base - ((seed >> k) & 7) / 7 * amp).toFixed(1); return d + ' L120 90 Z'; };
  return '<svg class="art" viewBox="0 0 120 90" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Placeholder illustration for ' + esc(p.name) + '">' +
    '<rect width="120" height="90" fill="' + ink + '" opacity=".12"/><circle cx="' + (25 + h % 70) + '" cy="' + (16 + h % 12) + '" r="8" fill="' + ink + '" opacity=".35"/>' +
    '<path d="' + ridge(52, 22, h) + '" fill="' + ink + '" opacity=".25"/><path d="' + ridge(66, 18, h >> 3) + '" fill="' + ink + '" opacity=".45"/><path d="' + ridge(80, 12, h >> 6) + '" fill="' + ink + '" opacity=".75"/></svg>';
}
function parkLeftHTML(p){
  const r = regionById[p.region], v = visits[p.id], no = String(PARKS.indexOf(p) + 1).padStart(2, '0');
  return parkArt(p) +
    '<div><span class="no">No. ' + no + ' · ' + esc(r.name) + '</span><h2 class="pname" style="color:var(--ink-' + r.ink + ')">' + esc(p.name) + '</h2><span class="muted">National Park, near ' + esc(p.town) + '</span></div>' +
    '<div class="sec"><h3>Things to do</h3><ul class="steps plain">' + p.acts.map((a, i) => '<li>' + (v && (v.acts || []).includes(i) ? '✓ ' : '○ ') + esc(a) + '</li>').join('') + '</ul></div>' +
    '<div class="actions"><button class="btn ghost small" data-details="' + p.id + '">Road map and events</button><button class="btn ghost small" data-jump="' + p.region + '">Stamp index</button></div>';
}
function parkRightHTML(p){
  const r = regionById[p.region], v = visits[p.id];
  return '<div class="leaf-head"><h2>Visit record</h2><span class="count">' + esc(p.label) + '</span></div>' +
    '<div class="rec"><div>' + (v ? stampSVG(p, v, justStamped === p.id ? 'thump' : '') : emptySVG()) + '</div><div class="rec-meta">' +
    '<span class="lab">Date visited</span><span class="hand">' + (v ? niceDate(v.date) : '') + '</span>' +
    '<span class="lab">Went with</span><span class="hand">' + (v && v.with ? tagHTML(v.with) : '') + '</span></div></div>' +
    (v && v.photo ? '<img class="snap" src="' + v.photo + '" alt="Your photo from ' + esc(p.name) + '">' : '<div class="snap none">' + (v ? (v.sample ? 'Sample visit, no photo' : 'No photo') : 'Your photo goes here') + '</div>') +
    '<div class="sec"><h3>Memories of this place</h3><div class="lines">' + (v && v.note ? esc(v.note) : '') + '</div></div>' +
    (v && parkSecretEarned(p) ? '<span class="hint"><b>Secret stamp found:</b> ' + esc(p.secret.n) + '</span>' : '') +
    '<div class="actions"><button class="btn small" data-checkin="' + p.id + '">' + (v ? 'Edit this visit' : 'Check in to collect the stamp') + '</button>' +
    (v ? '<span class="pill' + (v.public ? ' on' : '') + '">' + (v.public ? 'Public post' : 'Private') + '</span>' : '') +
    (v && v.verified ? '<span class="pill on" title="' + (v.verified === 'gps' ? 'Checked with the phone location' : 'Checked with the photo location') + '">✓ Verified</span>' : '') +
    (v ? '<button class="btn ghost small" data-share="' + p.id + '">Share image</button>' : '') +
    (v && v.pending ? '<span class="pill">Waiting to sync</span>' : '') +
    (v && v.taggedBy ? '<span class="muted">Stamp shared by @' + esc(v.taggedBy) + '</span>' : '') + '</div>';
}

function slotHTML(p){
  const v = visits[p.id], no = String(PARKS.indexOf(p) + 1).padStart(2, '0');
  return '<button class="slot' + (v ? ' got' : '') + '" data-park="' + p.id + '"><span class="no">No. ' + no + '</span>' +
    (v ? stampSVG(p, v, justStamped === p.id ? 'thump' : '') : emptySVG()) +
    '<span class="name">' + esc(p.name) + '</span>' + (v ? '<span class="when">' + niceDate(v.date) + '</span>' : '') + '</button>';
}
function secretHTML(x){
  return '<div class="secret">' + secretSVG(x) + '<span class="t">' + (x.got ? esc(x.n) : 'Locked') + '</span><span class="h">' + esc(x.got ? x.where : x.h) + '</span></div>';
}
function leafHTML(pg, n){
  if (!pg || pg.type === 'blank') return '<div class="leaf"></div>';
  let h = '';
  if (pg.type === 'parkL') h = parkLeftHTML(pg.park);
  else if (pg.type === 'parkR') h = parkRightHTML(pg.park);
  else if (pg.type === 'holder'){
    h = '<div class="leaf-head"><h2>This passport</h2></div>' +
      '<label class="field"><span>Belongs to</span><input type="text" id="holderName" maxlength="40" placeholder="Your name" value="' + esc(holder) + '"></label>' +
      '<div class="sec"><h3>How it works</h3><ol class="steps"><li>Visit a national park.</li><li>Tap a park in the stamp index to open its own two pages.</li><li>Check in with the date, a photo, who you went with and your memories.</li><li>The stamp is inked on the park page and in the index. Some visits also unlock a secret stamp.</li></ol></div>' +
      '<div class="sec"><h3>Care for the parks</h3><ul class="steps"><li>Stay on marked tracks.</li><li>Take all rubbish home.</li><li>Never feed wildlife.</li><li>Camp only in designated areas.</li></ul></div>';
  } else if (pg.type === 'parks'){
    h = '<div class="leaf-head"><h2 style="color:var(--ink-' + pg.region.ink + ')">' + esc(pg.region.name) + '</h2><span class="count">' + pg.all.filter(p => visits[p.id]).length + ' of ' + pg.all.length + ' stamped</span></div>' +
      '<div class="slots six">' + pg.parks.map(slotHTML).join('') + '</div>';
  } else if (pg.type === 'rewards'){
    const all = allSecrets();
    h = '<div class="leaf-head"><h2>Milestones</h2><span class="count">' + visitedParks().length + ' of ' + PARKS.length + ' parks</span></div>' +
      '<div class="slots six">' + MILESTONES.map(id => secretHTML(all.find(x => x.id === id))).join('') + '</div>' +
      '<p class="idea">Reward idea: a finished passport could earn a real perk, such as free camping nights. That would need an agreement with Queensland Parks.</p>';
  } else {
    h = '<div class="leaf-head"><h2>Secret stamps</h2><span class="count">' + earnedIds().filter(id => !MILESTONES.includes(id)).length + ' found</span></div>' +
      '<div class="slots six">' + pg.items.map(secretHTML).join('') + '</div>';
  }
  return '<div class="leaf">' + h + '<span class="folio">' + n + '</span></div>';
}
function coverHTML(){
  const star = (cx, cy, R) => { let p = ''; for (let i = 0; i < 10; i++){ const r = i % 2 ? R * .42 : R, a = Math.PI * i / 5 - Math.PI / 2; p += (cx + r*Math.cos(a)).toFixed(1) + ',' + (cy + r*Math.sin(a)).toFixed(1) + ' '; } return '<polygon points="' + p + '"/>'; };
  return '<div class="spread"><div class="leaf cover"><span class="sub">Queensland<br>Australia</span>' +
    '<svg viewBox="0 0 100 100" aria-hidden="true" fill="var(--foil)"><circle cx="50" cy="50" r="46" fill="none" stroke="var(--foil)" stroke-width="2"/>' +
    star(50,22,7) + star(28,46,7) + star(72,42,7) + star(50,78,8) + star(62,58,4) + '</svg>' +
    '<span class="big">PASSPORT</span><span class="sub">National Parks</span>' +
    '<button class="btn" id="openBook">Open passport</button></div></div>';
}
function renderPassport(){
  const pages = buildPages(), per = twoUp.matches ? 2 : 1;
  let inner, label, last = false;
  if (bookPos < 0){ inner = coverHTML(); label = 'Cover'; }
  else {
    bookPos = Math.min(bookPos, pages.length - 1);
    const start = Math.floor(bookPos / per) * per;
    last = start + per >= pages.length;
    inner = '<div class="spread' + (per === 2 ? ' two' : '') + '">' + leafHTML(pages[start], start + 1) + (per === 2 ? leafHTML(pages[start + 1], start + 2) : '') + '</div>';
    label = per === 2 && pages[start + 1] ? 'Pages ' + (start + 1) + ' and ' + (start + 2) + ' of ' + pages.length : 'Page ' + (start + 1) + ' of ' + pages.length;
  }
  const opts = [['cover','Cover'],['holder','About this passport']].concat(REGIONS.map(r => [r.id, r.name]), [['rewards','Milestones'],['secrets','Secret stamps'],['parkpages','Park pages']]);
  return '<div class="book"><div class="booknav">' +
    '<button class="btn ghost small" id="prevPg"' + (bookPos < 0 ? ' disabled' : '') + '>Previous</button>' +
    '<span class="pageno">' + label + '</span>' +
    '<button class="btn ghost small" id="nextPg"' + (last ? ' disabled' : '') + '>Next</button>' +
    '<select id="jump" aria-label="Jump to a section"><option value="">Jump to a section</option>' + opts.map(o => '<option value="' + o[0] + '">' + esc(o[1]) + '</option>').join('') + '</select>' +
    '</div>' + inner + '</div>';
}
function turn(dir){
  const pages = buildPages(), per = twoUp.matches ? 2 : 1;
  if (bookPos < 0){ if (dir > 0) bookPos = 0; }
  else {
    const start = Math.floor(bookPos / per) * per + dir * per;
    if (start < 0) bookPos = -1; else if (start < pages.length) bookPos = start;
  }
  render();
}

function renderParks(){
  const q = query.trim().toLowerCase();
  const rows = PARKS.filter(p => (regionFilter === 'all' || p.region === regionFilter) && (!q || (p.name + ' ' + p.town).toLowerCase().includes(q)));
  return '<div class="pages"><div class="filters">' +
    '<input class="search" id="search" type="search" placeholder="Search parks or towns" aria-label="Search parks or towns" value="' + esc(query) + '">' +
    '<div class="chips"><button class="chip" data-region="all" aria-pressed="' + (regionFilter === 'all') + '">All regions</button>' +
    REGIONS.map(r => '<button class="chip" data-region="' + r.id + '" aria-pressed="' + (regionFilter === r.id) + '">' + esc(r.name) + '</button>').join('') +
    '</div></div><div class="list" id="list">' + rowsHTML(rows) + '</div></div>';
}
function rowsHTML(rows){
  if (!rows.length) return '<div class="none">No parks match that search. Try a shorter name or another region.</div>';
  return rows.map(p => {
    const v = visits[p.id], r = regionById[p.region];
    return '<button class="row" data-park="' + p.id + '"><span class="dot" style="background:var(--ink-' + r.ink + ')"></span>' +
      '<span><span class="t">' + esc(p.name) + '</span><br><span class="s">' + esc(r.name) + ' · near ' + esc(p.town) + '</span></span>' +
      '<span class="pill' + (v ? ' on' : '') + '">' + (v ? 'Stamped ' + niceDate(v.date) : 'Not visited') + '</span></button>';
  }).join('');
}

// ---- My year: a recap of the stamps collected in one calendar year ----
let recapYear = null;
function visitYears(){ return [...new Set(Object.values(visits).map(v => parts(v.date).y))].sort((a, b) => b - a); }
function yearRecap(year){
  const list = PARKS.filter(p => visits[p.id] && parts(visits[p.id].date).y === year)
    .sort((a, b) => visits[a.id].date < visits[b.id].date ? -1 : 1);
  const months = Array(12).fill(0), byRegion = {};
  list.forEach(p => { months[parts(visits[p.id].date).m - 1]++; byRegion[p.region] = (byRegion[p.region] || 0) + 1; });
  const top = Object.entries(byRegion).sort((a, b) => b[1] - a[1])[0];
  return {year, list, months, regions:Object.keys(byRegion).length, top:top ? {region:regionById[top[0]], n:top[1]} : null,
    secrets:list.filter(parkSecretEarned).map(p => p.secret.n)};
}
function monthBars(months){
  const max = Math.max(1, ...months);
  return '<svg class="bars" viewBox="0 0 360 150" role="img" aria-label="Stamps per month: ' + months.map((n, m) => MON[m] + ' ' + n).join(', ') + '">' +
    months.map((n, m) => {
      const h = n ? Math.max(6, n / max * 96) : 2, x = m * 30 + 4;
      return '<rect x="' + x + '" y="' + (120 - h) + '" width="22" height="' + h + '" rx="2" class="' + (n ? 'bar' : 'bar0') + '"/>' +
        (n ? '<text x="' + (x + 11) + '" y="' + (114 - h) + '" class="bn">' + n + '</text>' : '') +
        '<text x="' + (x + 11) + '" y="140" class="bm">' + MON[m][0] + '</text>';
    }).join('') + '</svg>';
}
function renderYear(){
  const years = visitYears();
  if (!years.length) return '<div class="pages"><div class="none">No stamps yet. Your year in parks fills in as you check in.</div></div>';
  if (!years.includes(recapYear)) recapYear = years[0];
  const r = yearRecap(recapYear), first = r.list[0], last = r.list[r.list.length - 1];
  const tile = (n, label) => '<div class="tile"><b>' + n + '</b><span>' + label + '</span></div>';
  return '<div class="pages"><div class="feed-head"><div><h2 class="feed-title">My ' + recapYear + ' in parks</h2>' +
    '<span class="muted">Every stamp you collected this year, at a glance.</span></div>' +
    '<div class="chips">' + years.map(y => '<button class="chip" data-year="' + y + '" aria-pressed="' + (y === recapYear) + '">' + y + '</button>').join('') + '</div></div>' +
    '<div class="tiles">' + tile(r.list.length, r.list.length === 1 ? 'park stamped' : 'parks stamped') + tile(r.regions + ' / ' + REGIONS.length, 'regions visited') +
      tile(r.secrets.length, r.secrets.length === 1 ? 'secret stamp' : 'secret stamps') + '</div>' +
    '<section class="page"><div class="page-head"><h2>Stamps by month</h2></div>' + monthBars(r.months) + '</section>' +
    '<section class="page"><div class="page-head"><h2>Highlights</h2></div><ul class="facts">' +
      '<li><span class="lab">First stamp</span><span><button type="button" class="ulink" data-park="' + first.id + '">' + esc(first.name) + '</button> on ' + niceDate(visits[first.id].date) + '</span></li>' +
      (last !== first ? '<li><span class="lab">Latest stamp</span><span><button type="button" class="ulink" data-park="' + last.id + '">' + esc(last.name) + '</button> on ' + niceDate(visits[last.id].date) + '</span></li>' : '') +
      '<li><span class="lab">Most stamps in</span>' + esc(r.top.region.name) + ' (' + r.top.n + ')</li>' +
      (r.secrets.length ? '<li><span class="lab">Secret stamps</span>' + r.secrets.map(esc).join(', ') + '</li>' : '') +
    '</ul></section>' +
    '<section class="page"><div class="page-head"><h2>Parks stamped</h2><span class="count">' + r.list.length + '</span></div><div class="slots">' + r.list.map(slotHTML).join('') + '</div></section>' +
    '<div class="actions"><button class="btn" data-shareyear="' + recapYear + '">Share my year</button></div></div>';
}

// ---- Map tab: every park as a pin, filled when stamped ----
// Uses Leaflet with OpenStreetMap tiles, so it needs an internet connection.
let mapFilter = 'all', leafMap = null;
function inkColor(p){
  try { return getComputedStyle(document.documentElement).getPropertyValue('--ink-' + regionById[p.region].ink).trim() || '#0f5c4a'; }
  catch(e){ return '#0f5c4a'; }
}
function mapParks(){
  return PARKS.filter(p => COORDS[p.id] && (mapFilter === 'all' || (mapFilter === 'visited') === !!visits[p.id]));
}
function renderMap(){
  const got = PARKS.filter(p => visits[p.id]).length;
  const f = (k, label) => '<button class="chip" data-mapf="' + k + '" aria-pressed="' + (mapFilter === k) + '">' + label + '</button>';
  return '<div class="pages"><div class="feed-head"><div><h2 class="feed-title">Park map</h2>' +
    '<span class="muted">' + got + ' of ' + PARKS.length + ' parks stamped. Filled pins are parks you have visited. Tap a pin to open its pages.</span></div>' +
    '<div class="chips">' + f('all', 'All parks') + f('visited', 'Visited') + f('todo', 'Not yet') + '</div></div>' +
    '<div id="map" class="map" role="region" aria-label="Map of Queensland national parks"></div>' +
    '<p class="muted">Pins mark approximate park locations. Map data © OpenStreetMap contributors.</p>' +
    '<ul class="maplist">' + mapParks().map(p => '<li><button type="button" class="ulink" data-park="' + p.id + '">' + esc(p.name) + '</button>' +
      (visits[p.id] ? ' <span class="muted">stamped ' + niceDate(visits[p.id].date) + '</span>' : '') + '</li>').join('') + '</ul></div>';
}
function drawMap(){
  if (leafMap){ leafMap.remove(); leafMap = null; }
  const el = $('#map');
  if (typeof L === 'undefined'){ el.innerHTML = '<div class="none">The map needs an internet connection. The list below still works.</div>'; return; }
  leafMap = L.map(el, {scrollWheelZoom:false});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:12, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(leafMap);
  const pins = mapParks().map(p => {
    const v = visits[p.id], ink = inkColor(p);
    return L.circleMarker(COORDS[p.id], {radius:v ? 9 : 7, color:ink, weight:2, fillColor:v ? ink : '#ffffff', fillOpacity:v ? .9 : .85})
      .bindPopup('<b>' + esc(p.name) + '</b><br>' + esc(regionById[p.region].name) + '<br>' +
        (v ? 'Stamped ' + niceDate(v.date) : 'Not visited yet') +
        '<br><button type="button" class="ulink" data-park="' + p.id + '">Open park pages</button>');
  });
  // Pins that sit close together merge into a numbered circle until you zoom in
  const layer = L.markerClusterGroup
    ? L.markerClusterGroup({showCoverageOnHover:false, maxClusterRadius:36, spiderfyOnMaxZoom:true,
        iconCreateFunction: c => L.divIcon({html:'<span>' + c.getChildCount() + '</span>', className:'pin-cluster', iconSize:[34, 34]})})
    : L.featureGroup();
  pins.forEach(m => layer.addLayer(m));
  layer.addTo(leafMap);
  // Leaflet stops clicks inside a popup from bubbling, so the popup button gets its own handler
  leafMap.on('popupopen', e => {
    const b = e.popup.getElement().querySelector('[data-park]');
    if (b) b.onclick = () => goPark(b.dataset.park);
  });
  if (pins.length) leafMap.fitBounds(L.featureGroup(pins).getBounds(), {padding:[24, 24], maxZoom:9});
  else leafMap.setView([-22.5, 145], 5);
}

function render(){
  renderStats();
  document.querySelectorAll('.tabs .tab').forEach(t => { if (t.dataset.tab === tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
  $('#view').innerHTML = tab === 'passport' ? renderPassport() : tab === 'community' ? renderFeed() : tab === 'map' ? renderMap() : tab === 'year' ? renderYear() : renderParks();
  if (tab === 'map') drawMap();
  renderAcct();
  $('#foot').textContent = 'Inspired by the stamp booklet idea of the Thai national park passport. Starter set of ' + PARKS.length + ' parks. Queensland has more than 300 national parks, so this list will grow. Park photos load from Wikipedia when the app runs on your own computer with internet. Otherwise a drawn placeholder is shown. Nearby events are sample listings, not real bookings. ' + (CLOUD ? 'Signed-in stamps, photos and posts are saved to the cloud.' : 'Demo mode: accounts, stamps, photos and posts are saved in this browser only. Connect Supabase in js/config.js to turn on real accounts.') + ' A later version will also confirm the visit with GPS.';
  justStamped = null;
}

function openPark(id, editing){
  const p = parkById[id], r = regionById[p.region], v = visits[id];
  const showForm = !v || editing;
  let h = '<div class="dlg-head"><div><span class="eyebrow">' + esc(r.name) + ' · near ' + esc(p.town) + '</span><h2 id="dlgTitle">' + esc(p.name) + '</h2></div>' +
    '<button class="x" id="dlgClose" aria-label="Close">✕</button></div>';

  if (v && !editing){
    h += '<div class="visit">' + stampSVG(p, v, justStamped === id ? 'thump' : '') + '<div class="meta">' +
      (v.photo ? '<img src="' + v.photo + '" alt="Your photo from ' + esc(p.name) + '">' : '<span class="s">' + (v.sample ? 'Sample visit. No photo attached.' : 'No photo attached.') + '</span>') +
      '<span>Visited <b>' + niceDate(v.date) + '</b>' + (v.verified ? ' <span class="pill on">✓ Verified at the park</span>' : '') + '</span>' +
      (v.with ? '<span>Went with ' + esc(v.with) + '</span>' : '') +
      (v.note ? '<span class="quote">' + esc(v.note) + '</span>' : '') +
      (parkSecretEarned(p) ? '<span class="hint"><b>Secret stamp found:</b> ' + esc(p.secret.n) + '</span>' : '') +
      '<div class="actions"><button class="btn ghost small" id="editVisit">Update visit</button><button class="btn ghost small" id="removeVisit">Remove stamp</button></div>' +
      '</div></div>';
  }

  h += '<div class="sec"><h3>Road map: things to do here</h3>' +
    (showForm
      ? '<ul class="acts">' + p.acts.map((a,i) => '<li><label><input type="checkbox" id="act' + i + '" value="' + i + '"' + (v && (v.acts||[]).includes(i) ? ' checked' : '') + '><span>' + esc(a) + '</span></label></li>').join('') + '</ul>'
      : '<ul class="acts">' + p.acts.map((a,i) => '<li>' + ((v.acts||[]).includes(i) ? '✓ ' : '○ ') + esc(a) + '</li>').join('') + '</ul>') +
    '</div>';

  if (p.secret && !parkSecretEarned(p)) h += '<div class="hint"><b>A secret stamp hides here.</b> ' + esc(p.secret.h) + '</div>';

  h += '<div class="sec"><h3>Events nearby <span class="pill">Sample</span></h3><ul class="ev">' +
    r.events.map(e => '<li><span class="when">' + esc(e[0]) + '</span><span>' + esc(e[1]) + ' near ' + esc(p.town) + '</span></li>').join('') + '</ul></div>';

  if (showForm){
    h += '<form id="checkin" class="sec" novalidate><h3>' + (v ? 'Update your visit' : 'Check in to collect the stamp') + '</h3><div class="form">' +
      '<label class="field"><span>Date of visit</span><input type="date" id="visitDate" max="' + todayISO() + '" value="' + (v ? v.date : todayISO()) + '"></label>' +
      '<label class="field"><span>Photo from the park</span><input type="file" id="visitPhoto" accept="image/*"></label>' +
      '<div class="verify" style="grid-column:1/-1"><p class="muted" id="verifyNote" aria-live="polite">' +
        (v && v.verified ? '✓ This visit is verified.' : 'A photo taken at the park verifies the visit. You can also check your location while you are there.') + '</p>' +
        '<button type="button" class="btn ghost small" id="verifyHere">Check my location now</button></div>' +
      '<label class="field" style="grid-column:1/-1"><span>Who did you go with? Type names, or @username to tag a friend (optional)</span><input type="text" id="visitWith" maxlength="80" value="' + esc(v && v.with ? v.with : '') + '"></label>' +
      (accounts.current
        ? '<div class="chips sm" style="grid-column:1/-1">' + knownUsers().map(u => '<button type="button" class="chip" data-tag="' + esc(u) + '">@' + esc(u) + '</button>').join('') + '</div><p class="muted" style="grid-column:1/-1;margin:0">A tagged friend gets a request, and the stamp goes into their passport after they accept.</p>'
        : '<p class="muted" style="grid-column:1/-1;margin:0">Sign in to tag friends by @username and to post publicly.</p>') +
      '<label class="field" style="grid-column:1/-1"><span>Memories of this place (optional)</span><textarea id="visitNote" maxlength="400" rows="4">' + esc(v && v.note ? v.note : '') + '</textarea></label>' +
      '<label class="check"><input type="checkbox" id="visitPublic"' + (v && v.public ? ' checked' : '') + (accounts.current ? '' : ' disabled') + '><span>Share this visit on the public feed. Leave it unticked to keep the visit private.</span></label>' +
      '</div><p class="err" role="alert" id="formErr" hidden></p><div class="actions" style="margin-top:12px">' +
      '<button class="btn" type="submit" id="checkinSubmit">Stamp my passport</button></div></form>';
  }
  $('#dlgBody').innerHTML = h;
  const dlg = $('#dlg'); if (!dlg.open) dlg.showModal();
  justStamped = null;

  $('#dlgClose').onclick = () => dlg.close();
  if ($('#editVisit')) $('#editVisit').onclick = () => openPark(id, true);
  // visit check: photo location first, phone location as a second way
  let verified = v && v.verified ? v.verified : null;
  const vnote = $('#verifyNote');
  if ($('#visitPhoto')) $('#visitPhoto').onchange = async () => {
    const f = $('#visitPhoto').files[0];
    if (!f) return;
    const r = await photoCheck(id, f);
    let dated = '';
    const dateIn = $('#visitDate');
    if (r.exif && r.exif.date && r.exif.date <= todayISO() && dateIn.value === (v ? v.date : todayISO())){ dateIn.value = r.exif.date; dated = ' Date set to the day the photo was taken.'; }
    if (!r.place){ vnote.textContent = (verified ? '✓ This visit is verified. ' : '') + 'This photo has no location, so it cannot verify the visit.' + dated; return; }
    if (r.place.inside){ verified = 'photo'; vnote.textContent = '✓ Verified: the photo was taken ' + r.place.km + ' km from the park.' + dated; }
    else {
      if (verified === 'photo') verified = null;
      vnote.textContent = 'This photo was taken ' + r.place.km + ' km from ' + p.name + ', so it does not verify the visit. You can still save it.' + dated;
    }
  };
  if ($('#verifyHere')) $('#verifyHere').onclick = async () => {
    if (!navigator.geolocation){ vnote.textContent = 'This device cannot share its location.'; return; }
    vnote.textContent = 'Checking your location…';
    try {
      const r = await hereCheck(id);
      if (r.inside){ verified = 'gps'; $('#visitDate').value = todayISO(); vnote.textContent = '✓ Verified: you are ' + r.km + ' km from the park. Date set to today.'; }
      else vnote.textContent = 'You are ' + r.km + ' km from ' + p.name + '. Try again when you are at the park.';
    } catch(e){
      vnote.textContent = e && e.code === 1 ? 'Location access was declined. Allow location for this site to check.' : 'Your location could not be found. Try again outdoors.';
    }
  };
  if ($('#removeVisit')) $('#removeVisit').onclick = async () => {
    if (CLOUD && accounts.current){ try { await Cloud.removeVisit(id); } catch(e){ return toast('Could not remove the stamp. Check your connection and try again.'); } }
    delete visits[id]; save(); render(); dlg.close(); toast('Removed the ' + p.name + ' stamp'); };
  if ($('#checkin')) $('#checkin').onsubmit = async ev => {
    ev.preventDefault();
    const err = $('#formErr'), date = $('#visitDate').value, file = $('#visitPhoto').files[0];
    const fail = m => { err.textContent = m; err.hidden = false; };
    if (!date) return fail('Choose the date you visited.');
    if (date > todayISO()) return fail('That date is in the future. Choose today or an earlier date.');
    let photo = v && !v.sample ? v.photo : null;
    if (file){
      try { photo = await readPhoto(file); } catch(e){ return fail('That file could not be read as a photo. Choose a JPG or PNG image.'); }
    }
    if (!photo) return fail('Add a photo from the park to collect the stamp.');
    const before = earnedIds();
    const acts = p.acts.map((_,i) => i).filter(i => $('#act' + i).checked);
    const withStr = $('#visitWith').value.trim();
    const nv = {date, acts, photo, with: withStr, note: $('#visitNote').value.trim(), public: !!accounts.current && $('#visitPublic').checked, verified};
    if (v && v.id){ nv.id = v.id; nv.photoPath = v.photoPath; }
    if (v && v.taggedBy) nv.taggedBy = v.taggedBy;
    let gave = [];
    if (CLOUD && accounts.current){
      const btn = $('#checkinSubmit'); btn.disabled = true; btn.textContent = 'Saving…';
      try { gave = await Cloud.saveVisit(id, nv, file ? photo : null); }
      catch(e){ btn.disabled = false; btn.textContent = 'Stamp my passport'; return fail('The visit could not be saved. ' + (e && e.message ? e.message : 'Check your connection and try again.')); }
    }
    visits[id] = nv;
    if (!CLOUD) gave = applyTags(id, withStr, date, photo);
    tab = 'passport'; bookPos = pageOfPark(id) + (twoUp.matches ? 0 : 1);
    save();
    const fresh = allSecrets().filter(s => s.got && !before.includes(s.id));
    justStamped = id; render(); dlg.close();
    toast('Stamped: ' + p.name + (fresh.length ? '. Secret stamp unlocked: ' + fresh.map(s => s.n).join(', ') : '') + (gave.length ? '. Tag request sent to ' + gave.map(u => '@' + u).join(', ') : '') + (visits[id].pending ? '. Saved on this device and will sync when you are back online' : visits[id].public ? '. Posted to the public feed' : ''));
  };
}

function readPhoto(file){
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => {
      const img = new Image();
      img.onerror = rej;
      img.onload = () => {
        const s = Math.min(1, 640 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', .72));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

let toastTimer;
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
}

document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('.tab'); if (!b) return; tab = b.dataset.tab; render();
});
$('#view').addEventListener('click', e => {
  const ul = e.target.closest('[data-user]');
  if (ul){ feedUser = ul.dataset.user; tab = 'community'; return render(); }
  if (e.target.id === 'feedAll'){ feedUser = null; return render(); }
  if (e.target.id === 'prevPg') return turn(-1);
  if (e.target.id === 'nextPg' || e.target.id === 'openBook') return turn(1);
  const yr = e.target.closest('[data-year]');
  if (yr){ recapYear = +yr.dataset.year; return render(); }
  const sy = e.target.closest('[data-shareyear]');
  if (sy) return shareRecap(+sy.dataset.shareyear);
  const mf = e.target.closest('[data-mapf]');
  if (mf){ mapFilter = mf.dataset.mapf; return render(); }
  const chip = e.target.closest('.chip');
  if (chip){ regionFilter = chip.dataset.region; render(); return; }
  const sh = e.target.closest('[data-share]');
  if (sh) return shareCard(sh.dataset.share);
  const b = e.target.closest('[data-checkin],[data-details],[data-jump]');
  if (b){
    if (b.dataset.checkin) return openPark(b.dataset.checkin, true);
    if (b.dataset.details) return openPark(b.dataset.details);
    bookPos = buildPages().findIndex(pg => pg.key === b.dataset.jump); return render();
  }
  const park = e.target.closest('[data-park]');
  if (park) goPark(park.dataset.park);
});
$('#view').addEventListener('change', e => {
  if (e.target.id !== 'jump' || !e.target.value) return;
  const k = e.target.value;
  bookPos = k === 'cover' ? -1 : buildPages().findIndex(pg => pg.key === k);
  render();
});
twoUp.addEventListener('change', render);
$('#view').addEventListener('input', e => {
  if (e.target.id === 'holderName'){ holder = e.target.value; try { localStorage.setItem(KEY + '-name', holder); } catch(err){} return; }
  if (e.target.id !== 'search') return;
  query = e.target.value;
  const q = query.trim().toLowerCase();
  $('#list').innerHTML = rowsHTML(PARKS.filter(p => (regionFilter === 'all' || p.region === regionFilter) && (!q || (p.name + ' ' + p.town).toLowerCase().includes(q))));
});
$('#clearSamples').onclick = () => {
  for (const k of Object.keys(visits)) if (visits[k].sample) delete visits[k];
  save(); render(); toast('Sample stamps cleared');
};
$('#dlg').addEventListener('click', e => {
  if (e.target === $('#dlg')) return $('#dlg').close();
  const t = e.target.closest('[data-tag]');
  if (t){ const i = $('#visitWith'), tag = '@' + t.dataset.tag; if (!i.value.includes(tag)) i.value = (i.value.trim() + ' ' + tag).trim(); return; }
  const rq = e.target.closest('[data-req]');
  if (rq){
    const accept = !!rq.dataset.accept;
    rq.disabled = true;
    respondRequest(rq.dataset.req, accept)
      .then(() => { render(); openRequests(); toast(accept ? 'Stamp added to your passport' : 'Tag declined'); })
      .catch(() => { rq.disabled = false; toast('Could not answer the tag request. Check your connection and try again.'); });
    return;
  }
  const d = e.target.closest('[data-demo]'); if (d && !CLOUD) return signIn(d.dataset.demo);
  const ul = e.target.closest('[data-user]'); if (ul){ feedUser = ul.dataset.user; tab = 'community'; $('#dlg').close(); render(); }
});
$('#acct').addEventListener('click', e => {
  if (e.target.id === 'signIn') openAuth();
  if (e.target.id === 'signOut') signOut();
  if (e.target.id === 'reqBtn') openRequests();
  if (e.target.id === 'installBtn' && installPrompt){ installPrompt.prompt(); installPrompt.userChoice.finally(() => { installPrompt = null; renderAcct(); }); }
});

render();
loadWikiPhotos().catch(() => {});
