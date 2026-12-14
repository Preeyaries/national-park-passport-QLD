// Cloud mode: real accounts, visits, photos, friend tags and the public feed, stored in Supabase.
// It switches on only when SUPABASE_URL and SUPABASE_ANON_KEY are filled in config.js.
// Without them the app runs in demo mode (app.js) and nothing leaves the browser.
const CLOUD = !!(typeof SUPABASE_URL === 'string' && SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase);

const Cloud = (() => {
  if (!CLOUD) return null;
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const C = {sb, me:null, requests:[], posts:[], feedFor:null, feedLoading:false, feedError:null, known:new Set()};
  const here = () => location.href.split('#')[0].split('?')[0];
  const dlgHead = (eyebrow, title) => '<div class="dlg-head"><div><span class="eyebrow">' + eyebrow + '</span><h2 id="dlgTitle">' + title + '</h2></div><button class="x" id="dlgClose" aria-label="Close">✕</button></div>';
  function showDialog(html){
    $('#dlgBody').innerHTML = html;
    const dlg = $('#dlg'); if (!dlg.open) dlg.showModal();
    $('#dlgClose').onclick = () => dlg.close();
    return dlg;
  }

  // ---- photos (private bucket, read through short-lived signed links) ----
  async function signedUrls(paths){
    const list = [...new Set(paths.filter(Boolean))];
    if (!list.length) return {};
    const {data, error} = await sb.storage.from('photos').createSignedUrls(list, 3600);
    if (error) return {};
    const out = {};
    (data || []).forEach(d => { if (d.signedUrl) out[d.path] = d.signedUrl; });
    return out;
  }
  const toVisit = (r, urls) => ({id:r.id, date:r.visited_on, acts:r.acts || [], photo:urls[r.photo_path] || null, photoPath:r.photo_path,
    with:r.went_with || '', note:r.note || '', public:r.is_public, verified:r.verified || null, taggedBy:r.tagger ? r.tagger.username : null});

  // ---- loading the signed-in user's data ----
  async function loadMine(){
    const {data, error} = await sb.from('visits').select('*, tagger:profiles!visits_tagged_by_fkey(username)').eq('user_id', C.me.id);
    if (error) throw error;
    const urls = await signedUrls(data.map(r => r.photo_path));
    const mine = {};
    data.forEach(r => { if (parkById[r.park_id]) mine[r.park_id] = toVisit(r, urls); });
    // check-ins still waiting to sync stay visible
    readQ().filter(x => x.userId === C.me.id).forEach(x => { mine[x.parkId] = Object.assign({}, x.v, {pending:true}); });
    visits = mine;
  }
  async function loadRequests(){
    const {data, error} = await sb.from('tags')
      .select('id, from:profiles!tags_from_user_fkey(id, username), visit:visits(park_id, visited_on, photo_path)')
      .eq('to_user', C.me.id).eq('status', 'pending');
    if (error) throw error;
    const urls = await signedUrls(data.map(t => t.visit && t.visit.photo_path));
    C.requests = data.filter(t => t.visit && t.from && parkById[t.visit.park_id]).map(t => ({
      id:t.id, from:t.from.username, fromId:t.from.id, park:t.visit.park_id, date:t.visit.visited_on,
      photo:urls[t.visit.photo_path] || null, photoPath:t.visit.photo_path}));
  }
  async function loadKnown(){
    const {data} = await sb.from('tags').select('from:profiles!tags_from_user_fkey(username), to:profiles!tags_to_user_fkey(username)');
    (data || []).forEach(t => [t.from, t.to].forEach(x => { if (x && x.username !== C.me.username) C.known.add(x.username); }));
  }
  async function afterSignIn(user){
    const {data:prof, error} = await sb.from('profiles').select('username').eq('id', user.id).maybeSingle();
    if (error){ toast('Could not load your account. Check your connection and reload the page.'); return; }
    C.me = {id:user.id, email:user.email, username:prof ? prof.username : null};
    if (!prof){   // first sign-in: use the username chosen on the sign-up form when it is still free
      const wanted = user.user_metadata && user.user_metadata.username;
      if (wanted && /^[a-z0-9_]{3,20}$/.test(wanted)){
        const {error:e2} = await sb.from('profiles').insert({id:user.id, username:wanted});
        if (!e2) return afterSignIn(user);
      }
      return askUsername();
    }
    accounts.current = C.me.username;
    try { await Promise.all([loadMine(), loadRequests(), loadKnown()]); }
    catch(e){ toast('Could not load your passport. Check your connection and reload the page.'); }
    C.feedFor = null;
    render();
    flushQueue();
    if (C.requests.length) toast('You have ' + C.requests.length + ' tag request' + (C.requests.length > 1 ? 's' : '') + ' waiting');
  }
  // Supabase advises against awaiting its own calls inside this callback, so the work runs on the next tick.
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') setTimeout(askNewPassword, 0);
    if (session && session.user){
      if (!C.me || C.me.id !== session.user.id) setTimeout(() => afterSignIn(session.user), 0);
    } else if (event === 'SIGNED_OUT' || event === 'INITIAL_SESSION'){
      const was = !!C.me;
      C.me = null; C.requests = []; C.known = new Set(); accounts.current = null;
      if (was){ visits = load(); render(); }
    }
  });

  // ---- sign in, username, sign out ----
  // ---- email and password sign-in, sign-up, password reset, Google ----
  function friendly(error){
    const m = (error && error.message) || '';
    if (/invalid login credentials/i.test(m)) return new Error('The email or password is wrong.');
    if (/email not confirmed/i.test(m)) return new Error('Confirm your email first. Open the link we sent when you signed up.');
    if (/password should be at least/i.test(m)) return new Error('Use a password of at least 8 characters.');
    if (/already registered/i.test(m)) return new Error('An account with this email already exists. Sign in instead.');
    return new Error(m || 'Something went wrong. Check your connection and try again.');
  }
  async function signInPassword(email, password){
    const {error} = await sb.auth.signInWithPassword({email, password});
    if (error) throw friendly(error);
  }
  // Returns 'signed-in' when the project does not ask for email confirmation, otherwise 'confirm'.
  async function signUp(email, password, username){
    const {data:taken} = await sb.from('profiles').select('id').eq('username', username).maybeSingle();
    if (taken) throw new Error('@' + username + ' is taken. Try another username.');
    const {data, error} = await sb.auth.signUp({email, password, options:{data:{username}, emailRedirectTo:here()}});
    if (error) throw friendly(error);
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0)
      throw new Error('An account with this email already exists. Sign in instead.');
    return data.session ? 'signed-in' : 'confirm';
  }
  async function resetPassword(email){
    const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo:here()});
    if (error) throw friendly(error);
  }
  async function signInGoogle(){
    const {error} = await sb.auth.signInWithOAuth({provider:'google', options:{redirectTo:here()}});
    if (error) throw new Error('Google sign-in is not available right now. Use your email and password instead.');
  }
  function askNewPassword(){
    showDialog(dlgHead('Account', 'Set a new password') +
      '<form id="newPw" class="sec" novalidate><div class="form">' +
      '<label class="field" style="grid-column:1/-1"><span>New password</span><input type="password" id="newPwIn" autocomplete="new-password" minlength="8"></label>' +
      '</div><p class="err" role="alert" id="newPwErr" hidden></p><div class="actions" style="margin-top:12px"><button class="btn" type="submit">Save new password</button></div></form>');
    const err = $('#newPwErr'), fail = m => { err.textContent = m; err.hidden = false; };
    $('#newPw').onsubmit = async ev => {
      ev.preventDefault();
      const pw = $('#newPwIn').value;
      if (pw.length < 8) return fail('Use a password of at least 8 characters.');
      const {error} = await sb.auth.updateUser({password:pw});
      if (error) return fail(friendly(error).message);
      $('#dlg').close(); toast('Password updated');
    };
  }
  function askUsername(){
    showDialog(dlgHead('Almost done', 'Choose a username') +
      '<form id="uname" class="sec" novalidate><div class="form">' +
      '<label class="field" style="grid-column:1/-1"><span>Username</span><input type="text" id="unameIn" maxlength="20" placeholder="for example ploy_hikes" autocomplete="username"></label>' +
      '</div><p class="err" role="alert" id="unameErr" hidden></p><div class="actions" style="margin-top:12px"><button class="btn" type="submit">Save username</button></div></form>' +
      '<p class="muted">Friends tag you with @username, and it shows on your public posts. Use 3 to 20 lowercase letters, numbers or underscores.</p>');
    const err = $('#unameErr'), fail = m => { err.textContent = m; err.hidden = false; };
    $('#uname').onsubmit = async ev => {
      ev.preventDefault();
      const name = $('#unameIn').value.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(name)) return fail('Use 3 to 20 lowercase letters, numbers or underscores.');
      const {error} = await sb.from('profiles').insert({id:C.me.id, username:name});
      if (error) return fail(error.code === '23505' ? '@' + name + ' is taken. Try another username.' : 'Could not save the username. ' + error.message);
      $('#dlg').close();
      await afterSignIn({id:C.me.id, email:C.me.email});
      toast('Welcome, @' + name);
    };
  }
  async function signOut(){ await sb.auth.signOut(); toast('Signed out'); }

  // ---- saving visits and sending tags ----
  async function uploadPhoto(parkId, dataUrl){
    const blob = await (await fetch(dataUrl)).blob();
    const path = C.me.id + '/' + parkId + '-' + Date.now() + '.jpg';
    const {error} = await sb.storage.from('photos').upload(path, blob, {contentType:'image/jpeg', upsert:false});
    if (error) throw error;
    return path;
  }
  // ---- offline queue: check-ins made without signal wait here and are sent when the signal is back ----
  const QKEY = 'qld-parks-passport-v1-queue';
  const readQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch(e){ return []; } };
  const writeQ = q => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch(e){} };
  const isNetworkError = e => e instanceof TypeError || /failed to fetch|network|load failed/i.test((e && e.message) || '');
  function queueVisit(parkId, v, newPhoto){
    const q = readQ().filter(x => !(x.userId === C.me.id && x.parkId === parkId));
    q.push({userId:C.me.id, parkId, v, newPhoto});
    writeQ(q);
    v.pending = true;
  }
  async function flushQueue(){
    if (!C.me || navigator.onLine === false) return 0;
    const left = []; let sent = 0;
    for (const item of readQ()){
      if (item.userId !== C.me.id){ left.push(item); continue; }
      try {
        delete item.v.pending;
        await saveVisitNow(item.parkId, item.v, item.newPhoto);
        if (visits[item.parkId]) Object.assign(visits[item.parkId], {id:item.v.id, photoPath:item.v.photoPath, pending:false});
        sent++;
      } catch(e){ item.v.pending = true; left.push(item); }
    }
    writeQ(left);
    if (sent){ render(); toast(sent + ' check-in' + (sent > 1 ? 's' : '') + ' synced to your account'); }
    return sent;
  }
  // Saves now when online, otherwise queues. Returns the usernames a tag request was sent to.
  async function saveVisit(parkId, v, newPhoto){
    if (navigator.onLine === false){ queueVisit(parkId, v, newPhoto); return []; }
    try { return await saveVisitNow(parkId, v, newPhoto); }
    catch(e){ if (isNetworkError(e)){ queueVisit(parkId, v, newPhoto); return []; } throw e; }
  }
  async function saveVisitNow(parkId, v, newPhoto){
    const photo_path = newPhoto ? await uploadPhoto(parkId, newPhoto) : (v.photoPath || null);
    const row = {user_id:C.me.id, park_id:parkId, visited_on:v.date, acts:v.acts, photo_path, went_with:v.with,
      note:v.note, is_public:v.public, verified:v.verified || null, updated_at:new Date().toISOString()};
    const {data, error} = await sb.from('visits').upsert(row, {onConflict:'user_id,park_id'}).select('id').single();
    if (error) throw error;
    v.id = data.id; v.photoPath = photo_path;
    C.feedFor = null;
    return sendTags(data.id, v.with);
  }
  async function sendTags(visitId, withStr){
    const names = [...new Set([...withStr.matchAll(TAG_RE)].map(m => m[1].toLowerCase()))].filter(u => u !== C.me.username);
    if (!names.length) return [];
    const {data:profs, error:e1} = await sb.from('profiles').select('id, username').in('username', names);
    if (e1) throw e1;
    if (!profs.length) return [];
    const {error} = await sb.from('tags').upsert(profs.map(p => ({visit_id:visitId, from_user:C.me.id, to_user:p.id})),
      {onConflict:'visit_id,to_user', ignoreDuplicates:true});
    if (error) throw error;
    profs.forEach(p => C.known.add(p.username));
    return profs.map(p => p.username);
  }
  async function removeVisit(parkId){
    const {error} = await sb.from('visits').delete().eq('user_id', C.me.id).eq('park_id', parkId);
    if (error) throw error;
    C.feedFor = null;
  }

  // ---- answering a tag request ----
  async function respond(id, accept){
    const r = C.requests.find(x => x.id === id);
    if (!r) return;
    if (accept && !visits[r.park]){
      const row = {user_id:C.me.id, park_id:r.park, visited_on:r.date, acts:[], photo_path:r.photoPath,
        went_with:'@' + r.from, note:'', is_public:false, tagged_by:r.fromId};
      const {data, error} = await sb.from('visits').insert(row).select('id').single();
      if (error) throw error;
      visits[r.park] = {id:data.id, date:r.date, acts:[], photo:r.photo, photoPath:r.photoPath, with:'@' + r.from, note:'', public:false, taggedBy:r.from};
    }
    const {error} = await sb.from('tags').update({status:accept ? 'accepted' : 'declined'}).eq('id', id);
    if (error) throw error;
    C.requests = C.requests.filter(x => x.id !== id);
    C.known.add(r.from);
  }

  // ---- public feed ----
  async function loadFeed(user){
    const key = user || '*';
    if (C.feedLoading === key) return;
    C.feedLoading = key;
    try {
      let q = sb.from('visits')
        .select('park_id, visited_on, acts, photo_path, went_with, note, author:profiles!visits_user_id_fkey!inner(username)')
        .eq('is_public', true).order('visited_on', {ascending:false}).limit(60);
      if (user) q = q.eq('author.username', user);
      const {data, error} = await q;
      if (error) throw error;
      const urls = await signedUrls(data.map(r => r.photo_path));
      C.posts = data.filter(r => parkById[r.park_id] && r.author).map(r => ({u:r.author.username, p:parkById[r.park_id],
        v:{date:r.visited_on, acts:r.acts || [], photo:urls[r.photo_path] || null, with:r.went_with || '', note:r.note || '', public:true}}));
      C.feedError = null;
    } catch(e){
      C.posts = []; C.feedError = 'Posts could not be loaded. Check your connection and try again.';
    }
    C.feedFor = key; C.feedLoading = false;
    if (tab === 'community') render();
  }

  return Object.assign(C, {flushQueue, signInPassword, signUp, resetPassword, signInGoogle, signOut, saveVisit, removeVisit, respond, loadFeed});
})();
