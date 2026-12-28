/* 세븐캠 공통 색 처리 — 페이지(미리보기)와 worker(저장)가 같이 씀 */
(function (root) {
  // 기종별 보정: 18 Pro는 기본 보정(선명도·HDR)이 더 강해서 더 세게 되돌림
  // v3 방향: 아이폰 7 = 실제에 가까운 색 · 과한 샤프닝 없음 · 살짝 부드러움 · 저조도에선 채도 낮고 잔노이즈
  // 최신 아이폰의 노랗고 쨍한 보정을 되돌림 → 중립~살짝 시원, 채도·대비 낮춤 (18 Pro가 더 노래서 조금 더)
  var PROFILES = {
    p17:   { soft: 0.92, mix: 0.22, bp: 0.010, toe: 1.03, green: 1.00, sat: 0.86, cool: 1.0, sh: 0.80 },
    p18p:  { soft: 0.92, mix: 0.24, bp: 0.012, toe: 1.04, green: 1.10, sat: 0.84, cool: 1.3, sh: 0.78 },
    // 셀카(전면) 전용: 아이폰 7 전면 7MP 느낌 — 선명함 확실히 빼고, 밝은 배경은 살짝 날리고, 어둠은 진하게,
    // 최신 셀카의 노랗고 뽀얀 피부를 중립으로, 잔노이즈 약간 (hi: 밝은 부분 키우기, sh 1 = 롤오프 없음)
    p17f:  { soft: 0.70, mix: 0.70, bp: 0.030, toe: 1.12, green: 1.00, sat: 0.82, cool: 1.8, sh: 1.0, hi: 1.30, grain: 0.012, skin: 1 },
    p18pf: { soft: 0.68, mix: 0.72, bp: 0.034, toe: 1.14, green: 1.10, sat: 0.80, cool: 2.1, sh: 1.0, hi: 1.32, grain: 0.012, skin: 1 }
  };
  // warm: 노출 날림 모드만 살짝 따뜻하게 (블로그 감성)
  var PRESETS = {
    auto:  { gain: 1.00, glow: 0.00, thr: 0.80, warm: 0, forceDark: 0 },
    dark:  { gain: 1.06, glow: 0.10, thr: 0.74, warm: 0, forceDark: 1 },
    blown: { gain: 1.30, glow: 0.20, thr: 0.64, warm: 1, forceDark: 0 }
  };

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  function darkness(avgLum, preset) {
    // 자동 판단은 화면 깜빡임 원인 → 저조도 모드를 골랐을 때만 적용
    return PRESETS[preset].forceDark ? 1 : 0;
  }

  // 화면에서 쓰는 레이어 크기 결정값
  function layerInfo(profile, preset, dark) {
    var D = PROFILES[profile], S = PRESETS[preset];
    return {
      soft: D.soft - 0.12 * dark,          // 줄였다 키우는 비율 (작을수록 몽글)
      mix: Math.min(0.6, D.mix + 0.18 * dark),
      glowA: S.glow,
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
      if (D.hi && x > 0.74) x = 0.74 + (x - 0.74) * D.hi;  // 셀카: 좁은 표현 폭 → 밝은 곳이 쉽게 날아감
      if (x > D.sh && gain < 1.2) {                     // 밝은 곳은 부드럽게 (쨍함↓), 날림 모드는 그대로 하얗게
        var r = 1 - D.sh, t = Math.min(1, (x - D.sh) / r);
        x = x - 0.12 * t * t * r;
      }
      lut[i] = x > 1 ? 1 : x;
    }
    var L = layerInfo(profile, preset, dark);
    return {
      lut: lut,
      sat: D.sat - 0.12 * dark,
      warmR: 1 - 0.012 * D.cool + 0.03 * S.warm,
      warmB: 1 + 0.018 * D.cool - 0.04 * S.warm,
      warmHi: S.warm > 0,
      grain: (D.grain || 0.004) + 0.012 * dark,
      // 초록: 노랑 쪽으로 밀지 않고 살짝 흐리게(회색 쪽)만
      gR: 0.04 * D.green, gG: 0.10 * D.green,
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
