/* Module Neopreneur Matrix · E-Book reader
   Flipbook, zoom, text mode, search, bookmarks, print, offline. No dependencies. */
(() => {
  "use strict";

  /* ---------------- helpers ---------------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad = n => String(n).padStart(2, "0");
  const store = {
    get(k, d) { try { const v = localStorage.getItem("nm-" + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("nm-" + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };
  const easeInOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Lite mode for slower phones: fewer GPU-heavy effects (blur, drop shadows, fold highlights).
  const conn = navigator.connection || {};
  let LITE = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3 || !!conn.saveData;
  try { if (sessionStorage.getItem("nm-lite") === "1") LITE = true; } catch { /* ignore */ }
  function setLite(on) { LITE = on; document.documentElement.classList.toggle("lite", on); try { sessionStorage.setItem("nm-lite", on ? "1" : "0"); } catch { /* ignore */ } }
  if (LITE) document.documentElement.classList.add("lite");
  const isTouch = matchMedia("(hover: none)").matches;

  /* ---------------- state ---------------- */
  let N = 50, RATIO = 1.4142, PAGES = [];
  const S = {
    cur: 1,              // primary visible page (left page in spread, or the only page)
    spread: false,
    pw: 300, ph: 424,
    layout: store.get("layout", "auto"),
    z: 1, tx: 0, ty: 0, ox: 0, oy: 0,
    anim: null,          // running flip
    mode: "flip",
    sound: store.get("sound", true),
    bar: store.get("bar", false),
    marks: new Set(store.get("marks", [])),
    auto: null,
    imm: false,
  };

  const TOC = [
    { sec: "Introduction" },
    { n: "•", t: "Front Cover", p: 1 },
    { n: "•", t: "Kandungan: Slot 1", p: 2 },
    { n: "•", t: "Kandungan: Slot 2", p: 3 },
    { n: "•", t: "Berkenalan dengan Penceramah", p: 4 },
    { sec: "Slot 1 · Entrepreneurship" },
    { n: "01", t: "Kenali Dunia Keusahawanan", p: 5 },
    { n: "02", t: "Dari Idea ke Realiti", p: 11 },
    { n: "03", t: "Digital Business: Dunia Tanpa Sempadan", p: 15 },
    { n: "04", t: "Kepakaran ke Pendapatan", p: 21 },
    { n: "05", t: "Rumusan: Asas Keusahawanan", p: 26 },
    { sec: "Slot 2 · Effective Branding" },
    { n: "06", t: "Efektif Branding", p: 27 },
    { n: "›", t: "Mengenali Identiti Jenama", p: 28, sub: 1 },
    { n: "›", t: "Elemen Asas Identiti Jenama", p: 29, sub: 1 },
    { n: "›", t: "Langkah Membina Identiti Jenama", p: 30, sub: 1 },
    { n: "›", t: "Nama, Warna & Tulisan Jenama", p: 31, sub: 1 },
    { n: "›", t: "Panduan Menghasilkan Logo di Canva", p: 34, sub: 1 },
    { n: "›", t: "Fungsi & Kata Kunci Canva", p: 42, sub: 1 },
    { n: "›", t: "Tips & Senarai Semak", p: 45, sub: 1 },
    { sec: "Closing" },
    { n: "★", t: "Aktiviti: Bina Jenama Anda", p: 47 },
    { n: "•", t: "Penutup", p: 48 },
    { n: "•", t: "Nota Saya", p: 49 },
    { n: "•", t: "Terima Kasih", p: 50 },
  ];

  /* ---------------- elements ---------------- */
  const app = $("#app"), stage = $("#stage"), viewport = $("#viewport"), zoomer = $("#zoomer"), book = $("#book");
  const slotL = $("#slotL"), slotR = $("#slotR"), flipper = $("#flipper"), cast = $("#cast");
  const fFront = $(".front", flipper), fBack = $(".back", flipper);
  const spine = $(".spine", book);
  const scrub = $("#scrub"), scrubTip = $("#scrubTip");

  /* ---------------- image sources ---------------- */
  let FMT = "webp"; // switched to "jpg" on browsers without WebP (iOS 13 and older)
  const src = (n, q) => FMT === "webp" ? `pages/${q}/${pad(n)}.webp` : `pages/${q === "th" ? "thj" : "mdj"}/${pad(n)}.jpg`;
  let noHD = false;
  const wantHD = () => !noHD && S.pw * S.z * (window.devicePixelRatio || 1) > 1150;
  const loaded = new Set();
  function preload(n, q = "md") {
    if (n < 1 || n > N) return;
    const k = q + n; if (loaded.has(k)) return; loaded.add(k);
    const i = new Image(); i.decoding = "async"; i.src = src(n, q);
  }
  function preloadAround(p) {
    const q = wantHD() ? "hd" : "md";
    for (let d = -2; d <= 4; d++) preload(p + d, q);
    if (q === "hd") for (let d = -2; d <= 5; d++) preload(p + d, "md");
  }
  function setImg(el, n, paper = false) {
    const img = el.querySelector("img");
    el.classList.toggle("empty", !n && !paper);
    el.classList.toggle("paper", !!paper);
    if (!n) { img.removeAttribute("src"); img.alt = ""; return; }
    const q = wantHD() ? "hd" : "md";
    const s = src(n, q);
    if (img.getAttribute("src") !== s) {
      // keep md visible while hd decodes
      if (q === "hd" && img.getAttribute("src") === src(n, "md")) {
        const hi = new Image(); hi.src = s;
        hi.decode().then(() => { if (img.dataset.n == n) img.src = s; }).catch(() => { noHD = true; });
      } else img.src = s;
    }
    img.onerror = () => { if (img.getAttribute("src") !== src(n, "md")) { noHD = true; img.src = src(n, "md"); } };
    img.dataset.n = n;
    img.alt = `Page ${n}: ${title(n)}`;
  }
  const title = n => (PAGES[n - 1] && PAGES[n - 1].title) || `Page ${n}`;

  /* ---------------- spread logic ---------------- */
  function view(p) { // -> [left, right] page numbers (0 = none)
    if (!S.spread) return [0, p];
    if (p <= 1) return [0, 1];
    const l = p % 2 === 0 ? p : p - 1;
    return [l, l + 1 <= N ? l + 1 : 0];
  }
  const primary = p => { const [l, r] = view(p); return l || r; };
  const nextOf = p => { const [l, r] = view(p); const last = r || l; return last < N ? last + 1 : 0; };
  const prevOf = p => { const [l, r] = view(p); const first = l || r; return first > 1 ? primary(first - 1) : 0; };

  /* ---------------- layout ---------------- */
  // Foldables / dual-screen (Viewport Segments API): put the spine on the hinge
  function screenSegments() {
    const vs = window.viewport && window.viewport.segments;
    if (!vs || vs.length !== 2) return null;
    const r = stage.getBoundingClientRect(), a = vs[0], b = vs[1];
    if (Math.abs(a.y - b.y) < 2) return { kind: "side", hinge: (a.x + a.width + b.x) / 2 - r.left, segW: Math.min(a.width, b.width) };
    return { kind: "stack", topH: a.y + a.height - r.top };
  }

  function computeLayout() {
    let W = stage.clientWidth, H = stage.clientHeight;
    const seg = screenSegments();
    if (seg && seg.kind === "stack") H = Math.max(200, Math.min(H, seg.topH)); // laptop posture: book on the upper screen
    const padX = S.imm ? (W < 700 ? 4 : 64) : (W < 700 ? 10 : 90), padY = S.imm ? (W < 700 ? 6 : 10) : (H < 420 ? 6 : W < 700 ? 12 : 26);
    // room for the floating page badge (and the host's corner badge on phones)
    const badge = S.imm ? (W < 700 ? 40 : 0) : S.bar ? 0 : H < 420 ? 0 : (W < 700 ? 58 : 26);
    const aw = Math.max(100, W - padX * 2), ah = Math.max(100, H - padY * 2 - badge);
    let spread;
    if (seg && seg.kind === "side") spread = true; // dual-screen book posture: one page per screen
    else if (S.layout === "single") spread = false;
    else if (S.layout === "double") spread = true;
    else spread = (seg && seg.kind === "side") || (W >= 760 && W / H > 1.08 && Math.min(aw / 2, ah / RATIO) >= 230);
    const pw = spread ? Math.min(aw / 2, ah / RATIO) : Math.min(aw, ah / RATIO);
    S.spread = spread;
    S.pw = Math.floor(pw); S.ph = Math.floor(pw * RATIO);
    const bw = spread ? S.pw * 2 : S.pw;
    S.ox = Math.round((W - bw) / 2); S.oy = Math.round((H - badge - S.ph) / 2);
    if (seg && seg.kind === "side" && spread) { // book posture: each page on its own screen
      const p2 = Math.floor(Math.min(seg.segW - 12, ah / RATIO));
      S.pw = p2; S.ph = Math.floor(p2 * RATIO);
      S.ox = Math.round(seg.hinge - S.pw); S.oy = Math.round((H - badge - S.ph) / 2);
    }
    const bwF = spread ? S.pw * 2 : S.pw;
    Object.assign(zoomer.style, { position: "absolute", left: S.ox + "px", top: S.oy + "px", width: bwF + "px", height: S.ph + "px" });
    Object.assign(book.style, { width: bwF + "px", height: S.ph + "px" });
    for (const el of [slotL, slotR, flipper]) { el.style.width = S.pw + "px"; el.style.height = S.ph + "px"; }
    slotR.style.left = (spread ? S.pw : 0) + "px";
    slotL.style.display = spread ? "" : "none";
    spine.style.left = (S.pw - 1) + "px";
    cast.style.width = S.pw + "px";
    book.classList.toggle("single", !spread);
    book.style.perspective = (spread ? S.pw * 4.2 : S.pw * 3.2) + "px";
    S.cur = primary(S.cur);
    resetZoom(false);
    render();
  }

  function bookShift(p) {
    if (!S.spread) return 0;
    const [l, r] = view(p);
    if (!l) return -S.pw / 2;
    if (!r) return S.pw / 2;
    return 0;
  }

  function render() {
    const [l, r] = view(S.cur);
    setImg(slotL, l); setImg(slotR, r);
    book.classList.toggle("cover-only", !l || !r);
    book.style.transform = `translateX(${bookShift(S.cur)}px)`;
    updateUI();
    preloadAround(S.cur);
  }

  /* ---------------- realistic page curl ----------------
     The turning page folds along the perpendicular bisector of its corner C and the
     pointer M (classic paper-fold geometry). The part beyond the fold is reflected over the
     fold line and shows the back of the sheet (the next page), with shadows along the fold.
     Geometry is computed in a "frame" where the spine is x=0 and the outer edge is x=w. */
  const curl = document.createElement("div"); curl.className = "curl"; curl.setAttribute("aria-hidden", "true");
  curl.innerHTML = '<div class="c-under"></div><div class="c-front"><img alt="" draggable="false"><i class="c-sh"></i></div>' +
    '<div class="c-flapwrap"><div class="c-flap"><img alt="" draggable="false"><i class="c-sh"></i></div></div>';
  book.appendChild(curl);
  const cUnder = $(".c-under", curl), cFront = $(".c-front", curl), cFrontSh = $(".c-front .c-sh", curl);
  const cWrap = $(".c-flapwrap", curl), cFlap = $(".c-flap", curl), cFlapSh = $(".c-flap .c-sh", curl);

  const V = (x, y) => ({ x, y });
  const sub = (a, b) => V(a.x - b.x, a.y - b.y);
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  const len = a => Math.hypot(a.x, a.y);

  function clipHalf(poly, F, n, keepPos) { // Sutherland–Hodgman against one line
    const f = p => dot(sub(p, F), n) * (keepPos ? 1 : -1);
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push(V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)); }
    }
    return out;
  }
  const setClip = (el, v) => { el.style.webkitClipPath = v; el.style.clipPath = v; };
  const polyCSS = pts => pts.length < 3 ? "polygon(0 0, 0 0, 0 0)" : "polygon(" + pts.map(p => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(",") + ")";

  // linear-gradient across a w×h box, starting at the fold point P going in unit direction u
  function foldGradient(w, h, P, u, stops) {
    const a = Math.atan2(u.x, -u.y) * 180 / Math.PI;
    const L = Math.abs(w * u.x) + Math.abs(h * u.y);
    const s0 = (P.x - (w / 2 - u.x * L / 2)) * u.x + (P.y - (h / 2 - u.y * L / 2)) * u.y;
    return `linear-gradient(${a.toFixed(2)}deg, transparent ${s0.toFixed(1)}px, ` +
      stops.map(([off, c]) => `${c} ${(s0 + off).toFixed(1)}px`).join(", ") + ")";
  }

  function constrainM(M, C, w, h) {
    const Sp = V(0, C.y), Tp = V(0, C.y === 0 ? h : 0), diag = Math.hypot(w, h);
    let d = sub(M, Sp), l = len(d);
    if (l > w) M = V(Sp.x + d.x * w / l, Sp.y + d.y * w / l);
    d = sub(M, Tp); l = len(d);
    if (l > diag) M = V(Tp.x + d.x * diag / l, Tp.y + d.y * diag / l);
    return M;
  }

  function setupCurl(A) {
    const w = S.pw, h = S.ph;
    A.w = w; A.h = h;
    A.C = V(w, A.corner === "t" ? 0 : h);
    A.flat = A.C; A.turned = V(-w, A.C.y);
    A.P0 = A.rev ? A.turned : A.flat; A.P1 = A.rev ? A.flat : A.turned;
    A.M = A.P0;
    A.slotLeft = S.spread && A.side === "r" ? w : 0;
    for (const el of [cUnder, cFront, cWrap, cFlap]) { el.style.width = w + "px"; el.style.height = h + "px"; }
    for (const el of [cUnder, cFront, cWrap]) el.style.left = A.slotLeft + "px";
    curl.classList.add("on");
  }
  const toLocal = (A, p) => A.side === "l" ? V(A.w - p.x, p.y) : p;
  const dirLocal = (A, u) => A.side === "l" ? V(-u.x, u.y) : u;

  function drawCurl() {
    const A = S.anim; if (!A) return;
    const { w, h, C } = A;
    const M = A.M = constrainM(A.M, C, w, h);
    const rect = [V(0, 0), V(w, 0), V(w, h), V(0, h)];
    const d = sub(M, C), dist = len(d);
    if (dist < 0.5) { // flat: nothing folded yet
      setClip(cFront, "none"); setClip(cFlap, polyCSS([]));
      cFrontSh.style.background = cFlapSh.style.background = cUnder.style.background = "none";
      return;
    }
    const n = V(d.x / dist, d.y / dist), F = V((C.x + M.x) / 2, (C.y + M.y) / 2);
    const keep = clipHalf(rect, F, n, true), fold = clipHalf(rect, F, n, false);
    setClip(cFront, polyCSS(keep.map(p => toLocal(A, p))));

    // back of the sheet: image point q sits at R_fold(Mirror(q)) — a pure rotation, no mirroring
    const Mx = p => V(w - p.x, p.y);
    const refl = p => { const k = 2 * dot(sub(p, F), n); return V(p.x - k * n.x, p.y - k * n.y); };
    const qToFrame = q => Mx(A.side === "l" ? V(w - q.x, q.y) : q);   // image coords -> frame point on the front
    const T = q => toLocal(A, refl(qToFrame(q)));
    const o = T(V(0, 0)), ex = sub(T(V(1, 0)), o), ey = sub(T(V(0, 1)), o);
    cFlap.style.transform = `matrix(${ex.x},${ex.y},${ey.x},${ey.y},${o.x},${o.y})`;
    const frameToQ = p => { const m = Mx(p); return A.side === "l" ? V(w - m.x, m.y) : m; };
    setClip(cFlap, polyCSS(fold.map(frameToQ)));

    // shadows / highlights
    const depth = dist / 2; // fold line to corner
    const k = clamp(depth / (0.18 * w), 0, 1) * clamp((w * 1.02 - depth) / (0.22 * w), 0, 1);
    const Fl = toLocal(A, F);
    const toSpine = dirLocal(A, n), toCorner = dirLocal(A, V(-n.x, -n.y));
    if (LITE) {
      cFrontSh.style.background = cFlapSh.style.background = "none";
      cUnder.style.background = foldGradient(w, h, Fl, toCorner, [[0, `rgba(0,0,0,${(.4 * k).toFixed(3)})`], [Math.min(120, depth * .7 + 8), "rgba(0,0,0,0)"]]);
      return;
    }
    cFrontSh.style.background = foldGradient(w, h, Fl, toSpine, [[0, `rgba(0,0,0,${(.2 * k).toFixed(3)})`], [Math.min(70, depth * .7), "rgba(0,0,0,0)"]]);
    cUnder.style.background = foldGradient(w, h, Fl, toCorner, [[0, `rgba(0,0,0,${(.5 * k).toFixed(3)})`], [Math.min(170, depth * .9 + 8), "rgba(0,0,0,0)"]]);
    const qF = frameToQ(F), q2 = frameToQ(V(F.x - n.x * 10, F.y - n.y * 10));
    let u = sub(q2, qF); const ul = len(u) || 1; u = V(u.x / ul, u.y / ul);
    cFlapSh.style.background = foldGradient(w, h, qF, u, [
      [0, `rgba(0,0,0,${(.32 * k).toFixed(3)})`], [depth * .1, `rgba(0,0,0,${(.08 * k).toFixed(3)})`],
      [depth * .32, `rgba(255,255,255,${(.22 * k).toFixed(3)})`], [depth * .6, "rgba(255,255,255,0)"],
      [depth * 1.05, `rgba(0,0,0,${(.1 * k).toFixed(3)})`]]);
  }

  function flipTo(target, opts = {}) {
    if (!target || target < 1 || target > N) return false;
    target = primary(target);
    if (S.anim) finishAnim();
    if (target === S.cur) return false;
    if (S.z > 1.01) resetZoom(true);
    const fwd = target > S.cur;
    const [cl, cr] = view(S.cur), [tl, tr] = view(target);
    const A = { fwd, from: S.cur, to: target, peek: !!opts.peek, corner: opts.corner || "b" };
    if (S.spread) {
      A.side = fwd ? "r" : "l"; A.rev = false;
      if (fwd) { setImg(slotR, tr); setImg(cFront, cr); setImg(cFlap, tl); }
      else { setImg(slotL, tl); setImg(cFront, cl); setImg(cFlap, tr); }
      if (!opts.peek) book.style.transform = `translateX(${bookShift(target)}px)`;
      A.dur = 900;
    } else {
      A.side = "r";
      if (fwd) { A.rev = false; setImg(slotR, tr); setImg(cFront, cr); }
      else { A.rev = true; setImg(cFront, tr); } // previous page comes back from the left over the current one
      setImg(cFlap, fwd ? tr : cr); // back of the turning sheet shows the page it reveals, like a printed book
      A.dur = 760;
    }
    if (LITE) A.dur *= .8;
    if (reduceMotion) A.dur = 1;
    S.anim = A;
    setupCurl(A);
    drawCurl();
    if (!opts.drag && !opts.peek) runAnim(1);
    if (!A.peek) { S.cur = target; updateUI(); }
    if (!opts.drag && !opts.peek) playFlip();
    hideHint();
    return true;
  }

  // progress 0..1 of the current fold (0 = start state, 1 = target state)
  function curlProgress(A) { const p = (A.C.x - A.M.x) / (2 * A.w); return clamp(A.rev ? 1 - p : p, 0, 1); }

  function runAnim(goal, speed = 1) {
    const A = S.anim; if (!A) return;
    A.goal = goal;
    if (A.peek && goal === 1) { A.peek = false; S.cur = A.to; updateUI(); book.style.transform = `translateX(${bookShift(A.to)}px)`; }
    const M0 = A.M, M1 = goal === 1 ? A.P1 : A.P0;
    const span = Math.abs(M1.x - M0.x) / (2 * A.w);
    const dur = Math.max(170, A.dur * Math.max(span, .15) / speed);
    const lift = (A.corner === "t" ? 1 : -1) * A.h * 0.13 * span;
    const start = performance.now();
    cancelAnimationFrame(A.raf);
    let last = start, slow = 0, frames = 0;
    const step = now => {
      frames++; if (now - last > 34) slow++; last = now;
      if (!LITE && frames > 12 && slow / frames > .35) setLite(true); // device can't keep up: drop heavy effects
      const kk = clamp((now - start) / dur, 0, 1), e = span > .9 ? easeInOut(kk) : easeOut(kk);
      A.M = V(M0.x + (M1.x - M0.x) * e, M0.y + (M1.y - M0.y) * e + lift * Math.sin(Math.PI * e));
      drawCurl();
      if (kk < 1) A.raf = requestAnimationFrame(step);
      else endAnim();
    };
    A.raf = requestAnimationFrame(step);
  }

  function endAnim() {
    const A = S.anim; if (!A) return;
    cancelAnimationFrame(A.raf);
    S.anim = null;
    if (A.goal === 0 && !A.peek) S.cur = A.from; // cancelled drag
    curl.classList.remove("on");
    render();
  }
  function finishAnim() { const A = S.anim; if (!A) return; if (A.goal === undefined) A.goal = A.peek ? 0 : 1; endAnim(); }

  // pointer (client coords) -> frame coords of the current anim
  function clientToFrame(A, cx, cy) {
    const r = book.getBoundingClientRect(), sc = r.height / S.ph || 1;
    const lx = (cx - r.left) / sc - A.slotLeft, ly = (cy - r.top) / sc;
    return A.side === "l" ? V(A.w - lx, ly) : V(lx, ly);
  }

  const next = () => { const n = nextOf(S.cur); n ? flipTo(n) : bump(1); };
  const prev = () => { const p = prevOf(S.cur); p ? flipTo(p) : bump(-1); };
  function bump(dir) { // edge feedback
    book.animate([{ translate: "0" }, { translate: `${-dir * 14}px` }, { translate: "0" }], { duration: 320, easing: "ease-out" });
  }

  /* ---------------- flip sound (WebAudio, no file) ---------------- */
  let actx;
  function playFlip() {
    if (!S.sound || reduceMotion) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      const dur = .32, sr = actx.sampleRate, buf = actx.createBuffer(1, sr * dur, sr), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) { const x = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.pow(Math.sin(Math.PI * Math.pow(x, .6)), 2) * (1 - x * .4); }
      const s = actx.createBufferSource(); s.buffer = buf;
      const bp = actx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = .6;
      const g = actx.createGain(); g.gain.value = .16;
      s.connect(bp).connect(g).connect(actx.destination); s.start();
    } catch { /* audio unavailable */ }
  }

  /* ---------------- zoom & pan ---------------- */
  function applyZoom(animate) {
    zoomer.classList.toggle("anim", !!animate);
    zoomer.style.transform = `translate(${S.tx}px, ${S.ty}px) scale(${S.z})`;
    app.classList.toggle("zoomed", S.z > 1.01);
    $("#zoomLvl").textContent = Math.round(S.z * 100) + "%";
    clearTimeout(applyZoom.t);
    applyZoom.t = setTimeout(() => { if (!S.anim) render(); }, 260); // swap to HD when needed
  }
  function clampPan() {
    const W = stage.clientWidth, H = stage.clientHeight;
    const bw = (S.spread ? S.pw * 2 : S.pw) * S.z, bh = S.ph * S.z;
    const fit = (pos, size, vsize) => size <= vsize ? (vsize - size) / 2 : clamp(pos, vsize - size, 0);
    // visible content box on screen (cover / back cover show only one half)
    const [l, r] = view(S.cur);
    let cl = S.ox + S.tx, cw = bw;
    if (S.spread && !l) { cl = S.ox + S.tx + (S.pw + bookShift(S.cur)) * S.z; cw = S.pw * S.z; }
    else if (S.spread && !r) { cl = S.ox + S.tx + bookShift(S.cur) * S.z; cw = S.pw * S.z; }
    S.tx += fit(cl, cw, W) - cl;
    const sy = S.oy + S.ty;
    S.ty += fit(sy, bh, H) - sy;
  }
  function zoomAt(z, px, py, animate = true) {
    z = clamp(z, 1, 4);
    if (px === undefined) { px = stage.clientWidth / 2; py = stage.clientHeight / 2; }
    // zoomer transform origin is its own top-left (S.ox, S.oy) in stage coords
    const ux = (px - S.ox - S.tx) / S.z, uy = (py - S.oy - S.ty) / S.z;
    S.z = z;
    S.tx = px - S.ox - z * ux; S.ty = py - S.oy - z * uy;
    if (z <= 1.001) { S.z = 1; S.tx = 0; S.ty = 0; } else clampPan();
    applyZoom(animate);
  }
  function resetZoom(animate = true) { S.z = 1; S.tx = 0; S.ty = 0; applyZoom(animate); }
  const zoomBy = f => zoomAt(S.z * f);

  /* ---------------- pointer gestures ---------------- */
  const ptrs = new Map();
  let G = null, lastTap = { t: 0, x: 0, y: 0 };
  stage.addEventListener("pointerdown", e => {
    if (e.target.closest(".nav, .hint, .exitfull, .badge")) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    stage.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stopAuto();
    if (ptrs.size === 2) { // pinch start
      if (G && G.type === "drag" && S.anim) runAnim(0);
      const [a, b] = [...ptrs.values()];
      const r = stage.getBoundingClientRect();
      G = { type: "pinch", d0: Math.hypot(a.x - b.x, a.y - b.y), z0: S.z, mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top, tx0: S.tx, ty0: S.ty };
      return;
    }
    G = { type: "pending", x0: e.clientX, y0: e.clientY, t0: performance.now(), tx0: S.tx, ty0: S.ty, samples: [{ x: e.clientX, t: performance.now() }] };
  });
  stage.addEventListener("pointermove", e => {
    if (!ptrs.has(e.pointerId)) { hoverPeek(e); return; }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!G) return;
    if (G.type === "pinch" && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const r = stage.getBoundingClientRect();
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      const z = clamp(G.z0 * d / G.d0, .85, 4.5);
      const ux = (G.mx - S.ox - G.tx0) / G.z0, uy = (G.my - S.oy - G.ty0) / G.z0;
      S.z = z; S.tx = mx - S.ox - z * ux; S.ty = my - S.oy - z * uy;
      zoomer.classList.remove("anim");
      zoomer.style.transform = `translate(${S.tx}px, ${S.ty}px) scale(${S.z})`;
      $("#zoomLvl").textContent = Math.round(S.z * 100) + "%";
      return;
    }
    const dx = e.clientX - G.x0, dy = e.clientY - G.y0;
    G.samples.push({ x: e.clientX, t: performance.now() }); if (G.samples.length > 6) G.samples.shift();
    if (G.type === "pending") {
      if (Math.hypot(dx, dy) < 8) return;
      if (S.z > 1.01) { G.type = "pan"; stage.classList.add("grabbing"); }
      else if (S.anim && S.anim.peek) {
        const A = S.anim; A.peek = false; S.cur = A.to; updateUI(); book.style.transform = `translateX(${bookShift(A.to)}px)`;
        G.type = "drag"; G.dir = A.fwd ? 1 : -1; G.M0 = A.M; G.f0 = clientToFrame(A, G.x0, G.y0);
      } else if (Math.abs(dx) > Math.abs(dy) * .8) {
        const target = dx < 0 ? nextOf(S.cur) : prevOf(S.cur);
        const br = book.getBoundingClientRect();
        const corner = (G.y0 - br.top) / (br.height || 1) < .5 ? "t" : "b";
        if (target && flipTo(target, { drag: true, corner })) {
          G.type = "drag"; G.dir = dx < 0 ? 1 : -1; G.M0 = S.anim.P0; G.f0 = clientToFrame(S.anim, G.x0, G.y0);
        } else { G.type = "edge"; }
      } else G.type = "none";
    }
    if (G.type === "pan") {
      S.tx = G.tx0 + dx; S.ty = G.ty0 + dy;
      clampPan();
      zoomer.classList.remove("anim");
      zoomer.style.transform = `translate(${S.tx}px, ${S.ty}px) scale(${S.z})`;
    } else if (G.type === "drag" && S.anim) {
      const A = S.anim, f = clientToFrame(A, e.clientX, e.clientY);
      A.M = V(G.M0.x + (f.x - G.f0.x) * 1.15, G.M0.y + (f.y - G.f0.y) * 1.15);
      drawCurl();
    } else if (G.type === "edge") {
      book.style.translate = `${dx * .15}px`;
    }
  });
  const endPtr = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    stage.classList.remove("grabbing");
    if (!G) return;
    if (G.type === "pinch") {
      if (ptrs.size < 2) {
        if (S.z < 1.05) resetZoom(true); else { clampPan(); applyZoom(true); }
        G = ptrs.size === 1 ? null : null;
      }
      return;
    }
    const dx = e.clientX - G.x0, dy = e.clientY - G.y0, dt = performance.now() - G.t0;
    if (G.type === "drag" && S.anim) {
      const s = G.samples, a = s[0], b = s[s.length - 1];
      const v = (b.x - a.x) / Math.max(1, b.t - a.t); // px/ms
      const fling = -G.dir * v > .35;
      const back = -G.dir * v < -.35;
      const done = !back && (curlProgress(S.anim) > .3 || fling);
      if (done) playFlip();
      runAnim(done ? 1 : 0, fling ? 1.6 : 1);
    } else if (G.type === "edge") {
      book.style.translate = "";
      bump(dx < 0 ? 1 : -1);
    } else if (G.type === "pan") {
      // nothing
    } else if (G.type === "pending" && dt < 350 && Math.hypot(dx, dy) < 10) {
      handleTap(e);
    }
    G = null;
  };
  stage.addEventListener("pointerup", endPtr);
  stage.addEventListener("pointerleave", e => { if (e.pointerType === "mouse" && S.anim && S.anim.peek && !S.anim.leaving) { S.anim.leaving = true; runAnim(0); } });

  // desktop: hovering near an outer page corner lifts it a little (like reaching for the page)
  function hoverPeek(e) {
    if (e.pointerType !== "mouse" || S.z > 1.01 || S.mode !== "flip" || G) return;
    const br = book.getBoundingClientRect(), sc = br.height / S.ph || 1;
    const bx = (e.clientX - br.left) / sc, by = (e.clientY - br.top) / sc;
    const bw = S.spread ? S.pw * 2 : S.pw, zone = Math.max(46, S.pw * 0.15);
    const nearY = by > -10 && by < S.ph + 10 && (by < zone || by > S.ph - zone);
    const [l, r] = view(S.cur);
    let want = null;
    if (nearY && bx > bw - zone && bx < bw + 14 && r && nextOf(S.cur)) want = { dir: 1, corner: by < S.ph / 2 ? "t" : "b" };
    else if (nearY && S.spread && bx < zone && bx > -14 && l && prevOf(S.cur)) want = { dir: -1, corner: by < S.ph / 2 ? "t" : "b" };
    const A = S.anim;
    if (A && A.peek && !A.leaving) {
      if (!want || (want.dir === 1) !== A.fwd || want.corner !== A.corner) { A.leaving = true; runAnim(0); return; }
      const f = clientToFrame(A, e.clientX, e.clientY);
      A.M = V(Math.min(f.x, A.w - 6), A.corner === "t" ? Math.max(f.y, 6) : Math.min(f.y, A.h - 6));
      drawCurl();
    } else if (!A && want) {
      flipTo(want.dir === 1 ? nextOf(S.cur) : prevOf(S.cur), { peek: true, corner: want.corner });
      if (S.anim) { S.anim.M = V(S.anim.w - 26, S.anim.corner === "t" ? 20 : S.anim.h - 20); drawCurl(); }
    }
  }
  stage.addEventListener("pointercancel", e => { if (G && G.type === "drag" && S.anim) runAnim(0); book.style.translate = ""; endPtr(e); });

  function handleTap(e) {
    if (S.anim && S.anim.peek) { playFlip(); runAnim(1); lastTap.t = 0; return; }
    const r = stage.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const now = performance.now();
    const isDouble = now - lastTap.t < 320 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30;
    if (isDouble) {
      clearTimeout(lastTap.timer);
      lastTap.t = 0;
      if (S.z > 1.01) resetZoom(true); else zoomAt(2.2, x, y, true);
      return;
    }
    lastTap = { t: now, x, y };
    showExit();
    const bx = S.ox + bookShift(S.cur), bw = S.spread ? S.pw * 2 : S.pw;
    const rel = (x - bx) / bw;
    // Two-page view: tapping a page focuses it (zooms so it reads like a single page);
    // tapping again returns to the two-page spread.
    const wideSingle = !S.spread && S.pw * 1.5 < r.width; // e.g. phone in landscape
    if (S.spread || wideSingle) {
      if (S.z > 1.01) { resetZoom(true); lastTap.t = 0; return; }
      if (rel >= 0 && rel <= 1) { focusPage(S.spread && rel < .5 ? "l" : "r"); lastTap.t = 0; return; }
    }
    if (S.z > 1.01) return;
    // edge taps flip immediately; centre taps wait for possible double-tap
    if (rel > .78 || x > r.width * .86) { next(); lastTap.t = 0; }
    else if (rel < .22 || x < r.width * .14) { prev(); lastTap.t = 0; }
  }

  let focusHinted = false;
  function focusPage(side) {
    const [l, r] = view(S.cur);
    if (side === "l" && !l) side = "r";
    if (side === "r" && !r) side = "l";
    const W = stage.clientWidth, H = stage.clientHeight;
    // fill the screen width with one page (capped so it stays comfortable to read)
    const z = clamp(Math.min((W * 0.94) / S.pw, 2.2), 1.2, 4);
    const px = (S.spread && side === "r" ? S.pw : 0) + bookShift(S.cur); // page left edge inside the zoomer
    S.z = z;
    S.tx = W / 2 - S.ox - z * (px + S.pw / 2);
    S.ty = 12 - S.oy; // start at the top of the page
    clampPan();
    applyZoom(true);
    if (!focusHinted) {
      focusHinted = true;
      toast(isTouch ? "Drag to read · tap again to zoom out" : "Scroll to read · click again to zoom out", 2600);
    }
  }

  // wheel / trackpad
  let wheelAcc = 0, wheelLock = 0;
  stage.addEventListener("wheel", e => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) { // pinch on trackpad or ctrl+wheel
      zoomAt(S.z * Math.exp(-e.deltaY * .01), e.clientX - r.left, e.clientY - r.top, false);
      return;
    }
    if (S.z > 1.01) {
      S.tx -= e.deltaX; S.ty -= e.deltaY; clampPan(); applyZoom(false); return;
    }
    const now = performance.now();
    if (now < wheelLock) return;
    wheelAcc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(wheelAcc) > 60) { wheelAcc > 0 ? next() : prev(); wheelAcc = 0; wheelLock = now + 520; }
  }, { passive: false });

  // Safari gesture events (prevent page zoom)
  ["gesturestart", "gesturechange"].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));

  /* ---------------- UI updates ---------------- */
  function pagesLabel() { const [l, r] = view(S.cur); return l && r ? `${l}–${r}` : String(l || r); }
  function updateUI() {
    $("#pageNow").textContent = pagesLabel();
    $("#badgeNow").textContent = pagesLabel(); $("#badgeTotal").textContent = N;
    $("#pageTotal").textContent = N;
    $("#pageTitle").textContent = title(S.cur === 1 ? 1 : S.cur);
    scrub.max = N; scrub.value = S.cur;
    setRangeFill(scrub);
    const canPrev = !!prevOf(S.cur), canNext = !!nextOf(S.cur);
    $("#navPrev").disabled = !canPrev; $("#navNext").disabled = !canNext;
    $("#btnPrev").disabled = !canPrev; $("#btnNext").disabled = !canNext;
    const marked = S.marks.has(S.cur);
    $("#btnMark").classList.toggle("on", marked);
    $("#mMarkTxt").textContent = marked ? "Remove bookmark" : "Bookmark this page";
    $$(".thumbs button").forEach(b => { const n = +b.dataset.p; const [l, r] = view(S.cur); b.classList.toggle("cur", n === l || n === r); });
    $$(".toc button").forEach(b => b.classList.toggle("cur", +b.dataset.p === activeTocPage()));
    saveLast();
  }
  function activeTocPage() {
    let best = 1; for (const t of TOC) if (t.p && t.p <= S.cur) best = t.p; return best;
  }
  function setRangeFill(r) { const p = ((r.value - r.min) / (r.max - r.min || 1)) * 100; r.style.setProperty("--p", p + "%"); }
  let saveT;
  function saveLast() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      store.set("last", S.cur);
      const h = S.cur > 1 ? `#p=${S.cur}` : " ";
      if (location.hash !== h.trim()) history.replaceState(null, "", h.trim() || location.pathname + location.search);
    }, 250);
  }

  /* ---------------- scrubber ---------------- */
  let scrubbing = false;
  scrub.addEventListener("input", () => {
    scrubbing = true; setRangeFill(scrub);
    const n = +scrub.value;
    const pct = (n - 1) / (N - 1);
    const w = scrub.clientWidth;
    scrubTip.style.left = (6 + 10 + pct * (w - 20)) + "px";
    scrubTip.querySelector("img").src = src(n, "th");
    scrubTip.querySelector("span").textContent = `${n} · ${title(n)}`.slice(0, 40);
    scrubTip.classList.add("on");
  });
  scrub.addEventListener("change", () => { scrubTip.classList.remove("on"); scrubbing = false; flipTo(+scrub.value); });
  scrub.addEventListener("pointerup", () => setTimeout(() => scrubTip.classList.remove("on"), 150));

  /* ---------------- panel ---------------- */
  const panel = $("#panel"), scrim = $("#scrim");
  function openPanel(tab) {
    panel.hidden = false; scrim.hidden = false; panel.classList.remove("closing");
    if (tab) selectTab(tab);
    const cur = panel.querySelector(".tabpane.on .cur");
    if (cur) cur.scrollIntoView({ block: "center" });
    if (tab === "search") setTimeout(() => $("#q").focus(), 60);
  }
  function closePanel() {
    if (panel.hidden) return;
    panel.classList.add("closing"); scrim.hidden = true;
    setTimeout(() => { panel.hidden = true; panel.classList.remove("closing"); }, 200);
  }
  function selectTab(name) {
    $$(".tab").forEach(t => { const on = t.dataset.tab === name; t.classList.toggle("on", on); t.setAttribute("aria-selected", on); });
    $$(".tabpane").forEach(p => p.classList.toggle("on", p.dataset.pane === name));
    if (name === "thumbs") lazyThumbs();
    if (name === "marks") renderMarks();
    if (name === "search") setTimeout(() => $("#q").focus(), 60);
  }
  $$(".tab").forEach(t => t.addEventListener("click", () => selectTab(t.dataset.tab)));
  $("#btnPanel").addEventListener("click", () => panel.hidden ? openPanel() : closePanel());
  $("#panelClose").addEventListener("click", closePanel);
  scrim.addEventListener("click", closePanel);
  const goFromPanel = p => { if (window.innerWidth < 900) closePanel(); goTo(p); };

  function buildTOC() {
    const ol = $("#toc");
    ol.innerHTML = TOC.map(t => t.sec
      ? `<li class="sec">${t.sec}</li>`
      : `<li class="${t.sub ? "sub" : ""}"><button data-p="${t.p}"><span class="n">${t.n}</span><span class="t">${t.t}</span><span class="pg">${t.p}</span></button></li>`).join("");
    ol.addEventListener("click", e => { const b = e.target.closest("button"); if (b) goFromPanel(+b.dataset.p); });
  }
  function buildThumbs() {
    const box = $("#thumbs");
    let h = "";
    for (let n = 1; n <= N; n++) h += `<button data-p="${n}" title="${escapeHtml(title(n))}"><img data-src="${src(n, "th")}" alt="Page ${n}"><span>${n}${S.marks.has(n) ? ' <b class="mk">●</b>' : ""}</span></button>`;
    box.innerHTML = h;
    box.addEventListener("click", e => { const b = e.target.closest("button"); if (b) goFromPanel(+b.dataset.p); });
  }
  let thumbsIO;
  function lazyThumbs() {
    if (thumbsIO) return;
    thumbsIO = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.src = en.target.dataset.src; thumbsIO.unobserve(en.target); } }), { root: $(".panel-body"), rootMargin: "300px" });
    $$("#thumbs img").forEach(i => thumbsIO.observe(i));
    updateUI();
  }

  /* ---------------- search ---------------- */
  const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[‘’]/g, "'");
  function escapeHtml(s) { return s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  let qT;
  $("#q").addEventListener("input", () => { clearTimeout(qT); qT = setTimeout(runSearch, 120); });
  function runSearch() {
    const raw = $("#q").value.trim(), q = norm(raw), out = $("#results"), info = $("#qInfo");
    if (q.length < 2) { out.innerHTML = ""; info.textContent = "Type at least 2 letters."; return; }
    const res = [];
    let total = 0;
    for (const p of PAGES) {
      const t = p.text, nt = norm(t);
      let i = nt.indexOf(q), count = 0, first = -1;
      while (i !== -1) { count++; if (first < 0) first = i; i = nt.indexOf(q, i + q.length); }
      if (!count) continue;
      total += count;
      const a = Math.max(0, first - 50), b = Math.min(t.length, first + q.length + 70);
      const snip = (a > 0 ? "…" : "") + escapeHtml(t.slice(a, first)) + "<mark>" + escapeHtml(t.slice(first, first + q.length)) + "</mark>" + escapeHtml(t.slice(first + q.length, b)) + (b < t.length ? "…" : "");
      res.push(`<li><button data-p="${p.n}"><span class="rt">${escapeHtml(title(p.n))}<em>p. ${p.n}${count > 1 ? ` · ${count}×` : ""}</em></span><span class="rs">${snip}</span></button></li>`);
    }
    info.textContent = res.length ? `${total} matches on ${res.length} pages` : `No matches for “${raw}”.`;
    out.innerHTML = res.join("");
  }
  $("#results").addEventListener("click", e => { const b = e.target.closest("button"); if (b) goFromPanel(+b.dataset.p); });

  /* ---------------- bookmarks ---------------- */
  function toggleMark() {
    const p = S.cur;
    if (S.marks.has(p)) { S.marks.delete(p); toast(`Bookmark removed · page ${p}`); }
    else { S.marks.add(p); toast(`Page ${p} bookmarked`); }
    store.set("marks", [...S.marks]);
    updateUI(); renderMarks(); refreshThumbMarks();
  }
  function refreshThumbMarks() { $$("#thumbs button").forEach(b => { const n = +b.dataset.p; b.querySelector("span").innerHTML = n + (S.marks.has(n) ? ' <b class="mk">●</b>' : ""); }); }
  function renderMarks() {
    const list = [...S.marks].sort((a, b) => a - b);
    $("#marksEmpty").hidden = list.length > 0;
    $("#marks").innerHTML = list.map(n => `<li><button data-p="${n}"><span class="rt">${escapeHtml(title(n))}<em>p. ${n}</em></span><span class="rs"><span class="rm" data-rm="${n}" role="button" aria-label="Remove bookmark">✕</span>${escapeHtml(PAGES[n - 1].text.slice(0, 90))}…</span></button></li>`).join("");
  }
  $("#marks").addEventListener("click", e => {
    const rm = e.target.closest("[data-rm]");
    if (rm) { e.stopPropagation(); S.marks.delete(+rm.dataset.rm); store.set("marks", [...S.marks]); renderMarks(); refreshThumbMarks(); updateUI(); return; }
    const b = e.target.closest("button"); if (b) goFromPanel(+b.dataset.p);
  });

  /* ---------------- navigation API ---------------- */
  function goTo(n) {
    n = clamp(Math.round(n) || 1, 1, N);
    if (S.mode === "read") { scrollReaderTo(n, true); return; }
    flipTo(n);
  }

  /* ---------------- reader (text mode) ---------------- */
  const reader = $("#reader"), rBody = $("#readerBody");
  let readerBuilt = false, readerIO;
  const IMG_PAGES = new Set([1, 4, 9, 34, 35, 36, 37, 38, 39, 40, 41, 47, 49, 50]);
  function buildReader() {
    if (readerBuilt) return; readerBuilt = true;
    rBody.innerHTML = PAGES.map(p => {
      const showImg = IMG_PAGES.has(p.n) || p.text.length < 260;
      return `<section class="rp" id="rp-${p.n}" data-p="${p.n}">
        <div class="rp-h"><b>${p.n}</b><span>${escapeHtml(title(p.n))}</span><button data-view="${p.n}">View page ›</button></div>
        ${p.html}
        ${showImg ? `<figure><img loading="lazy" src="${src(p.n, "md")}" alt="Page ${p.n}"><figcaption>Original page ${p.n}</figcaption></figure>` : ""}
      </section>`;
    }).join("");
    rBody.addEventListener("click", e => { const b = e.target.closest("[data-view]"); if (b) { setMode("flip"); flipTo(+b.dataset.view); } });
    readerIO = new IntersectionObserver(es => {
      if (readerScrolling) return;
      const vis = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) { S.cur = primary(+vis.target.dataset.p); updateUI(); }
    }, { root: rBody, rootMargin: "0px 0px -70% 0px" });
    $$(".rp", rBody).forEach(s => readerIO.observe(s));
  }
  let readerScrolling = false;
  function scrollReaderTo(n, smooth) {
    const el = $("#rp-" + n); if (!el) return;
    readerScrolling = true;
    rBody.scrollTo({ top: el.offsetTop - 8, behavior: smooth && !reduceMotion ? "smooth" : "auto" });
    S.cur = primary(n); updateUI();
    setTimeout(() => { readerScrolling = false; }, smooth ? 700 : 50);
  }
  function setMode(m) {
    if (S.mode === m) return;
    const visible = S.cur;
    S.mode = m; app.dataset.mode = m;
    reader.hidden = m !== "read";
    $("#btnText").classList.toggle("on", m === "read");
    if (m === "read") {
      if (S.anim) finishAnim();
      buildReader();
      requestAnimationFrame(() => { scrollReaderTo(visible, false); rBody.focus({ preventScroll: true }); });
    } else {
      stopSpeak();
      requestAnimationFrame(computeLayout);
    }
  }
  $("#btnText").addEventListener("click", () => setMode(S.mode === "read" ? "flip" : "read"));
  $("#rdBack").addEventListener("click", () => setMode("flip"));
  // font size
  const fsRange = $("#fsRange");
  function setFS(v) {
    v = clamp(v, 14, 34); fsRange.value = v; setRangeFill(fsRange);
    reader.style.setProperty("--rd-fs", v + "px"); store.set("fs", v);
  }
  fsRange.addEventListener("input", () => setFS(+fsRange.value));
  $("#fsDown").addEventListener("click", () => setFS(+fsRange.value - 1));
  $("#fsUp").addEventListener("click", () => setFS(+fsRange.value + 1));
  function setTheme(t) {
    reader.dataset.theme = t; store.set("theme", t);
    $$(".th").forEach(b => b.classList.toggle("on", b.dataset.theme === t));
  }
  $$(".th").forEach(b => b.addEventListener("click", () => setTheme(b.dataset.theme)));

  // text-to-speech
  let speaking = false;
  function stopSpeak() { if ("speechSynthesis" in window) speechSynthesis.cancel(); speaking = false; $("#rdSpeak").classList.remove("on"); $("#rdSpeak use").setAttribute("href", "#i-sound"); }
  $("#rdSpeak").addEventListener("click", () => {
    if (!("speechSynthesis" in window)) { toast("This device does not support read-aloud."); return; }
    if (speaking) { stopSpeak(); return; }
    const voices = speechSynthesis.getVoices();
    const v = voices.find(v => /^ms/i.test(v.lang)) || voices.find(v => /^id/i.test(v.lang));
    let n = S.cur;
    const speakPage = () => {
      if (!speaking || n > N) { stopSpeak(); return; }
      const u = new SpeechSynthesisUtterance(PAGES[n - 1].text);
      u.lang = v ? v.lang : "ms-MY"; if (v) u.voice = v; u.rate = 1;
      u.onend = () => { n++; if (speaking && n <= N) { scrollReaderTo(n, true); speakPage(); } else stopSpeak(); };
      speechSynthesis.speak(u);
    };
    speaking = true; $("#rdSpeak").classList.add("on"); $("#rdSpeak use").setAttribute("href", "#i-mute");
    speakPage();
  });

  /* ---------------- dialogs ---------------- */
  const dlg = id => $(id);
  function openDialog(d) {
    closeMenu();
    if (typeof d.showModal === "function") { d.showModal(); return; }
    // very old browsers: emulate <dialog>
    d.setAttribute("open", ""); d.classList.add("dlg-fallback");
    if (!d._fb) {
      d._fb = true;
      d.close = v => { d.removeAttribute("open"); if (v !== undefined) d.returnValue = v; d.dispatchEvent(new Event("close")); };
      d.addEventListener("submit", e => { e.preventDefault(); const b = document.activeElement; d.close(b && b.value ? b.value : ""); });
    }
  }
  // go to page
  function openGo() { const d = dlg("#dlgGo"); $("#goInput").value = ""; $("#goInput").max = N; openDialog(d); setTimeout(() => $("#goInput").focus(), 50); }
  $("#pageNo").addEventListener("click", openGo);
  $("#pageBadge").addEventListener("click", e => { e.stopPropagation(); openGo(); });
  $("#pageBadge").addEventListener("pointerdown", e => e.stopPropagation());
  dlg("#dlgGo").addEventListener("close", () => { if (dlg("#dlgGo").returnValue === "ok") { const v = +$("#goInput").value; if (v) goTo(v); } });

  // print
  function openPrint() { $("#prCur").textContent = `(${pagesLabel()})`; openDialog(dlg("#dlgPrint")); }
  $("#prRange").addEventListener("focus", () => { $('input[name=pr][value=range]').checked = true; });
  dlg("#dlgPrint").addEventListener("close", () => {
    if (dlg("#dlgPrint").returnValue !== "ok") return;
    const mode = $('input[name=pr]:checked').value;
    let list = [];
    if (mode === "all") list = Array.from({ length: N }, (_, i) => i + 1);
    else if (mode === "cur") { const [l, r] = view(S.cur); list = [l, r].filter(Boolean); }
    else list = parseRange($("#prRange").value);
    if (!list.length) { toast("Invalid page range. Example: 5-10, 14"); return; }
    doPrint(list);
  });
  function parseRange(s) {
    const set = new Set();
    for (const part of s.split(/[,;\s]+/)) {
      const m = part.match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/); if (!m) continue;
      let a = +m[1], b = m[2] ? +m[2] : a; if (a > b) [a, b] = [b, a];
      for (let i = Math.max(1, a); i <= Math.min(N, b); i++) set.add(i);
    }
    return [...set].sort((a, b) => a - b);
  }
  async function doPrint(list) {
    const area = $("#printArea");
    area.innerHTML = list.map(n => `<img src="${src(n, noHD ? "md" : "hd")}" alt="" onerror="this.onerror=null;this.src='${src(n, "md")}'">`).join("");
    toast(`Preparing ${list.length} page${list.length > 1 ? "s" : ""} for printing…`);
    await Promise.all($$("img", area).map(i => i.decode ? i.decode().catch(() => {}) : Promise.resolve()));
    hideToast();
    setTimeout(() => window.print(), 50);
  }
  window.addEventListener("afterprint", () => { $("#printArea").innerHTML = ""; });

  // share
  function baseUrl() { return location.origin + location.pathname; }
  function openShare() {
    $("#shareHere").checked = false;
    $("#shareUrl").value = baseUrl();
    $("#nativeShare").hidden = !navigator.share;
    openDialog(dlg("#dlgShare"));
  }
  $("#shareHere").addEventListener("change", e => { $("#shareUrl").value = baseUrl() + (e.target.checked && S.cur > 1 ? `#p=${S.cur}` : ""); });
  $("#copyUrl").addEventListener("click", async () => {
    const v = $("#shareUrl").value;
    try { await navigator.clipboard.writeText(v); $("#copyUrl").textContent = "Copied ✓"; }
    catch { $("#shareUrl").select(); document.execCommand && document.execCommand("copy"); $("#copyUrl").textContent = "Copied ✓"; }
    setTimeout(() => { $("#copyUrl").textContent = "Copy"; }, 1600);
  });
  $("#nativeShare").addEventListener("click", () => navigator.share({ title: "Module Neopreneur Matrix", text: "E-Book Module Neopreneur Matrix", url: $("#shareUrl").value }).catch(() => {}));

  /* ---------------- menu ---------------- */
  const menu = $("#menu"), btnMore = $("#btnMore");
  function openMenu() { menu.hidden = false; btnMore.setAttribute("aria-expanded", "true"); refreshMenu(); }
  function closeMenu() { menu.hidden = true; btnMore.setAttribute("aria-expanded", "false"); }
  btnMore.addEventListener("click", e => { e.stopPropagation(); menu.hidden ? openMenu() : closeMenu(); });
  document.addEventListener("pointerdown", e => { if (!menu.hidden && !menu.contains(e.target) && e.target !== btnMore && !btnMore.contains(e.target)) closeMenu(); });
  function refreshMenu() {
    $("#mLayoutTxt").textContent = "Layout: " + ({ auto: "Auto", single: "Single page", double: "Two pages" })[S.layout];
    $("#mBarTxt").textContent = "Page bar: " + (S.bar ? "Shown" : "Hidden");
    $("#mSoundTxt").textContent = "Flip sound: " + (S.sound ? "On" : "Off");
    $('[data-act=sound] use').setAttribute("href", S.sound ? "#i-sound" : "#i-mute");
    $('[data-act=auto] use').setAttribute("href", S.auto ? "#i-pause" : "#i-play");
    $('[data-act=auto]').lastChild.textContent = S.auto ? "Stop auto-flip" : "Auto-flip";
  }
  menu.addEventListener("click", e => {
    const b = e.target.closest("[data-act]"); if (!b) { if (e.target.closest("a")) closeMenu(); return; }
    const act = b.dataset.act;
    closeMenu();
    const fn = ({
      search: () => openPanel("search"),
      mark: toggleMark,
      zoomin: () => zoomBy(1.4),
      zoomout: () => zoomBy(1 / 1.4),
      print: openPrint,
      full: toggleFull,
      auto: toggleAuto,
      share: openShare,
      layout: () => { S.layout = ({ auto: "single", single: "double", double: "auto" })[S.layout]; store.set("layout", S.layout); computeLayout(); toast(({ auto: "Automatic layout", single: "Single-page layout", double: "Two-page layout" })[S.layout]); },
      bar: () => { setBar(!S.bar); toast(S.bar ? "Page bar shown" : "Page bar hidden"); },
      sound: () => { S.sound = !S.sound; store.set("sound", S.sound); toast(S.sound ? "Flip sound on" : "Flip sound off"); if (S.sound) playFlip(); },
      offline: saveOffline,
      keys: () => openDialog(dlg("#dlgKeys")),
      credit: () => openDialog(dlg("#dlgCredit")),
    })[act];
    if (typeof fn === "function") fn();
  });

  function setBar(on) { S.bar = on; store.set("bar", on); app.classList.toggle("nobar", !on); if (PAGES.length) computeLayout(); }

  /* ---------------- fullscreen ---------------- */
  const fsEl = document.documentElement;
  // "Book only" mode works on every device (incl. iPhone, which has no Fullscreen API):
  // toolbars hide and the book fills the screen. Native fullscreen is added where supported.
  const canFS = !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen);
  const nativeFS = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const exitBtn = $("#exitFull");
  let exitT;
  function showExit() {
    if (!S.imm) return;
    exitBtn.classList.add("show");
    clearTimeout(exitT); exitT = setTimeout(() => exitBtn.classList.remove("show"), 2600);
  }
  function setImmersive(on) {
    if (S.imm === on) return;
    S.imm = on;
    if (on && S.mode === "read") setMode("flip");
    closeMenu(); closePanel();
    app.classList.toggle("immersive", on);
    $("#btnFull use").setAttribute("href", on ? "#i-unfull" : "#i-full");
    if (on) {
      if (canFS && !nativeFS()) {
        try { const r = (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl, { navigationUI: "hide" }); if (r && r.catch) r.catch(() => {}); } catch { /* not allowed (e.g. inside a frame) */ }
      }
      showExit();
    } else {
      exitBtn.classList.remove("show");
      if (nativeFS()) { try { const r = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (r && r.catch) r.catch(() => {}); } catch { /* ignore */ } }
    }
    requestAnimationFrame(computeLayout);
  }
  function toggleFull() { setImmersive(!S.imm); }
  exitBtn.addEventListener("click", () => setImmersive(false));
  ["fullscreenchange", "webkitfullscreenchange"].forEach(ev => document.addEventListener(ev, () => {
    if (!nativeFS() && S.imm) setImmersive(false); // user left native fullscreen (Esc / swipe)
  }));
  stage.addEventListener("mousemove", () => { if (S.imm) showExit(); });

  /* ---------------- autoplay ---------------- */
  function toggleAuto() { S.auto ? stopAuto(true) : startAuto(); }
  function startAuto() {
    if (S.mode === "read") setMode("flip");
    S.auto = setInterval(() => { if (!nextOf(S.cur)) stopAuto(true); else next(); }, 4200);
    $("#btnAuto use").setAttribute("href", "#i-pause"); $("#btnAuto").classList.add("on");
    toast("Auto-flip started");
  }
  function stopAuto(msg) {
    if (!S.auto) return;
    clearInterval(S.auto); S.auto = null;
    $("#btnAuto use").setAttribute("href", "#i-play"); $("#btnAuto").classList.remove("on");
    if (msg) toast("Auto-flip stopped");
  }

  /* ---------------- offline ---------------- */
  async function saveOffline() {
    if (!("caches" in window)) { toast("This browser does not support offline mode."); return; }
    const urls = [];
    for (let n = 1; n <= N; n++) urls.push(src(n, "md"), src(n, "th"));
    urls.push("Module-Neopreneur-Matrix.pdf");
    try {
      const c = await caches.open("nm-pages-v1");
      let done = 0;
      const show = () => toastHTML(`Saving for offline… ${Math.round(done / urls.length * 100)}%`);
      show();
      const queue = [...urls];
      const worker = async () => { while (queue.length) { const u = queue.shift(); try { if (!(await c.match(u))) await c.add(u); } catch { /* skip */ } done++; if (done % 5 === 0) show(); } };
      await Promise.all([worker(), worker(), worker(), worker()]);
      toast("Done! The e-book can now be read without internet on this device.");
    } catch { toast("Saving failed. Try again when the connection is stable."); }
  }

  /* ---------------- toast ---------------- */
  const toastEl = $("#toast"); let toastT;
  function toastHTML(h, ms = 0) { toastEl.innerHTML = h; toastEl.hidden = false; clearTimeout(toastT); if (ms) toastT = setTimeout(hideToast, ms); }
  function toast(msg, ms = 2400) { toastHTML(escapeHtml(msg), ms); }
  function hideToast() { toastEl.hidden = true; }

  /* ---------------- hint ---------------- */
  let hintT;
  function showHint() {
    if (store.get("hinted", false)) return;
    $("#hint").hidden = false; store.set("hinted", true);
    hintT = setTimeout(hideHint, 6500);
  }
  function hideHint() { clearTimeout(hintT); $("#hint").hidden = true; }
  $("#hint").addEventListener("click", hideHint);

  /* ---------------- buttons ---------------- */
  $("#navPrev").addEventListener("click", () => { stopAuto(); prev(); });
  $("#navNext").addEventListener("click", () => { stopAuto(); next(); });
  $("#btnPrev").addEventListener("click", () => { stopAuto(); prev(); });
  $("#btnNext").addEventListener("click", () => { stopAuto(); next(); });
  $("#btnFirst").addEventListener("click", () => goTo(1));
  $("#btnLast").addEventListener("click", () => goTo(N));
  $("#btnZoomIn").addEventListener("click", () => zoomBy(1.4));
  $("#btnZoomOut").addEventListener("click", () => zoomBy(1 / 1.4));
  $("#zoomLvl").addEventListener("click", () => resetZoom(true));
  $("#btnSearch").addEventListener("click", () => openPanel("search"));
  $("#btnMark").addEventListener("click", toggleMark);
  $("#btnPrint").addEventListener("click", openPrint);
  $("#btnFull").addEventListener("click", toggleFull);
  $("#btnAuto").addEventListener("click", toggleAuto);

  /* ---------------- keyboard ---------------- */
  document.addEventListener("keydown", e => {
    if (e.target.closest("input, textarea") || document.querySelector("dialog[open]")) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key === "p") { e.preventDefault(); openPrint(); }
      if (e.key === "f") { e.preventDefault(); openPanel("search"); }
      if (["=", "+"].includes(e.key)) { e.preventDefault(); zoomBy(1.25); }
      if (e.key === "-") { e.preventDefault(); zoomBy(.8); }
      if (e.key === "0") { e.preventDefault(); resetZoom(true); }
      return;
    }
    const k = e.key;
    const inRead = S.mode === "read";
    if (k === "ArrowRight" || (k === "PageDown" && !inRead) || (k === " " && !inRead)) { e.preventDefault(); inRead ? scrollReaderTo(Math.min(N, S.cur + 1), true) : next(); }
    else if (k === "ArrowLeft" || (k === "PageUp" && !inRead)) { e.preventDefault(); inRead ? scrollReaderTo(Math.max(1, S.cur - 1), true) : prev(); }
    else if (k === "Home") { e.preventDefault(); goTo(1); }
    else if (k === "End") { e.preventDefault(); goTo(N); }
    else if (k === "+" || k === "=") { inRead ? setFS(+fsRange.value + 1) : zoomBy(1.25); }
    else if (k === "-") { inRead ? setFS(+fsRange.value - 1) : zoomBy(.8); }
    else if (k === "0") resetZoom(true);
    else if (k === "t" || k === "T") setMode(inRead ? "flip" : "read");
    else if (k === "/") { e.preventDefault(); openPanel("search"); }
    else if (k === "c" || k === "C") panel.hidden ? openPanel("toc") : closePanel();
    else if (k === "g" || k === "G") { e.preventDefault(); openGo(); }
    else if (k === "b" || k === "B") toggleMark();
    else if (k === "f" || k === "F") toggleFull();
    else if (k === "p" || k === "P") openPrint();
    else if (k === "Escape") { if (S.imm) setImmersive(false); else if (!panel.hidden) closePanel(); else if (!menu.hidden) closeMenu(); else if (S.z > 1) resetZoom(true); else if (inRead) setMode("flip"); }
  });

  /* ---------------- resize ---------------- */
  let rT;
  const onResize = () => { clearTimeout(rT); rT = setTimeout(() => { if (S.anim) finishAnim(); if (S.mode === "flip") computeLayout(); }, 80); };
  if (window.ResizeObserver) new ResizeObserver(onResize).observe(stage); else window.addEventListener("resize", onResize);
  ["(horizontal-viewport-segments: 2)", "(vertical-viewport-segments: 2)"].forEach(q => { try { const m = matchMedia(q); m.addEventListener ? m.addEventListener("change", onResize) : m.addListener(onResize); } catch { /* unsupported */ } });
  window.addEventListener("orientationchange", onResize);
  window.addEventListener("hashchange", () => { const p = hashPage(); if (p && p !== S.cur) goTo(p); });
  function hashPage() { const m = location.hash.match(/p=?(\d+)/i) || location.hash.match(/^#(\d+)$/); return m ? clamp(+m[1], 1, N) : 0; }

  /* ---------------- boot ---------------- */
  async function boot() {
    const bar = $(".loader i");
    const webpOK = await new Promise(res => { const i = new Image(); i.onload = () => res(i.width > 0); i.onerror = () => res(false); i.src = "data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=="; });
    const qs = new URLSearchParams(location.search); // test switches: ?nowebp=1 ?lite=1
    if (!webpOK || qs.get("nowebp") === "1") { FMT = "jpg"; noHD = true; document.documentElement.classList.add("no-webp"); }
    if (qs.get("lite") === "1") setLite(true);
    bar.style.width = "25%";
    try {
      const r = await fetch("data/pages.json");
      const d = await r.json();
      N = d.count; RATIO = d.ratio; PAGES = d.pages;
      PAGES[0].title = "Front Cover";
      PAGES[N - 1].title = "Terima Kasih";
    } catch {
      PAGES = Array.from({ length: N }, (_, i) => ({ n: i + 1, title: `Page ${i + 1}`, html: "", text: "" }));
    }
    bar.style.width = "55%";
    setBar(S.bar);
    buildTOC(); buildThumbs();
    setFS(store.get("fs", window.innerWidth < 600 ? 18 : 20));
    setTheme(store.get("theme", "light"));

    const fromHash = hashPage();
    const last = store.get("last", 1);
    S.cur = fromHash || 1;
    computeLayout();
    if (!fromHash && last > 1 && last <= N) S.cur = primary(last);
    render();

    // wait for first visible images
    const imgs = [slotL, slotR].map(s => s.querySelector("img")).filter(i => i.getAttribute("src"));
    await Promise.race([Promise.all(imgs.map(i => i.decode().catch(() => {}))), new Promise(r => setTimeout(r, 4000))]);
    bar.style.width = "100%";
    setTimeout(() => $("#splash").classList.add("gone"), 220);

    if (!fromHash && last > 1 && last <= N) {
      toastHTML(`<span>Resumed from page ${last}</span><button class="pill ghost" id="tStart">Start from beginning</button>`, 6000);
      $("#tStart").addEventListener("click", () => { hideToast(); goTo(1); });
    } else setTimeout(showHint, 700);

    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
    // warm thumbnails in idle time
    (window.requestIdleCallback || (f => setTimeout(f, 1500)))(() => { for (let n = 1; n <= N; n++) preload(n, "th"); });
  }
  boot();
})();
