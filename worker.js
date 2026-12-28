/* 세븐캠 저장 worker: 줄 단위로 받아서 색 처리 + JPEG(4:2:0) 인코딩.
   사진 전체를 한 번에 메모리에 올리지 않아서 24·48MP도 저장돼요.
   JPEG 인코더는 jpeg-js(Adobe/Andreas Ritter, BSD)를 바탕으로 줄 단위·4:2:0으로 고쳐 씀. */
importScripts('fx.js');

var ZigZag = [0,1,5,6,14,15,27,28,2,4,7,13,16,26,29,42,3,8,12,17,25,30,41,43,9,11,18,24,31,40,44,53,
  10,19,23,32,39,45,52,54,20,22,33,38,46,51,55,60,21,34,37,47,50,56,59,61,35,36,48,49,57,58,62,63];
var DC_L_N = [0,0,1,5,1,1,1,1,1,1,0,0,0,0,0,0,0], DC_V = [0,1,2,3,4,5,6,7,8,9,10,11];
var AC_L_N = [0,0,2,1,3,3,2,4,3,5,5,4,4,0,0,1,0x7d];
var AC_L_V = [0x01,0x02,0x03,0x00,0x04,0x11,0x05,0x12,0x21,0x31,0x41,0x06,0x13,0x51,0x61,0x07,0x22,0x71,0x14,0x32,0x81,0x91,0xa1,0x08,
  0x23,0x42,0xb1,0xc1,0x15,0x52,0xd1,0xf0,0x24,0x33,0x62,0x72,0x82,0x09,0x0a,0x16,0x17,0x18,0x19,0x1a,0x25,0x26,0x27,0x28,
  0x29,0x2a,0x34,0x35,0x36,0x37,0x38,0x39,0x3a,0x43,0x44,0x45,0x46,0x47,0x48,0x49,0x4a,0x53,0x54,0x55,0x56,0x57,0x58,0x59,
  0x5a,0x63,0x64,0x65,0x66,0x67,0x68,0x69,0x6a,0x73,0x74,0x75,0x76,0x77,0x78,0x79,0x7a,0x83,0x84,0x85,0x86,0x87,0x88,0x89,
  0x8a,0x92,0x93,0x94,0x95,0x96,0x97,0x98,0x99,0x9a,0xa2,0xa3,0xa4,0xa5,0xa6,0xa7,0xa8,0xa9,0xaa,0xb2,0xb3,0xb4,0xb5,0xb6,
  0xb7,0xb8,0xb9,0xba,0xc2,0xc3,0xc4,0xc5,0xc6,0xc7,0xc8,0xc9,0xca,0xd2,0xd3,0xd4,0xd5,0xd6,0xd7,0xd8,0xd9,0xda,0xe1,0xe2,
  0xe3,0xe4,0xe5,0xe6,0xe7,0xe8,0xe9,0xea,0xf1,0xf2,0xf3,0xf4,0xf5,0xf6,0xf7,0xf8,0xf9,0xfa];
var DC_C_N = [0,0,3,1,1,1,1,1,1,1,1,1,0,0,0,0,0];
var AC_C_N = [0,0,2,1,2,4,4,3,4,7,5,4,4,0,1,2,0x77];
var AC_C_V = [0x00,0x01,0x02,0x03,0x11,0x04,0x05,0x21,0x31,0x06,0x12,0x41,0x51,0x07,0x61,0x71,0x13,0x22,0x32,0x81,0x08,0x14,0x42,0x91,
  0xa1,0xb1,0xc1,0x09,0x23,0x33,0x52,0xf0,0x15,0x62,0x72,0xd1,0x0a,0x16,0x24,0x34,0xe1,0x25,0xf1,0x17,0x18,0x19,0x1a,0x26,
  0x27,0x28,0x29,0x2a,0x35,0x36,0x37,0x38,0x39,0x3a,0x43,0x44,0x45,0x46,0x47,0x48,0x49,0x4a,0x53,0x54,0x55,0x56,0x57,0x58,
  0x59,0x5a,0x63,0x64,0x65,0x66,0x67,0x68,0x69,0x6a,0x73,0x74,0x75,0x76,0x77,0x78,0x79,0x7a,0x82,0x83,0x84,0x85,0x86,0x87,
  0x88,0x89,0x8a,0x92,0x93,0x94,0x95,0x96,0x97,0x98,0x99,0x9a,0xa2,0xa3,0xa4,0xa5,0xa6,0xa7,0xa8,0xa9,0xaa,0xb2,0xb3,0xb4,
  0xb5,0xb6,0xb7,0xb8,0xb9,0xba,0xc2,0xc3,0xc4,0xc5,0xc6,0xc7,0xc8,0xc9,0xca,0xd2,0xd3,0xd4,0xd5,0xd6,0xd7,0xd8,0xd9,0xda,
  0xe2,0xe3,0xe4,0xe5,0xe6,0xe7,0xe8,0xe9,0xea,0xf2,0xf3,0xf4,0xf5,0xf6,0xf7,0xf8,0xf9,0xfa];
