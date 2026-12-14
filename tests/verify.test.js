// Visit check: reading GPS and date from a photo's EXIF, and the distance to a park.
const test = require('node:test');
const assert = require('node:assert/strict');
const {loadApp} = require('./helpers');

// Builds a small JPEG whose EXIF block holds a GPS position and the date taken (little-endian TIFF)
function jpegWithExif({lat, lng, date}){
  const tiff = Buffer.alloc(178);
  const dms = x => { const a = Math.abs(x), d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60 * 100); return [[d, 1], [m, 1], [s, 100]]; };
  const entry = (at, tag, type, count, value) => { tiff.writeUInt16LE(tag, at); tiff.writeUInt16LE(type, at + 2); tiff.writeUInt32LE(count, at + 4); tiff.writeUInt32LE(value, at + 8); };
  tiff.write('II', 0); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(2, 8); entry(10, 0x8769, 4, 1, 38); entry(22, 0x8825, 4, 1, 76); tiff.writeUInt32LE(0, 34);
  tiff.writeUInt16LE(1, 38); entry(40, 0x9003, 2, 20, 56); tiff.writeUInt32LE(0, 52);
  tiff.write(date.replace(/-/g, ':') + ' 09:30:00\0', 56, 'latin1');
  tiff.writeUInt16LE(4, 76);
  entry(78, 1, 2, 2, 0); tiff.write(lat < 0 ? 'S' : 'N', 86, 'latin1');
  entry(90, 2, 5, 3, 130);
  entry(102, 3, 2, 2, 0); tiff.write(lng < 0 ? 'W' : 'E', 110, 'latin1');
  entry(114, 4, 5, 3, 154); tiff.writeUInt32LE(0, 126);
  dms(lat).forEach(([n, dn], i) => { tiff.writeUInt32LE(n, 130 + i * 8); tiff.writeUInt32LE(dn, 134 + i * 8); });
  dms(lng).forEach(([n, dn], i) => { tiff.writeUInt32LE(n, 154 + i * 8); tiff.writeUInt32LE(dn, 158 + i * 8); });
  const app1 = Buffer.concat([Buffer.from([0xFF, 0xE1, 0, 0]), Buffer.from('Exif\0\0', 'latin1'), tiff]);
  app1.writeUInt16BE(app1.length - 2, 2);
  const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), app1, Buffer.from([0xFF, 0xD9])]);
  return jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.length);
}

test('reads the GPS position and date taken from a photo', () => {
  const app = loadApp();
  app.ctx.photo = jpegWithExif({lat:-28.2085, lng:153.2741, date:'2026-10-10'});
  const exif = app.run('readExif(photo)');
  assert.equal(exif.date, '2026-10-10');
  assert.ok(Math.abs(exif.lat + 28.2085) < 0.001 && Math.abs(exif.lng - 153.2741) < 0.001);
});

test('a photo taken at the park verifies the visit, one taken in Brisbane does not', () => {
  const app = loadApp();
  const near = app.run('checkPlace("springbrook", -28.2085, 153.2741)');
  assert.equal(near.inside, true);
  assert.ok(near.km < 5);
  const far = app.run('checkPlace("springbrook", -27.4698, 153.0251)');
  assert.equal(far.inside, false);
  assert.ok(far.km > 80 && far.km < 90);
});

test('files without EXIF are handled quietly', () => {
  const app = loadApp();
  app.ctx.png = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]).buffer;
  assert.equal(app.run('readExif(png)'), null);
  app.ctx.bare = new Uint8Array([0xFF, 0xD8, 0xFF, 0xDA, 0, 4, 0, 0, 0, 0, 0, 0, 0xFF, 0xD9]).buffer;
  assert.equal(app.run('readExif(bare)'), null);
});

test('every park has a verification radius', () => {
  const app = loadApp();
  assert.deepEqual(app.run('Object.keys(VERIFY_RADIUS_KM).filter(id => !parkById[id])'), [], 'radius keys are real park ids');
  assert.ok(app.run('PARKS.every(p => checkPlace(p.id, COORDS[p.id][0], COORDS[p.id][1]).inside)'));
});
