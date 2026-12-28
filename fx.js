/* 세븐캠 공통 색 처리 — 페이지(미리보기)와 worker(저장)가 같이 씀 */
(function (root) {
  // 기종별 보정: 18 Pro는 기본 보정(선명도·HDR)이 더 강해서 더 세게 되돌림
  // v2 피드백: 몽글(흐림) 거의 제거 · 색감 위주 · 덜 쨍하게(채도·대비 낮춤)
  var PROFILES = {
    p17:   { soft: 0.90, mix: 0.12, bp: 0.022, toe: 1.08, green: 1.00, sat: 0.93 },
    p18p:  { soft: 0.88, mix: 0.16, bp: 0.026, toe: 1.11, green: 1.15, sat: 0.91 }
  };
  var PRESETS = {
    auto:  { gain: 1.00, glow: 0.12, thr: 0.74, warm: 1.0, forceDark: 0 },
    dark:  { gain: 1.08, glow: 0.22, thr: 0.70, warm: 1.0, forceDark: 1 },
    blown: { gain: 1.32, glow: 0.30, thr: 0.62, warm: 1.6, forceDark: 0 }
  };

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  function darkness(avgLum, preset) {
    return PRESETS[preset].forceDark ? 1 : clamp01((0.32 - avgLum) / 0.18);
  }

  // 화면에서 쓰는 레이어 크기 결정값
  function layerInfo(profile, preset, dark) {
    var D = PROFILES[profile], S = PRESETS[preset];
    return {
      soft: D.soft - 0.12 * dark,          // 줄였다 키우는 비율 (작을수록 몽글)
      mix: Math.min(0.6, D.mix + 0.18 * dark),
      glowA: S.glow + 0.08 * dark,
      thr: S.thr
    };
  }

  // ev: 밝기 다이얼 (-1 ~ +1 스톱). 프리셋 노출에 곱해짐
  function makeParams(profile, preset, dark, ev) {
    var D = PROFILES[profile], S = PRESETS[preset];
    var gain = S.gain * Math.pow(2, ev || 0);
    var lut = new Float32Array(256);
    for (var i = 0; i < 256; i++) {
      var x = (i / 255) * gain;                         // 노출 (날림이면 하얗게 클리핑)
      x = Math.max(0, (x - D.bp) / (1 - D.bp));         // 블랙 포인트 내림 = 진한 어둠
      if (x < 0.4) x = 0.4 * Math.pow(x / 0.4, D.toe);  // 암부 토
      lut[i] = x > 1 ? 1 : x;
    }
    var L = layerInfo(profile, preset, dark);
    return {
      lut: lut,
      sat: D.sat - 0.10 * dark,
      warmR: 1 + 0.03 * S.warm,
      warmB: 1 - 0.04 * S.warm,
      warmHi: S.warm > 1,
      grain: 0.006 + 0.014 * dark,
      gR: 0.22 * D.green, gG: 0.10 * D.green,
      glowA: L.glowA
    };
  }

  // data: RGBA (Uint8ClampedArray), glow: RGBA 같은 크기 또는 null, orig: 원본 RGBA(강도<1일 때) 또는 null
  function applyFx(data, glow, P, seed, orig, k) {
    var lut = P.lut, sat = P.sat, wr = P.warmR, wb = P.warmB, hi = P.warmHi;
    var grain = P.grain, gR = P.gR, gG = P.gG, ga = P.glowA;
    var s = seed >>> 0;
    var n4 = data.length;
    for (var i = 0; i < n4; i += 4) {
      var r = lut[data[i]], g = lut[data[i + 1]], b = lut[data[i + 2]];
      // 초록은 흐리흐릿하게 (채도↓, 노랑 쪽)
      if (g >= r && g >= b) {
        var kk = g - (r > b ? r : b);
        if (kk > 0.02) { r += kk * gR; g -= kk * gG; }
      }
      var l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
      r *= wr; b *= wb;
      if (hi && l > 0.7) { r *= 1.02; b *= 0.97; }
      s = (s * 1664525 + 1013904223) >>> 0;
      var n = ((s / 4294967296) - 0.5) * grain * (1 - l * 0.6);
      r += n; g += n; b += n;
      if (glow) { // 밝은 곳 번짐 (screen)
        var gr = glow[i] / 255 * ga, gg = glow[i + 1] / 255 * ga, gb = glow[i + 2] / 255 * ga;
        r = 1 - (1 - (r < 0 ? 0 : r > 1 ? 1 : r)) * (1 - gr);
        g = 1 - (1 - (g < 0 ? 0 : g > 1 ? 1 : g)) * (1 - gg);
        b = 1 - (1 - (b < 0 ? 0 : b > 1 ? 1 : b)) * (1 - gb);
      }
      r = (r < 0 ? 0 : r > 1 ? 1 : r) * 255;
      g = (g < 0 ? 0 : g > 1 ? 1 : g) * 255;
      b = (b < 0 ? 0 : b > 1 ? 1 : b) * 255;
      if (orig) {
        r = orig[i] + (r - orig[i]) * k;
        g = orig[i + 1] + (g - orig[i + 1]) * k;
        b = orig[i + 2] + (b - orig[i + 2]) * k;
      }
      data[i] = r; data[i + 1] = g; data[i + 2] = b;
    }
    return s;
  }

  // 번짐 레이어용 마스크 (작은 이미지에 적용)
  function glowMask(data, thr) {
    for (var i = 0; i < data.length; i += 4) {
      var L = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      var m = clamp01((L - thr) / (1 - thr));
      data[i] *= m; data[i + 1] *= m * 0.97; data[i + 2] *= m * 0.9;
    }
  }

  root.SevenFX = { PROFILES: PROFILES, PRESETS: PRESETS, darkness: darkness, layerInfo: layerInfo,
                   makeParams: makeParams, applyFx: applyFx, glowMask: glowMask };
})(typeof self !== 'undefined' ? self : this);