var YQT = [16,11,10,16,24,40,51,61,12,12,14,19,26,58,60,55,14,13,16,24,40,57,69,56,14,17,22,29,51,87,80,62,
  18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99];
var UVQT = [17,18,24,47,99,99,99,99,18,21,26,66,99,99,99,99,24,26,56,99,99,99,99,99,47,66,99,99,99,99,99,99,
  99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99,99];

function huff(nr, vals) {
  var code = new Int32Array(256), len = new Int32Array(256), c = 0, p = 0;
  for (var k = 1; k <= 16; k++) { for (var j = 0; j < nr[k]; j++) { code[vals[p]] = c; len[vals[p]] = k; p++; c++; } c <<= 1; }
  return { code: code, len: len };
}
var YDC = huff(DC_L_N, DC_V), UVDC = huff(DC_C_N, DC_V), YAC = huff(AC_L_N, AC_L_V), UVAC = huff(AC_C_N, AC_C_V);

var YTable = new Int32Array(64), UVTable = new Int32Array(64), fdY = new Float32Array(64), fdUV = new Float32Array(64);
function setQuality(q) {
  q = Math.max(1, Math.min(100, q));
  var sf = q < 50 ? Math.floor(5000 / q) : Math.floor(200 - q * 2);
  for (var i = 0; i < 64; i++) {
    YTable[ZigZag[i]] = Math.min(255, Math.max(1, Math.floor((YQT[i] * sf + 50) / 100)));
    UVTable[ZigZag[i]] = Math.min(255, Math.max(1, Math.floor((UVQT[i] * sf + 50) / 100)));
  }
  var a = [1.0, 1.387039845, 1.306562965, 1.175875602, 1.0, 0.785694958, 0.541196100, 0.275899379], k = 0;
  for (var r = 0; r < 8; r++) for (var c = 0; c < 8; c++) {
    fdY[k] = 1 / (YTable[ZigZag[k]] * a[r] * a[c] * 8);
    fdUV[k] = 1 / (UVTable[ZigZag[k]] * a[r] * a[c] * 8);
    k++;
  }
}

/* ---------- 출력 버퍼 ---------- */
var chunks, buf, bp, acc, nbits;
function resetOut() { chunks = []; buf = new Uint8Array(1 << 20); bp = 0; acc = 0; nbits = 0; }
function wb(v) { buf[bp++] = v; if (bp === buf.length) { chunks.push(buf); buf = new Uint8Array(1 << 20); bp = 0; } }
function ww(v) { wb((v >> 8) & 255); wb(v & 255); }
function bits(code, len) {
  acc = (acc << len) | code; nbits += len;
  while (nbits >= 8) { var b = (acc >> (nbits - 8)) & 255; wb(b); if (b === 255) wb(0); nbits -= 8; }
  acc &= (1 << nbits) - 1;
}

