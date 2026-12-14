// Share card: draws a 1080 x 1920 image (Instagram Story size) of one park visit, then shares or downloads it.
// Drawn straight onto a canvas so it uses the app's own fonts and needs no extra library.
const SHARE_INK = ['#1f4e8c', '#74388a', '#0b7479', '#a2481b', '#1a69ad', '#8a2f4b', '#2a742a', '#93380f'];
const SHARE = {w:1080, h:1920, cover:'#0f4a33', foil:'#dcb96e', page:'#f7f9f4', fg:'#16231c', muted:'#56675c', line:'#c6d0c3', secret:'#9a5a12'};

function loadImg(src){
  return new Promise((res, rej) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) img.crossOrigin = 'anonymous';   // keeps the canvas exportable
    img.onload = () => res(img); img.onerror = rej; img.src = src;
  });
}
function wrapLines(ctx, text, maxW, maxLines){
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let line = '';
  for (const w of words){
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width <= maxW || !line) line = t;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines){ lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
  return lines;
}
// Writes text along a circle, centred at the top (reading outward) or the bottom (reading inward)
function arcText(ctx, text, cx, cy, r, top, gap){
  const chars = [...text], widths = chars.map(c => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  const dir = top ? 1 : -1;
  let ang = (top ? -Math.PI / 2 : Math.PI / 2) - dir * total / 2 / r;
  chars.forEach((c, i) => {
    const a = ang + dir * widths[i] / 2 / r;
    ctx.save();
    ctx.translate(cx + r * Math.cos(a), cy + r * Math.sin(a));
    ctx.rotate(top ? a + Math.PI / 2 : a - Math.PI / 2);
    ctx.fillText(c, 0, 0);
    ctx.restore();
    ang += dir * (widths[i] + gap) / r;
  });
}
function drawStamp(ctx, cx, cy, R, p, v, ink){
  const d = parts(v.date);
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(-8 * Math.PI / 180); ctx.translate(-cx, -cy);
  ctx.globalAlpha = .92; ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = R * .045; ctx.beginPath(); ctx.arc(cx, cy, R * .95, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = R * .02; ctx.beginPath(); ctx.arc(cx, cy, R * .6, 0, Math.PI * 2); ctx.stroke();
  ctx.font = '700 ' + Math.round(R * (p.label.length > 17 ? .14 : .17)) + 'px "Big Shoulders Display", sans-serif';
  arcText(ctx, p.label, cx, cy, R * .72, true, R * .012);
  ctx.font = '700 ' + Math.round(R * .12) + 'px "Big Shoulders Display", sans-serif';
  arcText(ctx, 'QUEENSLAND NATIONAL PARK', cx, cy, R * .86, false, R * .01);
  ctx.font = '500 ' + Math.round(R * .22) + 'px "DM Mono", monospace';
  ctx.fillText(String(d.d).padStart(2, '0') + ' ' + MON[d.m - 1], cx, cy + R * .02);
  ctx.font = '500 ' + Math.round(R * .17) + 'px "DM Mono", monospace';
  ctx.fillText(String(d.y), cx, cy + R * .26);
  ctx.restore();
}
function coverDraw(ctx, img, x, y, w, h){
  const s = Math.max(w / img.width, h / img.height), sw = w / s, sh = h / s;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}
function roundRect(ctx, x, y, w, h, r){ ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

async function makeCard(p, v){
  const S = SHARE, ink = SHARE_INK[regionById[p.region].ink - 1];
  try {
    await Promise.all(['800 96px "Big Shoulders Display"', '700 40px "Big Shoulders Display"', '600 56px Caveat', '500 26px "DM Mono"', '600 30px "Albert Sans"']
      .map(f => document.fonts.load(f)));
  } catch(e){}
  const c = document.createElement('canvas'); c.width = S.w; c.height = S.h;
  const ctx = c.getContext('2d');
  // cover background and title
  ctx.fillStyle = S.cover; ctx.fillRect(0, 0, S.w, S.h);
  ctx.fillStyle = S.foil; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '800 64px "Big Shoulders Display", sans-serif';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '8px';
  ctx.fillText('QLD PARKS PASSPORT', S.w / 2, 160);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  // the passport page
  ctx.fillStyle = S.page; roundRect(ctx, 70, 220, 940, 1500, 24); ctx.fill();
  // photo: the visit photo, else the park photo, else drawn hills
  const src = v.photo || PHOTOS[p.id] || (wikiPhotos[p.id] && wikiPhotos[p.id].src);
  let drawn = false;
  ctx.save(); roundRect(ctx, 110, 260, 860, 600, 12); ctx.clip();
  if (src){ try { coverDraw(ctx, await loadImg(src), 110, 260, 860, 600); drawn = true; } catch(e){} }
  if (!drawn){
    ctx.fillStyle = ink; ctx.globalAlpha = .12; ctx.fillRect(110, 260, 860, 600);
    [[.25, 520], [.45, 600], [.75, 690]].forEach(([o, base], i) => {
      ctx.globalAlpha = o; ctx.beginPath(); ctx.moveTo(110, 860); ctx.lineTo(110, base);
      for (let k = 0; k <= 8; k++) ctx.lineTo(110 + k * 107.5, base - ((Math.abs(hash(p.id)) >> (k + i * 3)) & 7) / 7 * 140);
      ctx.lineTo(970, 860); ctx.closePath(); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  // number, region and park name on the left, stamp on the right
  ctx.textAlign = 'left'; ctx.fillStyle = S.muted; ctx.font = '500 26px "DM Mono", monospace';
  ctx.fillText(('No. ' + String(PARKS.indexOf(p) + 1).padStart(2, '0') + ' · ' + regionById[p.region].name).toUpperCase(), 110, 930);
  ctx.fillStyle = ink; ctx.font = '800 92px "Big Shoulders Display", sans-serif';
  const nameLines = wrapLines(ctx, p.name.toUpperCase(), 560, 3);
  nameLines.forEach((l, i) => ctx.fillText(l, 110, 1025 + i * 88));
  let y = 1025 + nameLines.length * 88 - 30;
  if (parkSecretEarned(p)){
    ctx.fillStyle = S.secret; ctx.font = '600 30px "Albert Sans", sans-serif';
    ctx.fillText('★ Secret stamp: ' + p.secret.n, 110, y + 46); y += 46;
  }
  drawStamp(ctx, 830, 1040, 140, p, v, ink);
  // visit details in handwriting on ruled lines
  y = Math.max(y + 70, 1250);
  const row = (label, value) => {
    ctx.fillStyle = S.muted; ctx.font = '500 22px "DM Mono", monospace'; ctx.fillText(label.toUpperCase(), 110, y);
    ctx.fillStyle = S.fg; ctx.font = '600 54px Caveat, cursive'; ctx.fillText(value, 110, y + 58);
    ctx.fillStyle = S.line; ctx.fillRect(110, y + 74, 860, 2);
    y += 120;
  };
  row('Date visited', niceDate(v.date));
  if (v.with) row('Went with', wrapLines(ctx, v.with, 860, 1)[0]);
  if (v.note){
    ctx.fillStyle = S.muted; ctx.font = '500 22px "DM Mono", monospace'; ctx.fillText('MEMORIES OF THIS PLACE', 110, y);
    ctx.font = '600 48px Caveat, cursive';
    const room = Math.max(1, Math.floor((1690 - y - 20) / 62));
    wrapLines(ctx, v.note, 860, room).forEach((l, i) => {
      ctx.fillStyle = S.fg; ctx.fillText(l, 110, y + 64 + i * 62);
      ctx.fillStyle = S.line; ctx.fillRect(110, y + 78 + i * 62, 860, 2);
    });
  }
  // footer
  ctx.fillStyle = S.foil; ctx.font = '500 28px "DM Mono", monospace';
  if (accounts.current){ ctx.textAlign = 'left'; ctx.fillText('@' + accounts.current, 80, 1810); }
  ctx.textAlign = accounts.current ? 'right' : 'center';
  ctx.fillText((location.host + location.pathname.replace(/app\/.*$/, '')).replace(/\/$/, '') || 'QLD Parks Passport', accounts.current ? 1000 : S.w / 2, 1810);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('export failed')), 'image/png'));
}

async function shareCard(id){
  const p = parkById[id], v = visits[id];
  if (!p || !v) return;
  toast('Making your image…');
  let blob;
  try { blob = await makeCard(p, v); }
  catch(e){ return toast('The image could not be made. Try again.'); }
  deliver(blob, 'parks-passport-' + id + '.png', p.name + ' · QLD Parks Passport', p.name);
}

// Gives the image to the phone's share sheet, or shows a preview with a download button on a computer
async function deliver(blob, name, title, heading){
  const file = typeof File === 'function' ? new File([blob], name, {type:'image/png'}) : null;
  if (file && navigator.canShare && navigator.canShare({files:[file]})){
    try { await navigator.share({files:[file], title}); return; }
    catch(e){ if (e && e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  $('#dlgBody').innerHTML = '<div class="dlg-head"><div><span class="eyebrow">Share</span><h2 id="dlgTitle">' + esc(heading) + '</h2></div><button class="x" id="dlgClose" aria-label="Close">✕</button></div>' +
    '<img class="share-prev" src="' + url + '" alt="Share image: ' + esc(heading) + '">' +
    '<div class="actions"><a class="btn" href="' + url + '" download="' + name + '">Download image</a></div>' +
    '<p class="muted">Sized for an Instagram or Facebook story (1080 × 1920).</p>';
  const dlg = $('#dlg'); if (!dlg.open) dlg.showModal();
  $('#dlgClose').onclick = () => dlg.close();
}

// ---- Year recap image ----
async function makeRecapCard(r){
  const S = SHARE;
  try { await Promise.all(['800 200px "Big Shoulders Display"', '700 40px "Big Shoulders Display"', '500 26px "DM Mono"', '600 30px "Albert Sans"'].map(f => document.fonts.load(f))); } catch(e){}
  const c = document.createElement('canvas'); c.width = S.w; c.height = S.h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = S.cover; ctx.fillRect(0, 0, S.w, S.h);
  ctx.fillStyle = S.foil; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '700 44px "Big Shoulders Display", sans-serif';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '6px';
  ctx.fillText('MY YEAR IN QUEENSLAND PARKS', S.w / 2, 150);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.font = '800 220px "Big Shoulders Display", sans-serif';
  ctx.fillText(String(r.year), S.w / 2, 370);
  ctx.fillStyle = S.page; roundRect(ctx, 70, 430, 940, 1290, 24); ctx.fill();
  // three big numbers
  [[r.list.length, r.list.length === 1 ? 'PARK' : 'PARKS'], [r.regions, r.regions === 1 ? 'REGION' : 'REGIONS'], [r.secrets.length, 'SECRET STAMPS']].forEach(([n, label], i) => {
    const x = 110 + i * 290 + 135;
    ctx.fillStyle = S.fg; ctx.textAlign = 'center'; ctx.font = '800 150px "Big Shoulders Display", sans-serif'; ctx.fillText(String(n), x, 630);
    ctx.fillStyle = S.muted; ctx.font = '500 24px "DM Mono", monospace'; ctx.fillText(label, x, 680);
  });
  // stamps per month
  ctx.textAlign = 'left'; ctx.fillStyle = S.muted; ctx.font = '500 24px "DM Mono", monospace'; ctx.fillText('STAMPS BY MONTH', 110, 770);
  const max = Math.max(1, ...r.months), bw = 50, gap = 21.6, base = 1000;
  r.months.forEach((n, m) => {
    const x = 110 + m * (bw + gap), h = n ? Math.max(10, n / max * 180) : 4;
    ctx.fillStyle = n ? SHARE.cover : S.line; ctx.fillRect(x, base - h, bw, h);
    ctx.fillStyle = S.muted; ctx.textAlign = 'center'; ctx.font = '500 22px "DM Mono", monospace';
    ctx.fillText('JFMAMJJASOND'[m], x + bw / 2, base + 34);
    if (n){ ctx.fillStyle = S.fg; ctx.font = '600 26px "Albert Sans", sans-serif'; ctx.fillText(String(n), x + bw / 2, base - h - 12); }
  });
  ctx.textAlign = 'left'; ctx.fillStyle = S.muted; ctx.font = '500 24px "DM Mono", monospace'; ctx.fillText('PARKS STAMPED', 110, 1110);
  if (r.list.length <= 6){
    // a few parks: show their stamps, three to a row
    r.list.forEach((p, i) => {
      const cx = 110 + 145 + (i % 3) * 290, cy = 1260 + Math.floor(i / 3) * 260;
      drawStamp(ctx, cx, cy, 100, p, visits[p.id], SHARE_INK[regionById[p.region].ink - 1]);
      ctx.fillStyle = S.fg; ctx.textAlign = 'center'; ctx.font = '600 28px "Albert Sans", sans-serif';
      ctx.fillText(wrapLines(ctx, p.name, 270, 1)[0], cx, cy + 145);
    });
  } else {
  // many parks: names in two columns, coloured by region ink
  const shown = r.list.slice(0, 18);
  shown.forEach((p, i) => {
    const col = i < 9 ? 0 : 1, row = i % 9, x = 110 + col * 440, y = 1165 + row * 56;
    ctx.fillStyle = SHARE_INK[regionById[p.region].ink - 1];
    ctx.beginPath(); ctx.arc(x + 10, y - 10, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = S.fg; ctx.font = '600 30px "Albert Sans", sans-serif';
    ctx.fillText(wrapLines(ctx, p.name, 390, 1)[0], x + 34, y);
  });
  if (r.list.length > shown.length){ ctx.fillStyle = S.muted; ctx.font = '600 28px "Albert Sans", sans-serif'; ctx.fillText('and ' + (r.list.length - shown.length) + ' more', 110, 1690); }
  }
  ctx.fillStyle = S.foil; ctx.font = '500 28px "DM Mono", monospace';
  if (accounts.current){ ctx.textAlign = 'left'; ctx.fillText('@' + accounts.current, 80, 1810); }
  ctx.textAlign = accounts.current ? 'right' : 'center';
  ctx.fillText((location.host + location.pathname.replace(/app\/.*$/, '')).replace(/\/$/, '') || 'QLD Parks Passport', accounts.current ? 1000 : S.w / 2, 1810);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('export failed')), 'image/png'));
}
async function shareRecap(year){
  const r = yearRecap(year);
  if (!r.list.length) return;
  toast('Making your image…');
  let blob;
  try { blob = await makeRecapCard(r); }
  catch(e){ return toast('The image could not be made. Try again.'); }
  deliver(blob, 'parks-passport-' + year + '.png', 'My ' + year + ' in Queensland parks', 'My ' + year + ' in parks');
}
