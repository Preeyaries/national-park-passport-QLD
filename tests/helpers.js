// Loads the app's browser scripts into a Node sandbox with a tiny fake DOM, so the logic can be tested without a browser.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const APP_JS = path.join(__dirname, '..', 'app', 'js');
const FILES = ['data.js', 'verify.js', 'config.js', 'cloud.js', 'app.js', 'share.js'];

function fakeElement(){
  return {innerHTML:'', textContent:'', value:'', hidden:false, open:false, disabled:false, dataset:{},
    addEventListener(){}, setAttribute(){}, scrollIntoView(){}, close(){ this.open = false; }, showModal(){ this.open = true; }};
}

// supabase: pass a fake Supabase client factory to run the app in cloud mode
function loadApp({supabase} = {}){
  const els = {}, store = {};
  const ctx = {
    console, setTimeout, clearTimeout, Promise, URL, Blob, TextEncoder, crypto:globalThis.crypto,
    fetch: async url => { if (String(url).startsWith('data:')) return globalThis.fetch(url); throw new TypeError('Failed to fetch'); },
    navigator:{onLine:true},
    localStorage:{getItem:k => (k in store ? store[k] : null), setItem:(k, v) => { store[k] = String(v); }},
    document:{activeElement:{id:''}, querySelector:s => els[s] || (els[s] = fakeElement()), querySelectorAll:() => []},
    location:{href:'https://example.github.io/national-park-passport-QLD/app/', host:'example.github.io',
      pathname:'/national-park-passport-QLD/app/', protocol:'https:', hostname:'example.github.io'}
  };
  ctx.window = {addEventListener(){}, matchMedia:() => ({matches:true, addEventListener(){}}), supabase};
  vm.createContext(ctx);
  for (const f of FILES){
    let code = fs.readFileSync(path.join(APP_JS, f), 'utf8');
    if (f === 'config.js' && supabase)
      code = code.replace("const SUPABASE_URL = '';", "const SUPABASE_URL = 'https://test.supabase.co';")
                 .replace("const SUPABASE_ANON_KEY = '';", "const SUPABASE_ANON_KEY = 'test-anon-key';");
    vm.runInContext(code, ctx, {filename:f});
  }
  // Plain values come back as copies made in this realm, so assert.deepEqual compares them fairly
  const run = code => {
    const v = vm.runInContext(code, ctx);
    return v && typeof v === 'object' && typeof v.then !== 'function' ? JSON.parse(JSON.stringify(v)) : v;
  };
  return {run, els, store, ctx};
}

const wait = ms => new Promise(r => setTimeout(r, ms));
module.exports = {loadApp, wait};
