'use strict';
// Lager icon-180.png og icon-512.png (flat fliser med bokstavene SSB). Kjør: node scripts/make-icons.js
var zlib = require('zlib');
var fs = require('fs');
var path = require('path');

var BG = [0x1f, 0x4e, 0x79];
var FG = [0xff, 0xff, 0xff];
var GLYPHS = {
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110']
};

var crcTable = [];
for (var n = 0; n < 256; n++) {
  var c = n;
  for (var k = 0; k < 8; k++) { c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); }
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  var c = 0xffffffff;
  for (var i = 0; i < buf.length; i++) { c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8); }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  var len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  var td = Buffer.concat([Buffer.from(type), data]);
  var crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function makePng(size) {
  var text = 'SSB';
  var cell = Math.floor(size * 0.6 / (text.length * 5 + (text.length - 1)));
  var textW = cell * (text.length * 5 + (text.length - 1));
  var x0 = Math.floor((size - textW) / 2);
  var y0 = Math.floor((size - cell * 7) / 2);
  var raw = Buffer.alloc(size * (size * 3 + 1));
  for (var y = 0; y < size; y++) {
    var row = y * (size * 3 + 1);
    raw[row] = 0;
    for (var x = 0; x < size; x++) {
      var col = BG;
      var gx = x - x0, gy = y - y0;
      if (gx >= 0 && gy >= 0 && gy < cell * 7 && gx < textW) {
        var cx = Math.floor(gx / cell), cy = Math.floor(gy / cell);
        var letter = Math.floor(cx / 6), lx = cx % 6;
        if (lx < 5 && GLYPHS[text[letter]][cy][lx] === '1') { col = FG; }
      }
      raw[row + 1 + x * 3] = col[0]; raw[row + 2 + x * 3] = col[1]; raw[row + 3 + x * 3] = col[2];
    }
  }
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))
  ]);
}

[180, 512].forEach(function (s) {
  fs.writeFileSync(path.join(__dirname, '..', 'icon-' + s + '.png'), makePng(s));
});
