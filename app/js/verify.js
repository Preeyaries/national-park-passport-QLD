// Visit check: was a photo taken inside the park (EXIF GPS), or is the phone there right now?
// Only the result is kept ('photo' or 'gps'), never the coordinates.
// The pins in COORDS are approximate, so each park gets a search radius. This is a light check against
// casual cheating that runs in the browser. A tamper-proof check would have to run on a server
// against the official park boundaries (CAPAD).
const DEFAULT_RADIUS_KM = 25;
const VERIFY_RADIUS_KM = {
  kgari:60, cooloola:40, daintree:60, wooroonooran:40, carnarvon:60, capcays:80, whitsunday:60, hinchinbrook:30,
  girringun:60, rinyirru:80, kutini:50, boodjamulla:50, diamantina:60, munga:80, currawinya:60, welford:50,
  bladensburg:40, expedition:40, undara:40, blackdown:30, byfield:30, paluma:30, moreton:30, naree:20, burleigh:10
};

function distanceKm(a, b){
  const rad = x => x * Math.PI / 180, R = 6371;
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// {km, inside} for a position against a park's pin, or null when the park has no pin
function checkPlace(parkId, lat, lng){
  const pin = COORDS[parkId];
  if (!pin) return null;
  const km = distanceKm(pin, [lat, lng]);
  return {km:Math.round(km * 10) / 10, inside:km <= (VERIFY_RADIUS_KM[parkId] || DEFAULT_RADIUS_KM)};
}

// Reads the GPS position and the date taken from a JPEG's EXIF block.
// Returns {lat, lng, date} with missing parts as null, or null when there is no EXIF.
function readExif(buffer){
  try {
    const d = new DataView(buffer);
    if (d.getUint16(0) !== 0xFFD8) return null;
    let off = 2;
    while (off + 10 < d.byteLength){
      const marker = d.getUint16(off), len = d.getUint16(off + 2);
      if (marker === 0xFFE1 && d.getUint32(off + 4) === 0x45786966) return parseTiff(d, off + 10);
      if ((marker & 0xFF00) !== 0xFF00 || marker === 0xFFDA) break;
      off += 2 + len;
    }
  } catch(e){}
  return null;
}
function parseTiff(d, t){
  const le = d.getUint16(t) === 0x4949;
  const u16 = o => d.getUint16(t + o, le), u32 = o => d.getUint32(t + o, le);
  if (u16(2) !== 42) return null;
  const size = type => ({1:1, 2:1, 3:2, 4:4, 5:8, 7:1, 9:4, 10:8}[type] || 1);
  const ifd = o => {
    const tags = {}, n = u16(o);
    for (let i = 0; i < n; i++){ const e = o + 2 + i * 12; tags[u16(e)] = {type:u16(e + 2), count:u32(e + 4), at:e + 8}; }
    return tags;
  };
  const where = tag => tag.count * size(tag.type) > 4 ? u32(tag.at) : tag.at;
  const ascii = tag => { let s = ''; const o = where(tag); for (let i = 0; i < tag.count; i++){ const c = d.getUint8(t + o + i); if (!c) break; s += String.fromCharCode(c); } return s; };
  const rationals = tag => { const o = where(tag), out = []; for (let i = 0; i < tag.count; i++) out.push(u32(o + i * 8) / (u32(o + i * 8 + 4) || 1)); return out; };
  const out = {lat:null, lng:null, date:null};
  const ifd0 = ifd(u32(4));
  const exif = ifd0[0x8769] ? ifd(u32(ifd0[0x8769].at)) : {};
  const stamp = exif[0x9003] || exif[0x9004] || ifd0[0x0132];
  const m = stamp && ascii(stamp).match(/^(\d{4}):(\d{2}):(\d{2})/);
  if (m) out.date = m[1] + '-' + m[2] + '-' + m[3];
  if (ifd0[0x8825]){
    const g = ifd(u32(ifd0[0x8825].at));
    if (g[2] && g[4]){
      const deg = r => r[0] + (r[1] || 0) / 60 + (r[2] || 0) / 3600;
      let lat = deg(rationals(g[2])), lng = deg(rationals(g[4]));
      if (g[1] && ascii(g[1]) === 'S') lat = -lat;
      if (g[3] && ascii(g[3]) === 'W') lng = -lng;
      if (isFinite(lat) && isFinite(lng) && (lat || lng)){ out.lat = lat; out.lng = lng; }
    }
  }
  return out;
}

async function photoCheck(parkId, file){
  let exif = null;
  try { exif = readExif(await file.arrayBuffer()); } catch(e){}
  return {exif, place:exif && exif.lat !== null ? checkPlace(parkId, exif.lat, exif.lng) : null};
}
function hereCheck(parkId){
  return new Promise((res, rej) => navigator.geolocation.getCurrentPosition(
    pos => res(checkPlace(parkId, pos.coords.latitude, pos.coords.longitude)), rej,
    {enableHighAccuracy:true, timeout:15000, maximumAge:60000}));
}
