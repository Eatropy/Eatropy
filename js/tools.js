/* Eatropy Tools — 記事で導いた式をそのまま使う計算機
   低温調理(板の熱伝導)、ゆで卵(球の熱伝導)、電子レンジ(必要な熱量 ÷ 出力) */
(function () {
  "use strict";

  var LANG = document.documentElement.lang === "en" ? "en" : "ja";

  /* ---------- 物理モデル ---------- */

  // 厚さ 2L の板、表面を一定温度に保ったときの中心の無次元温度差 θ/θ0
  function slabCenter(t, L, a) {
    if (t <= 0) return 1;
    var s = 0;
    for (var n = 0; n < 200; n++) {
      var k = 2 * n + 1;
      s += (4 / Math.PI) * (n % 2 ? -1 : 1) / k * Math.exp(-k * k * Math.PI * Math.PI * a * t / (4 * L * L));
    }
    return Math.min(1, Math.max(0, s));
  }

  // 半径 R の球、表面を一定温度に保ったときの中心の θ/θ0
  function sphereCenter(t, R, a) {
    if (t <= 0) return 1;
    var s = 0;
    for (var n = 1; n < 400; n++) {
      s += 2 * (n % 2 ? 1 : -1) * Math.exp(-n * n * Math.PI * Math.PI * a * t / (R * R));
    }
    return Math.min(1, Math.max(0, s));
  }

  // f(t) が target まで下がる時刻を二分法で求める(f は単調減少)
  function solveTime(f, target) {
    var lo = 0.001, hi = 3600 * 48;
    if (f(hi) > target) return Infinity;
    for (var i = 0; i < 80; i++) {
      var m = (lo + hi) / 2;
      if (f(m) > target) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }

  // 標高(m)から水の沸点(℃):標準大気の気圧とクラウジウス=クラペイロンの式
  function boilingPoint(h) {
    var p = 1013.25 * Math.pow(1 - 2.25577e-5 * h, 5.25588);
    return 1 / (1 / 373.15 - (8.314 / 40700) * Math.log(p / 1013.25)) - 273.15;
  }

  var ALPHA_MEAT = 1.4e-7;   // 肉・水に近い食品の熱拡散率 (m²/s)
  var ALPHA_EGG = 1.73e-7;   // 卵の実効値(だ円形の効果を含めて合わせた値)
  var EGG_DENSITY = 1.038;   // g/cm³
  var MW_EFFICIENCY = 0.7;   // 表示出力のうち食品に吸われる割合の目安
  var MW_DEPTH = 0.015;      // マイクロ波が直接温める深さの目安 (m)

  /* ---------- 文言 ---------- */

  var T = {
    ja: {
      deg: "℃",
      approx: "約 ",
      h: " 時間 ", min: " 分", s: " 秒", minSep: " 分 ",
      never: "この条件では届きません",
      svReach: function (Tb) { return "中心が " + fmtNum(Tb - 0.5) + "℃ に届くまで"; },
      svHold: "63℃ で30分保つと、合計",
      svLow: "63℃ 未満では、殺菌に必要な時間が温度によって大きく変わるため、中心が届くまでの時間だけを示しています。鶏肉や豚肉は63℃以上をおすすめします。",
      svTau: function (tau) { return "時定数 τ = " + fmtDur(tau, true) + "(温度差が約1/3に縮む時間)"; },
      eggBp: function (bp) { return "お湯の温度(この標高での沸点):" + fmtNum(bp) + "℃"; },
      eggStates: [
        { tc: 35, name: "とろとろ", desc: "黄身はまだ液体" },
        { tc: 55, name: "半熟", desc: "黄身の外側だけ固まる" },
        { tc: 67, name: "固め", desc: "黄身の中心がねっとり" },
        { tc: 77, name: "固ゆで", desc: "黄身まで全部固まる" }
      ],
      eggHead: ["仕上がり", "黄身の中心", "茹で時間"],
      mwHead: "加熱時間",
      mwEnergy: function (kj) { return "必要な熱量 " + fmtNum(kj) + " kJ"; },
      mwStandNone: "置く時間はほとんど要りません。途中で一度混ぜれば十分です。",
      mwStand: function (d) { return "温めたあと " + d + "ほど置くと、中まで熱が回ります。"; },
      mwStandLong: "中心まで熱が回るのに10分以上かかります。平たく広げるか、小分けにするのがおすすめです。",
      mwFrozen: "冷凍のものは、途中で一度裏返すか混ぜてください。",
      chartT: "分", chartCenter: "中心温度", chartBath: "湯温"
    },
    en: {
      deg: "°C",
      approx: "about ",
      h: " h ", min: " min", s: " s", minSep: " min ",
      never: "Never reached under these conditions",
      svReach: function (Tb) { return "Time for the center to reach " + fmtNum(Tb - 0.5) + "°C"; },
      svHold: "Including a 30-minute hold at 63°C",
      svLow: "Below 63°C, the time needed for pasteurization varies a lot with temperature, so only the time for the center to come up is shown. For chicken and pork, 63°C or above is recommended.",
      svTau: function (tau) { return "Time constant τ = " + fmtDur(tau, true) + " (time for the temperature gap to shrink to about 1/3)"; },
      eggBp: function (bp) { return "Water temperature (boiling point at this altitude): " + fmtNum(bp) + "°C"; },
      eggStates: [
        { tc: 35, name: "Runny", desc: "yolk still liquid" },
        { tc: 55, name: "Soft", desc: "only the outer yolk set" },
        { tc: 67, name: "Jammy", desc: "yolk center thick and fudgy" },
        { tc: 77, name: "Hard", desc: "yolk set all the way through" }
      ],
      eggHead: ["Result", "Yolk center", "Boiling time"],
      mwHead: "Heating time",
      mwEnergy: function (kj) { return "Heat needed: " + fmtNum(kj) + " kJ"; },
      mwStandNone: "No standing time needed. Stirring once halfway through is enough.",
      mwStand: function (d) { return "Let it stand for " + d + " afterward so the heat reaches the middle."; },
      mwStandLong: "Heat would take more than 10 minutes to reach the middle. Spread it out flat or split it into smaller portions.",
      mwFrozen: "For frozen food, turn it over or stir it once halfway through.",
      chartT: "min", chartCenter: "center", chartBath: "water"
    }
  }[LANG];

  function fmtNum(x) {
    return (Math.round(x * 10) / 10).toString();
  }

  // 秒 → 読みやすい時間。short = true なら秒単位まで出す(10秒刻み)
  function fmtDur(sec, short) {
    if (!isFinite(sec)) return T.never;
    if (short || sec < 600) {
      var r = Math.round(sec / 10) * 10;
      var m = Math.floor(r / 60), s = r % 60;
      if (m === 0) return s + T.s;
      return m + (s ? T.minSep + s + T.s : T.min);
    }
    var total = Math.round(sec / 60);
    var hh = Math.floor(total / 60), mm = total % 60;
    if (hh === 0) return mm + T.min;
    return (hh + T.h + (mm ? mm + T.min : "")).trim();
  }

  function val(form, name) {
    var el = form.elements[name];
    return parseFloat(el.value);
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* ---------- グラフ(中心温度の時間変化) ---------- */

  function chart(el, f, tEnd, Tlow, Thigh, marks, bathLabel) {
    var W = 600, H = 220, x0 = 52, x1 = 580, y0 = 186, y1 = 16;
    var X = function (t) { return x0 + (x1 - x0) * t / tEnd; };
    var Y = function (v) { return y0 - (y0 - y1) * (v - Tlow) / (Thigh - Tlow); };
    var pts = [];
    for (var i = 0; i <= 120; i++) {
      var t = tEnd * i / 120;
      pts.push(X(t).toFixed(1) + "," + Y(f(t)).toFixed(1));
    }
    var stepMin = niceStep(tEnd / 60);
    var g = [];
    g.push('<svg viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg" role="img">');
    g.push('<line x1="' + x0 + '" y1="' + y0 + '" x2="' + x1 + '" y2="' + y0 + '" style="stroke:var(--color-line)" stroke-width="1.5"/>');
    g.push('<line x1="' + x0 + '" y1="' + y1 + '" x2="' + x0 + '" y2="' + y0 + '" style="stroke:var(--color-line)" stroke-width="1.5"/>');
    for (var m = 0; m * 60 <= tEnd + 1; m += stepMin) {
      var xx = X(m * 60);
      g.push('<line x1="' + xx.toFixed(1) + '" y1="' + y0 + '" x2="' + xx.toFixed(1) + '" y2="' + (y0 + 5) + '" style="stroke:var(--color-line)" stroke-width="1.5"/>');
      g.push(text(xx, y0 + 19, String(m), "middle"));
    }
    g.push(text(x1, y0 + 33, T.chartT, "end"));
    [Tlow, Thigh].forEach(function (v) { g.push(text(x0 - 8, Y(v) + 4, Math.round(v) + T.deg, "end")); });
    g.push('<line x1="' + x0 + '" y1="' + Y(Thigh).toFixed(1) + '" x2="' + x1 + '" y2="' + Y(Thigh).toFixed(1) + '" style="stroke:var(--color-ink-soft)" stroke-width="1" stroke-dasharray="4 4"/>');
    g.push(text(x1, Y(Thigh) - 6, bathLabel, "end"));
    g.push('<polyline points="' + pts.join(" ") + '" fill="none" style="stroke:var(--color-accent)" stroke-width="2.5"/>');
    marks.forEach(function (mk) {
      if (!isFinite(mk.t) || mk.t > tEnd) return;
      var mx = X(mk.t), my = Y(mk.v);
      g.push('<line x1="' + mx.toFixed(1) + '" y1="' + my.toFixed(1) + '" x2="' + mx.toFixed(1) + '" y2="' + y0 + '" style="stroke:var(--color-ink-soft)" stroke-width="1" stroke-dasharray="2 4"/>');
      g.push('<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="3.5" style="fill:var(--color-ink)"/>');
      if (mk.label) g.push(text(mx - 6, my - 8, mk.label, "end", "ink"));
    });
    g.push("</svg>");
    el.innerHTML = g.join("");
  }

  function text(x, y, s, anchor, col) {
    return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" font-size="12" text-anchor="' + anchor + '" style="fill:var(--color-' + (col || "ink-soft") + ')">' + esc(s) + "</text>";
  }

  function niceStep(totalMin) {
    var steps = [1, 2, 5, 10, 15, 30, 60, 120];
    for (var i = 0; i < steps.length; i++) if (totalMin / steps[i] <= 8) return steps[i];
    return 240;
  }

  /* ---------- 低温調理 ---------- */

  function sousVide(form) {
    var thick = val(form, "thick"), Tb = val(form, "bath"), T0 = val(form, "start");
    var out = form.parentNode.querySelector(".tool-result");
    var chartEl = form.parentNode.querySelector(".tool-chart");
    if (!(thick > 0) || !(Tb > T0 + 1)) { out.innerHTML = ""; chartEl.innerHTML = ""; return; }
    var L = thick / 200; // 厚さの半分 (m)
    var f = function (t) { return slabCenter(t, L, ALPHA_MEAT); };
    var tReach = solveTime(f, 0.5 / (Tb - T0));
    var tau = 4 * L * L / (Math.PI * Math.PI * ALPHA_MEAT);
    var html = '<dl class="tool-figures"><div><dt>' + esc(T.svReach(Tb)) + "</dt><dd>" + T.approx + fmtDur(tReach) + "</dd></div>";
    if (Tb >= 63) {
      html += "<div><dt>" + esc(T.svHold) + "</dt><dd>" + T.approx + fmtDur(tReach + 1800) + "</dd></div>";
    }
    html += "</dl>";
    html += '<p class="tool-sub">' + esc(T.svTau(tau)) + "</p>";
    if (Tb < 63) html += '<p class="tool-sub">' + esc(T.svLow) + "</p>";
    out.innerHTML = html;
    chart(chartEl, function (t) { return Tb - (Tb - T0) * f(t); }, Math.max(tReach * 1.25, 600), Math.min(0, T0), Tb,
      [{ t: tReach, v: Tb - 0.5 }], T.chartBath + " " + Tb + T.deg);
  }

  /* ---------- ゆで卵 ---------- */

  function egg(form) {
    var mass = val(form, "size"), T0 = val(form, "start"), alt = val(form, "alt") || 0;
    var out = form.parentNode.querySelector(".tool-result");
    var chartEl = form.parentNode.querySelector(".tool-chart");
    alt = Math.max(0, Math.min(alt, 5000));
    var Tw = boilingPoint(alt);
    var R = Math.cbrt(3 * (mass / EGG_DENSITY) / (4 * Math.PI)) / 100; // 同じ体積の球の半径 (m)
    var f = function (t) { return sphereCenter(t, R, ALPHA_EGG); };
    var rows = [], marks = [], tMax = 0;
    T.eggStates.forEach(function (st) {
      var t = st.tc < Tw - 0.5 ? solveTime(f, (Tw - st.tc) / (Tw - T0)) : Infinity;
      if (isFinite(t)) tMax = Math.max(tMax, t);
      rows.push("<tr><th>" + esc(st.name) + '<span class="tool-note">' + esc(st.desc) + "</span></th><td>" + st.tc + T.deg + "</td><td>" + (isFinite(t) ? fmtDur(t, true) : esc(T.never)) + "</td></tr>");
      marks.push({ t: t, v: st.tc, label: st.name });
    });
    var html = '<table class="tool-table"><thead><tr><th>' + T.eggHead.join("</th><th>") + "</th></tr></thead><tbody>" + rows.join("") + "</tbody></table>";
    if (alt > 0) html += '<p class="tool-sub">' + esc(T.eggBp(Tw)) + "</p>";
    out.innerHTML = html;
    chart(chartEl, function (t) { return Tw - (Tw - T0) * f(t); }, Math.max(tMax * 1.15, 600), 0, Tw, marks, T.chartBath + " " + fmtNum(Tw) + T.deg);
  }

  /* ---------- 電子レンジ ---------- */

  function microwave(form) {
    var m = val(form, "mass"), w = val(form, "food"), T0 = val(form, "start"), Tt = val(form, "target"), P = val(form, "power"), thick = val(form, "thick");
    var out = form.parentNode.querySelector(".tool-result");
    if (!(m > 0) || !(P > 0)) { out.innerHTML = ""; return; }
    var c = 4.18 * w + 1.4 * (1 - w);        // 解けている状態の比熱 J/(g·K)
    var cFrozen = 2.1 * w + 1.4 * (1 - w);   // 凍っている状態の比熱
    var E = 0, Ts = T0;
    if (Ts < 0) { E += m * cFrozen * (0 - Ts) + m * w * 334; Ts = 0; }
    E += m * c * (Tt - Ts);
    var t = E / (P * MW_EFFICIENCY);
    var core = Math.max(0, thick / 200 - MW_DEPTH); // 直接温まらない芯の厚さの半分 (m)
    var stand = core > 0 ? 4 * core * core / (Math.PI * Math.PI * ALPHA_MEAT) : 0;
    var html = '<dl class="tool-figures"><div><dt>' + esc(T.mwHead) + " (" + P + " W)</dt><dd>" + T.approx + fmtDur(t, true) + "</dd></div></dl>";
    html += '<p class="tool-sub">' + esc(T.mwEnergy(E / 1000)) + "</p>";
    if (stand === 0) html += '<p class="tool-sub">' + esc(T.mwStandNone) + "</p>";
    else if (stand > 600) html += '<p class="tool-sub">' + esc(T.mwStandLong) + "</p>";
    else html += '<p class="tool-sub">' + esc(T.mwStand(Math.max(1, Math.round(stand / 60)) + T.min)) + "</p>";
    if (T0 < 0) html += '<p class="tool-sub">' + esc(T.mwFrozen) + "</p>";
    out.innerHTML = html;
  }

  /* ---------- 画面 ---------- */

  var HANDLERS = { "sous-vide": sousVide, egg: egg, microwave: microwave };

  window.EATROPY_TOOLS = {
    slabCenter: slabCenter, sphereCenter: sphereCenter, solveTime: solveTime,
    boilingPoint: boilingPoint, fmtDur: fmtDur
  };

  if (typeof document === "undefined" || !document.querySelectorAll) return;
  Array.prototype.forEach.call(document.querySelectorAll("form[data-tool]"), function (form) {
    var run = HANDLERS[form.getAttribute("data-tool")];
    if (!run) return;
    var go = function () { run(form); };
    form.addEventListener("input", go);
    form.addEventListener("change", go);
    form.addEventListener("submit", function (e) { e.preventDefault(); go(); });
    go();
  });
})();