/* ---------- DCT ---------- */
var out = new Int32Array(64), DU = new Int32Array(64);
function fdct(d, fd) {
  var i, o;
  for (i = 0, o = 0; i < 8; i++, o += 8) {
    var t0 = d[o] + d[o+7], t7 = d[o] - d[o+7], t1 = d[o+1] + d[o+6], t6 = d[o+1] - d[o+6];
    var t2 = d[o+2] + d[o+5], t5 = d[o+2] - d[o+5], t3 = d[o+3] + d[o+4], t4 = d[o+3] - d[o+4];
    var t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2;
    d[o] = t10 + t11; d[o+4] = t10 - t11;
    var z1 = (t12 + t13) * 0.707106781; d[o+2] = t13 + z1; d[o+6] = t13 - z1;
    t10 = t4 + t5; t11 = t5 + t6; t12 = t6 + t7;
    var z5 = (t10 - t12) * 0.382683433, z2 = 0.541196100 * t10 + z5, z4 = 1.306562965 * t12 + z5, z3 = t11 * 0.707106781;
    var z11 = t7 + z3, z13 = t7 - z3;
    d[o+5] = z13 + z2; d[o+3] = z13 - z2; d[o+1] = z11 + z4; d[o+7] = z11 - z4;
  }
  for (i = 0; i < 8; i++) {
    var q0 = d[i] + d[i+56], q7 = d[i] - d[i+56], q1 = d[i+8] + d[i+48], q6 = d[i+8] - d[i+48];
    var q2 = d[i+16] + d[i+40], q5 = d[i+16] - d[i+40], q3 = d[i+24] + d[i+32], q4 = d[i+24] - d[i+32];
    var p10 = q0 + q3, p13 = q0 - q3, p11 = q1 + q2, p12 = q1 - q2;
    d[i] = p10 + p11; d[i+32] = p10 - p11;
    var y1 = (p12 + p13) * 0.707106781; d[i+16] = p13 + y1; d[i+48] = p13 - y1;
    p10 = q4 + q5; p11 = q5 + q6; p12 = q6 + q7;
    var y5 = (p10 - p12) * 0.382683433, y2 = 0.541196100 * p10 + y5, y4 = 1.306562965 * p12 + y5, y3 = p11 * 0.707106781;
    var y11 = q7 + y3, y13 = q7 - y3;
    d[i+40] = y13 + y2; d[i+24] = y13 - y2; d[i+8] = y11 + y4; d[i+56] = y11 - y4;
  }
  for (i = 0; i < 64; i++) { var v = d[i] * fd[i]; out[i] = v > 0 ? (v + 0.5) | 0 : (v - 0.5) | 0; }
}
function cat(v) { return v === 0 ? 0 : 32 - Math.clz32(v < 0 ? -v : v); }
function processDU(blk, fd, DC, HDC, HAC) {
  fdct(blk, fd);
  for (var j = 0; j < 64; j++) DU[ZigZag[j]] = out[j];
  var diff = DU[0] - DC, c;
  if (diff === 0) bits(HDC.code[0], HDC.len[0]);
  else { c = cat(diff); bits(HDC.code[c], HDC.len[c]); bits(diff < 0 ? diff + (1 << c) - 1 : diff, c); }
  var end = 63; while (end > 0 && DU[end] === 0) end--;
  if (end === 0) { bits(HAC.code[0], HAC.len[0]); return DU[0]; }
  var i = 1;
  while (i <= end) {
    var st = i; while (DU[i] === 0 && i <= end) i++;
    var z = i - st;
    while (z >= 16) { bits(HAC.code[0xF0], HAC.len[0xF0]); z -= 16; }
    var v = DU[i]; c = cat(v);
    var sym = (z << 4) + c;
    bits(HAC.code[sym], HAC.len[sym]);
    bits(v < 0 ? v + (1 << c) - 1 : v, c);
    i++;
  }
  if (end !== 63) bits(HAC.code[0], HAC.len[0]);
  return DU[0];
}

/* ---------- 헤더 ---------- */
function writeHeaders(W, H, exif) {
  ww(0xFFD8);
  if (exif && exif.length + 2 <= 65535) { ww(0xFFE1); ww(exif.length + 2); for (var e = 0; e < exif.length; e++) wb(exif[e]); }
  else { ww(0xFFE0); ww(16); wb(0x4A); wb(0x46); wb(0x49); wb(0x46); wb(0); wb(1); wb(1); wb(0); ww(1); ww(1); wb(0); wb(0); }
  ww(0xFFDB); ww(132); wb(0); for (var i = 0; i < 64; i++) wb(YTable[i]); wb(1); for (i = 0; i < 64; i++) wb(UVTable[i]);
  ww(0xFFC0); ww(17); wb(8); ww(H); ww(W); wb(3);
  wb(1); wb(0x22); wb(0); wb(2); wb(0x11); wb(1); wb(3); wb(0x11); wb(1);   // 4:2:0
  ww(0xFFC4); ww(0x01A2);
  wb(0); for (i = 1; i <= 16; i++) wb(DC_L_N[i]); for (i = 0; i < 12; i++) wb(DC_V[i]);
  wb(0x10); for (i = 1; i <= 16; i++) wb(AC_L_N[i]); for (i = 0; i < 162; i++) wb(AC_L_V[i]);
  wb(1); for (i = 1; i <= 16; i++) wb(DC_C_N[i]); for (i = 0; i < 12; i++) wb(DC_V[i]);
  wb(0x11); for (i = 1; i <= 16; i++) wb(AC_C_N[i]); for (i = 0; i < 162; i++) wb(AC_C_V[i]);
  ww(0xFFDA); ww(12); wb(3); wb(1); wb(0); wb(2); wb(0x11); wb(3); wb(0x11); wb(0); wb(0x3f); wb(0);
}

