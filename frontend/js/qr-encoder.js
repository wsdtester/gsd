/* 纯前端 QR Code（字节模式，纠错 L/M，版本 1–12）。输出可扫描的 SVG，不依赖外部库。 */
(function (root) {
  "use strict";

  var EXP = new Array(512);
  var LOG = new Array(256);
  (function initField() {
    var x = 1;
    var i;
    for (i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function mul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    var poly = [1];
    var i, j;
    for (i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1);
      for (j = 0; j < next.length; j++) next[j] = 0;
      for (j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= mul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, degree) {
    var gen = rsGenerator(degree);
    var out = new Array(data.length + degree);
    var i, j;
    for (i = 0; i < data.length; i++) out[i] = data[i];
    for (i = data.length; i < out.length; i++) out[i] = 0;
    for (i = 0; i < data.length; i++) {
      var factor = out[i];
      if (!factor) continue;
      for (j = 1; j < gen.length; j++) out[i + j] ^= mul(gen[j], factor);
    }
    return out.slice(data.length);
  }

  // [g1Blocks, g1Data, g2Blocks, g2Data, ecPerBlock] for ECC L then M, versions 1–12
  var BLOCKS = {
    L: [
      [1, 19, 0, 0, 7], [1, 34, 0, 0, 10], [1, 55, 0, 0, 15], [1, 80, 0, 0, 20],
      [1, 108, 0, 0, 26], [2, 68, 0, 0, 18], [2, 78, 0, 0, 20], [2, 97, 0, 0, 24],
      [2, 116, 0, 0, 30], [2, 68, 2, 69, 18], [4, 81, 0, 0, 20], [2, 92, 2, 93, 24],
    ],
    M: [
      [1, 16, 0, 0, 10], [1, 28, 0, 0, 16], [1, 44, 0, 0, 26], [2, 32, 0, 0, 18],
      [2, 43, 0, 0, 24], [4, 27, 0, 0, 16], [4, 31, 0, 0, 18], [2, 38, 2, 39, 22],
      [3, 36, 2, 37, 22], [4, 43, 1, 44, 26], [1, 50, 4, 51, 30], [6, 36, 2, 37, 28],
    ],
  };
  var ALIGN = [
    [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42],
    [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58],
  ];
  var ECL_BITS = { L: 1, M: 0 };
  var PAD = [0xec, 0x11];

  function dataCapacity(version, level) {
    var spec = BLOCKS[level][version - 1];
    return spec[0] * spec[1] + spec[2] * spec[3];
  }

  function byteCapacity(version, level) {
    var countBits = version <= 9 ? 8 : 16;
    return Math.floor((dataCapacity(version, level) * 8 - 4 - countBits) / 8);
  }

  function choose(len) {
    var levels = ["M", "L"];
    var li, v;
    for (li = 0; li < levels.length; li++) {
      for (v = 1; v <= 12; v++) {
        if (byteCapacity(v, levels[li]) >= len) return { version: v, level: levels[li] };
      }
    }
    return null;
  }

  function pushBits(bits, value, length) {
    var i;
    for (i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  }

  function buildData(bytes, version, level) {
    var spec = BLOCKS[level][version - 1];
    var capacity = dataCapacity(version, level);
    var bits = [];
    var countBits = version <= 9 ? 8 : 16;
    pushBits(bits, 0x4, 4);
    pushBits(bits, bytes.length, countBits);
    bytes.forEach(function (b) { pushBits(bits, b, 8); });
    var term = Math.min(4, capacity * 8 - bits.length);
    pushBits(bits, 0, term);
    while (bits.length % 8) bits.push(0);
    var data = [];
    var i;
    for (i = 0; i < bits.length; i += 8) {
      var byte = 0;
      var k;
      for (k = 0; k < 8; k++) byte = (byte << 1) | bits[i + k];
      data.push(byte);
    }
    var padI = 0;
    while (data.length < capacity) {
      data.push(PAD[padI % 2]);
      padI++;
    }
    var blocks = [];
    var offset = 0;
    function take(n, dataLen) {
      var b;
      for (b = 0; b < n; b++) {
        var chunk = data.slice(offset, offset + dataLen);
        offset += dataLen;
        blocks.push({ data: chunk, ec: rsRemainder(chunk, spec[4]) });
      }
    }
    take(spec[0], spec[1]);
    take(spec[2], spec[3]);
    var interleaved = [];
    var maxData = Math.max(spec[1], spec[3] || 0);
    var col, bi;
    for (col = 0; col < maxData; col++) {
      for (bi = 0; bi < blocks.length; bi++) {
        if (col < blocks[bi].data.length) interleaved.push(blocks[bi].data[col]);
      }
    }
    for (col = 0; col < spec[4]; col++) {
      for (bi = 0; bi < blocks.length; bi++) interleaved.push(blocks[bi].ec[col]);
    }
    var outBits = [];
    interleaved.forEach(function (b) { pushBits(outBits, b, 8); });
    return outBits;
  }

  function maskOf(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: return (x * y) % 2 + (x * y) % 3 === 0;
      case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    }
  }

  function formatBits(level, mask) {
    var data = (ECL_BITS[level] << 3) | mask;
    var rem = data << 10;
    var i;
    for (i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    }
    return ((data << 10) | (rem & 0x3ff)) ^ 0x5412;
  }

  function versionBits(version) {
    var rem = version << 12;
    var i;
    for (i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    return (version << 12) | (rem & 0xfff);
  }

  function penalty(modules) {
    var size = modules.length;
    var score = 0;
    var y, x, run, color, k;
    function runScore(n) { return n >= 5 ? n - 2 : 0; }
    for (y = 0; y < size; y++) {
      run = 1;
      color = modules[y][0];
      for (x = 1; x < size; x++) {
        if (modules[y][x] === color) run++;
        else { score += runScore(run); run = 1; color = modules[y][x]; }
      }
      score += runScore(run);
    }
    for (x = 0; x < size; x++) {
      run = 1;
      color = modules[0][x];
      for (y = 1; y < size; y++) {
        if (modules[y][x] === color) run++;
        else { score += runScore(run); run = 1; color = modules[y][x]; }
      }
      score += runScore(run);
    }
    for (y = 0; y < size - 1; y++) {
      for (x = 0; x < size - 1; x++) {
        var v = modules[y][x];
        if (v === modules[y][x + 1] && v === modules[y + 1][x] && v === modules[y + 1][x + 1]) score += 3;
      }
    }
    var pattern = [1, 0, 1, 1, 1, 0, 1];
    function hits(seq) {
      var n = 0;
      var i, j, ok;
      for (i = 0; i <= seq.length - 7; i++) {
        ok = true;
        for (j = 0; j < 7; j++) if (seq[i + j] !== pattern[j]) ok = false;
        if (ok) n++;
      }
      return n;
    }
    for (y = 0; y < size; y++) {
      var row = [];
      for (x = 0; x < size; x++) row.push(modules[y][x] ? 1 : 0);
      score += hits(row) * 40;
    }
    for (x = 0; x < size; x++) {
      var col = [];
      for (y = 0; y < size; y++) col.push(modules[y][x] ? 1 : 0);
      score += hits(col) * 40;
    }
    var dark = 0;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (modules[y][x]) dark++;
    var ratio = Math.abs(dark / (size * size) * 100 - 50);
    score += Math.floor(ratio / 5) * 10;
    return score;
  }

  function makeMatrix(version, level, dataBits, mask) {
    var size = version * 4 + 17;
    var modules = [];
    var reserved = [];
    var y, x;
    for (y = 0; y < size; y++) {
      modules[y] = [];
      reserved[y] = [];
      for (x = 0; x < size; x++) {
        modules[y][x] = false;
        reserved[y][x] = false;
      }
    }
    function setFunc(px, py, dark) {
      modules[py][px] = dark;
      reserved[py][px] = true;
    }
    function finder(ox, oy) {
      var dy, dx;
      for (dy = -1; dy <= 7; dy++) {
        for (dx = -1; dx <= 7; dx++) {
          var px = ox + dx;
          var py = oy + dy;
          if (px < 0 || py < 0 || px >= size || py >= size) continue;
          var on = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
          var border = on && (dx === 0 || dx === 6 || dy === 0 || dy === 6);
          var core = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
          setFunc(px, py, border || core);
        }
      }
    }
    finder(0, 0);
    finder(size - 7, 0);
    finder(0, size - 7);
    for (x = 8; x < size - 8; x++) setFunc(x, 6, x % 2 === 0);
    for (y = 8; y < size - 8; y++) setFunc(6, y, y % 2 === 0);
    var centers = ALIGN[version - 1];
    var i, j;
    for (i = 0; i < centers.length; i++) {
      for (j = 0; j < centers.length; j++) {
        var cx = centers[i];
        var cy = centers[j];
        if (reserved[cy][cx]) continue;
        var dy, dx;
        for (dy = -2; dy <= 2; dy++) {
          for (dx = -2; dx <= 2; dx++) {
            setFunc(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }
    setFunc(8, size - 8, true);
    for (x = 0; x < 9; x++) reserved[8][x] = reserved[x][8] = true;
    for (x = 0; x < 8; x++) {
      reserved[8][size - 1 - x] = true;
      reserved[size - 1 - x][8] = true;
    }
    if (version >= 7) {
      for (i = 0; i < 6; i++) {
        for (j = 0; j < 3; j++) {
          reserved[i][size - 11 + j] = true;
          reserved[size - 11 + j][i] = true;
        }
      }
    }
    var bitIndex = 0;
    var upward = true;
    var col = size - 1;
    while (col > 0) {
      if (col === 6) col--;
      for (i = 0; i < size; i++) {
        var row = upward ? size - 1 - i : i;
        for (j = 0; j < 2; j++) {
          var px = col - j;
          if (reserved[row][px]) continue;
          var bit = bitIndex < dataBits.length && dataBits[bitIndex] === 1;
          bitIndex++;
          var flip = maskOf(mask, px, row);
          modules[row][px] = flip ? !bit : !!bit;
        }
      }
      upward = !upward;
      col -= 2;
    }
    var fmt = formatBits(level, mask);
    function bitAt(word, index) { return ((word >>> index) & 1) === 1; }
    for (i = 0; i <= 5; i++) setFunc(8, i, bitAt(fmt, i));
    setFunc(8, 7, bitAt(fmt, 6));
    setFunc(8, 8, bitAt(fmt, 7));
    setFunc(7, 8, bitAt(fmt, 8));
    for (i = 9; i < 15; i++) setFunc(14 - i, 8, bitAt(fmt, i));
    for (i = 0; i < 8; i++) setFunc(size - 1 - i, 8, bitAt(fmt, i));
    for (i = 8; i < 15; i++) setFunc(8, size - 15 + i, bitAt(fmt, i));
    if (version >= 7) {
      var vb = versionBits(version);
      for (i = 0; i < 18; i++) {
        var dark = bitAt(vb, i);
        var a = size - 11 + (i % 3);
        var b = Math.floor(i / 3);
        setFunc(a, b, dark);
        setFunc(b, a, dark);
      }
    }
    return modules;
  }

  function encode(text) {
    var bytes = [];
    var s = String(text || "");
    var i;
    for (i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c > 255) return null;
      bytes.push(c);
    }
    var picked = choose(bytes.length);
    if (!picked) return null;
    var bits = buildData(bytes, picked.version, picked.level);
    var best = null;
    var bestScore = 1e15;
    var mask;
    for (mask = 0; mask < 8; mask++) {
      var matrix = makeMatrix(picked.version, picked.level, bits, mask);
      var score = penalty(matrix);
      if (score < bestScore) {
        bestScore = score;
        best = matrix;
      }
    }
    return { version: picked.version, level: picked.level, modules: best };
  }

  function toSvg(text) {
    var qr = encode(text);
    if (!qr) return "";
    var n = qr.modules.length;
    var rects = [];
    var y, x;
    for (y = 0; y < n; y++) {
      for (x = 0; x < n; x++) {
        if (qr.modules[y][x]) {
          rects.push('<rect x="' + x + '" y="' + y + '" width="1" height="1"/>');
        }
      }
    }
    return '<svg class="qr-real" viewBox="0 0 ' + n + " " + n + '" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="高德地图二维码">' +
      '<rect width="' + n + '" height="' + n + '" fill="#ffffff"/>' +
      '<g fill="#0f172a">' + rects.join("") + "</g></svg>";
  }

  root.LenspinQr = { encode: encode, toSvg: toSvg };
})(typeof window !== "undefined" ? window : globalThis);
