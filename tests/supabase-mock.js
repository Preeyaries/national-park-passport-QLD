// A small stand-in for the Supabase client. It records every call and answers with canned data,
// so cloud.js can be tested without a network or a real project.
function createSupabaseMock(){
  const log = [];
  let authCallback = null;
  const answer = q => {
    const k = q.table + ':' + q.op;
    if (k === 'profiles:select' && q.maybe) return q.eqs.username ? {data:q.eqs.username === 'ploy' ? {id:'u1'} : null} : {data:{username:'ploy'}};
    if (k === 'profiles:select' && q.ins) return {data:[{id:'u2', username:'mali'}]};
    if (k === 'visits:select' && q.eqs.user_id) return {data:[{id:'v1', park_id:'lamington', visited_on:'2026-11-01', acts:[0], photo_path:'u1/lamington-1.jpg', went_with:'@mali', note:'hi', is_public:true, tagger:null}]};
    if (k === 'visits:select' && q.eqs.is_public) return {data:[{park_id:'daintree', visited_on:'2026-11-20', acts:[], photo_path:'u2/daintree.jpg', went_with:'@ploy', note:'wow', author:{username:'mali'}}]};
    if (k === 'tags:select' && q.eqs.to_user) return {data:[{id:'t1', from:{id:'u2', username:'mali'}, visit:{park_id:'noosa', visited_on:'2026-10-10', photo_path:'u2/noosa.jpg'}}]};
    if (k === 'tags:select') return {data:[{from:{username:'mali'}, to:{username:'ploy'}}, {from:{username:'ploy'}, to:{username:'tomq'}}]};
    if (k === 'visits:upsert') return {data:{id:'v2'}};
    if (k === 'visits:insert') return {data:{id:'v3'}};
    return {data:null};
  };
  const from = table => {
    const q = {table, op:'select', eqs:{}};
    const b = {
      select(){ return b; }, eq(c, v){ q.eqs[c] = v; return b; }, in(c, v){ q.ins = v; return b; }, order(){ return b; }, limit(){ return b; },
      upsert(p, o){ q.op = 'upsert'; q.payload = p; q.opts = o; return b; }, insert(p){ q.op = 'insert'; q.payload = p; return b; },
      update(p){ q.op = 'update'; q.payload = p; return b; }, delete(){ q.op = 'delete'; return b; },
      single(){ return b; }, maybeSingle(){ q.maybe = true; return b; },
      then(res, rej){ log.push(q); return Promise.resolve(Object.assign({error:null}, answer(q))).then(res, rej); }
    };
    return b;
  };
  const client = {
    from,
    auth:{
      onAuthStateChange(cb){ authCallback = cb; },
      signOut:async () => { authCallback('SIGNED_OUT', null); return {}; },
      signInWithPassword:async a => { log.push({signIn:a}); return a.password === 'right1234' ? {error:null} : {error:{message:'Invalid login credentials'}}; },
      signUp:async a => { log.push({signUp:a}); return {data:{user:{identities:a.email === 'taken@x.com' ? [] : [{}]}, session:null}, error:null}; },
      resetPasswordForEmail:async (email, o) => { log.push({reset:email}); return {error:null}; },
      updateUser:async () => ({error:null}),
      signInWithOAuth:async () => ({error:null})
    },
    storage:{from:() => ({
      createSignedUrls:async paths => ({data:paths.map(p => ({path:p, signedUrl:'https://signed.test/' + p}))}),
      upload:async (path, blob, o) => { log.push({upload:path, type:o.contentType}); return {error:null}; }
    })}
  };
  return {supabase:{createClient:() => client}, log, emitAuth:(event, session) => authCallback(event, session)};
}
module.exports = {createSupabaseMock};