/* ---------- 상태 ---------- */
var job = null;
var Yb = [new Float32Array(64), new Float32Array(64), new Float32Array(64), new Float32Array(64)];
var Ub = new Float32Array(64), Vb = new Float32Array(64);
var Yrow, Urow, Vrow; // 16줄짜리 YCbCr 버퍼 (폭 = 16의 배수)

function encodeRows(ybuf, ubuf, vbuf, PW) {
  // ybuf: PW*16, ubuf/vbuf: PW*16 (풀 해상도 → 2x2 평균)
  for (var mx = 0; mx < PW; mx += 16) {
    for (var b = 0; b < 4; b++) {
      var ox = mx + (b & 1) * 8, oy = (b >> 1) * 8, blk = Yb[b], k = 0;
      for (var r = 0; r < 8; r++) { var base = (oy + r) * PW + ox; for (var c = 0; c < 8; c++) blk[k++] = ybuf[base + c]; }
    }
    var kk = 0;
    for (var r2 = 0; r2 < 8; r2++) {
      var b0 = (r2 * 2) * PW + mx, b1 = b0 + PW;
      for (var c2 = 0; c2 < 8; c2++) {
        var x = c2 * 2;
        Ub[kk] = (ubuf[b0 + x] + ubuf[b0 + x + 1] + ubuf[b1 + x] + ubuf[b1 + x + 1]) * 0.25;
        Vb[kk] = (vbuf[b0 + x] + vbuf[b0 + x + 1] + vbuf[b1 + x] + vbuf[b1 + x + 1]) * 0.25;
        kk++;
      }
    }
    for (b = 0; b < 4; b++) job.dcY = processDU(Yb[b], fdY, job.dcY, YDC, YAC);
    job.dcU = processDU(Ub, fdUV, job.dcU, UVDC, UVAC);
    job.dcV = processDU(Vb, fdUV, job.dcV, UVDC, UVAC);
  }
}

function fillRow(rgba, W, srcRow, dstRow, PW) {
  var o = dstRow * PW, s = srcRow * W * 4;
  for (var x = 0; x < PW; x++) {
    var p = s + (x < W ? x : W - 1) * 4;
    var r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
    Yrow[o + x] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
    Urow[o + x] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    Vrow[o + x] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }
}

self.onmessage = function (e) {
  var m = e.data;
  try {
    if (m.type === 'start') {
      setQuality(m.quality || 95);
      resetOut();
      job = { W: m.W, H: m.H, PW: Math.ceil(m.W / 16) * 16, dcY: 0, dcU: 0, dcV: 0, rowsDone: 0, seed: 987654321,
              P: SevenFX.makeParams(m.profile, m.preset, m.dark, m.ev), k: m.k, pend: null, pendRows: 0 };
      Yrow = new Float32Array(job.PW * 16); Urow = new Float32Array(job.PW * 16); Vrow = new Float32Array(job.PW * 16);
      writeHeaders(m.W, m.H, m.exif ? new Uint8Array(m.exif) : null);
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'stripe') {
      var W = job.W, h = m.h;
      var data = new Uint8ClampedArray(m.data);
      var glow = m.glow ? new Uint8ClampedArray(m.glow) : null;
      var orig = m.orig ? new Uint8ClampedArray(m.orig) : null;
      job.seed = SevenFX.applyFx(data, glow, job.P, job.seed, orig, job.k);
      // 16줄 단위로 인코딩 (stripe 높이는 마지막 빼고 16의 배수)
      var last = m.last;
      for (var y = 0; y < h; y += 16) {
        var rows = Math.min(16, h - y);
        for (var r = 0; r < 16; r++) fillRow(data, W, y + (r < rows ? r : rows - 1), r, job.PW);
        encodeRows(Yrow, Urow, Vrow, job.PW);
      }
      job.rowsDone += h;
      self.postMessage({ type: 'progress', done: job.rowsDone, total: job.H });
      if (last) {
        if (nbits > 0) bits((1 << (8 - nbits)) - 1, 8 - nbits);
        ww(0xFFD9);
        chunks.push(buf.slice(0, bp));
        var blob = new Blob(chunks, { type: 'image/jpeg' });
        chunks = null; job = null; Yrow = Urow = Vrow = null;
        self.postMessage({ type: 'done', blob: blob });
      }
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
