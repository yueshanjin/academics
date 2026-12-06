/* The Living Canvas · scroll-driven WebGL stage
 * One render loop. Scroll position -> chapter index + local progress (0..1).
 * Per chapter: camera push toward a focal point, a grade, a side scrim for text.
 * Between chapters: the oculus travels to the next focal point (cause), then the
 * next painting blooms out of it through an ink-noise front (effect).
 */
(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) doc.classList.add('reduced');

  /* ---------- chapter definitions ---------- */
  // focus: image-space focal point (0..1, y down). zoom: [start, end]. tint: rgb multiplier + vignette.
  // light: strength of the cursor candle. scrim: -1 left, 1 right, 2 bottom, 0 none.
  var CH = [
    { img: 'art-cole.jpg', focus: [0.70, 0.70], zoom: [1.0, 1.18], tint: [1.06, 1.0, 0.9, 0.55], light: 0.25, scrim: -1, lens: 0.15,
      title: 'View from Mount Holyoke after a Thunderstorm (The Oxbow)', meta: 'Thomas Cole, 1836 · The Met, CC0' },
    { img: 'art-rembrandt.jpg', focus: [0.27, 0.45], zoom: [1.0, 1.22], tint: [1.25, 1.08, 0.9, 0.75], light: 0.9, scrim: 1, lens: 0.11,
      title: 'Aristotle with a Bust of Homer', meta: 'Rembrandt van Rijn, 1653 · The Met, CC0' },
    { img: 'art-david.jpg', focus: [0.82, 0.50], zoom: [1.0, 1.2], tint: [1.0, 1.0, 1.04, 0.6], light: 0.35, scrim: -1, lens: 0.1,
      title: 'Antoine Laurent Lavoisier and Marie Anne Lavoisier', meta: 'Jacques-Louis David, 1788 · The Met, CC0' },
    { img: 'art-turner.jpg', focus: [0.68, 0.76], zoom: [1.0, 1.16], tint: [0.84, 0.84, 0.86, 0.55], light: 0.2, scrim: -1, lens: 0.1,
      title: 'Venice, from the Porch of Madonna della Salute', meta: 'J. M. W. Turner, c. 1835 · The Met, CC0' },
    { img: 'art-friedrich.jpg', focus: [0.475, 0.53], zoom: [1.0, 1.28], tint: [0.9, 0.95, 1.12, 0.7], light: 0.5, scrim: 2, lens: 0.09,
      title: 'Two Men Contemplating the Moon', meta: 'Caspar David Friedrich, c. 1825–30 · The Met, CC0' }
  ];
  var ROMAN = ['I', 'II', 'III', 'IV', 'V'];

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  var easeIO = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  var sections = $$('.chapter');
  var links = $$('.chapters a');
  var lensEl = $('.lens');
  var placard = $('.placard');
  var railFill = $('.progress-rail span');
  var titles = $$('.paint-title');
  var y = $('#year'); if (y) y.textContent = new Date().getFullYear();

  /* ---------- entrance veil (arriving from classic) ---------- */
  var veil = document.createElement('div'); veil.className = 'veil'; document.body.appendChild(veil);
  requestAnimationFrame(function () { requestAnimationFrame(function () { veil.classList.add('is-off'); }); });
  setTimeout(function () { veil.remove(); }, 2000);

  /* ---------- plate reveals ---------- */
  $$('.plate').forEach(function (p) { $$(':scope > *', p).forEach(function (c, i) { c.style.setProperty('--k', i); }); });
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.05 });
    $$('.plate').forEach(function (p) { io.observe(p); });
  } else { $$('.plate').forEach(function (p) { p.classList.add('is-in'); }); }

  /* ---------- scroll model ---------- */
  var vw = innerWidth, vh = innerHeight, tops = [], docH = 1;
  function measure() {
    vw = document.documentElement.clientWidth || innerWidth; vh = innerHeight;
    tops = sections.map(function (s) { return s.offsetTop; });
    docH = document.documentElement.scrollHeight;
  }
  var target = scrollY, smoothY = scrollY;
  function state(yy) {
    var i = 0;
    for (var k = 0; k < tops.length; k++) if (yy + 1 >= tops[k]) i = k;
    var start = tops[i];
    var end = i < tops.length - 1 ? tops[i + 1] : Math.max(start + 1, docH - vh);
    var p = clamp((yy - start) / Math.max(1, end - start), 0, 1);
    return { i: i, p: p };
  }

  /* camera framing shared with the shader */
  function frame(c, size, p) {
    var rs = vw / vh, ri = size[0] / size[1];
    var sc = rs > ri ? [1, ri / rs] : [rs / ri, 1];
    var z = lerp(c.zoom[0], c.zoom[1], easeIO(p));
    var k = easeIO(clamp(p * 1.15, 0, 1));
    var fx = lerp(0.5, c.focus[0], k), fy = lerp(0.5, c.focus[1], k);
    var win = [sc[0] / z, sc[1] / z];
    var cx = clamp(fx, win[0] / 2, 1 - win[0] / 2), cy = clamp(fy, win[1] / 2, 1 - win[1] / 2);
    return { z: z, fx: fx, fy: fy, win: win, cx: cx, cy: cy };
  }
  function toScreen(f, u, v) { return [((u - f.cx) / f.win[0] + 0.5) * vw, ((v - f.cy) / f.win[1] + 0.5) * vh]; }

  /* ---------- UI updates ---------- */
  var activeI = -1;
  function setActive(i) {
    if (i === activeI) return;
    activeI = i;
    links.forEach(function (a, k) { a.classList.toggle('is-active', k === i); if (k === i) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
    placard.classList.add('is-swapping');
    setTimeout(function () {
      $('.pl-num', placard).textContent = ROMAN[i];
      $('.pl-title', placard).textContent = CH[i].title;
      $('.pl-meta', placard).textContent = CH[i].meta;
      placard.dataset.side = CH[i].scrim === 1 ? 'left' : 'right';
      placard.classList.remove('is-swapping');
    }, 280);
    $$('.stage-fallback img').forEach(function (im, k) { im.classList.toggle('is-on', k === i); });
  }
  function updateTitles() {
    titles.forEach(function (t) {
      var r = t.getBoundingClientRect();
      var c = r.top + r.height / 2;
      var ink = reduce ? 1 : (t.classList.contains('big') ? smooth(vh * 0.42, vh * 0.12, c) : smooth(vh * 0.9, vh * 0.3, c));
      t.style.setProperty('--ink', ink.toFixed(3));
    });
  }

  /* ---------- WebGL ---------- */
  var canvas = $('#stage');
  var gl = null;
  if (!reduce) {
    try { gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' }); } catch (e) { gl = null; }
  }

  var VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';
  var FS = [
    'precision highp float;',
    'uniform sampler2D uA, uB;',
    'uniform vec2 uRes, uSizeA, uSizeB, uMouse, uLens;',
    'uniform vec3 uCamA, uCamB;',
    'uniform vec4 uTintA, uTintB;',
    'uniform float uScrimA, uScrimB, uLightA, uLightB, uMix, uTime, uLensR, uLensOn, uIntro;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);',
    '  return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y); }',
    'float fbm(vec2 p){ float v = 0., a = .5; for (int k = 0; k < 5; k++){ v += a*noise(p); p *= 2.03; a *= .5; } return v; }',
    'vec2 cover(vec2 st, vec2 img, vec3 cam){',
    '  float rs = uRes.x/uRes.y, ri = img.x/img.y;',
    '  vec2 sc = rs > ri ? vec2(1., ri/rs) : vec2(rs/ri, 1.);',
    '  vec2 win = sc / cam.x; vec2 c = clamp(cam.yz, win*.5, 1.-win*.5);',
    '  return c + (st - .5) * win; }',
    'vec3 look(vec3 col, vec2 st, vec4 tint, float scrim, float light){',
    '  float asp = uRes.x/uRes.y;',
    '  col *= tint.rgb;',
    '  float v = length((st - .5) * vec2(1.1, 1.));',
    '  col *= 1. - tint.a * smoothstep(.2, .95, v);',
    '  vec2 dm = (st - uMouse) * vec2(asp, 1.);',
    '  float cand = exp(-dot(dm, dm) * 6.);',
    '  col *= 1. + light * cand * .6;',
    '  col += vec3(.06, .035, .01) * light * cand;',
    '  float s = 0.;',
    '  if (scrim < -.5) s = smoothstep(.66, 0., st.x);',
    '  else if (scrim > .5 && scrim < 1.5) s = smoothstep(.34, 1., st.x);',
    '  else if (scrim > 1.5) s = smoothstep(.42, 1., st.y);',
    '  col *= 1. - .72 * s;',
    '  return col; }',
    'vec3 sceneA(vec2 st, vec2 par){ return look(texture2D(uA, cover(st + par, uSizeA, uCamA)).rgb, st, uTintA, uScrimA, uLightA); }',
    'vec3 sceneB(vec2 st, vec2 par){ return look(texture2D(uB, cover(st + par, uSizeB, uCamB)).rgb, st, uTintB, uScrimB, uLightB); }',
    'void main(){',
    '  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);',
    '  vec2 st = px / uRes;',
    '  float asp = uRes.x/uRes.y;',
    '  float depth = 1. - st.y;',
    '  vec2 par = (uMouse - .5) * vec2(.010, .007) * (.3 + depth);',
    '  vec3 a = sceneA(st, par);',
    '  vec3 b = uMix > .001 ? sceneB(st, par) : a;',
    '  float n = fbm(st * vec2(asp, 1.) * 3. + uTime * .02);',
    '  vec2 q = (st - uLens / uRes) * vec2(asp, 1.);',
    '  float field = length(q) + (n - .5) * .6;',
    '  float r = uMix * (1.35 + asp * .35) - .05;',
    '  float m = 1. - smoothstep(r - .012, r + .012, field);',
    '  float band = exp(-pow((field - r) / .045, 2.)) * step(.002, uMix) * step(uMix, .998);',
    '  vec3 col = mix(a, b, m);',
    '  if (band > .02){',
    '    float cells = 64.;',
    '    vec2 g = vec2(cells * asp, cells);',
    '    vec2 qs = (floor(st * g) + .5) / g;',
    '    vec3 mq = mix(sceneA(qs, par), sceneB(qs, par), step(.5, hash(floor(st * g))));',
    '    col = mix(col, mq * 1.15, band * .8);',
    '    col += vec3(.95, .68, .28) * band * (.25 + .5 * n);',
    '  }',
    '  float d = length(px - uLens);',
    '  if (uLensOn > .01 && d < uLensR){',
    '    float cell = max(5., uLensR / 10.);',
    '    vec2 gp = (floor(px / cell) + .5) * cell;',
    '    vec2 gs = gp / uRes;',
    '    vec3 sc = mix(sceneA(gs, par), sceneB(gs, par), m);',
    '    float lum = dot(sc, vec3(.299, .587, .114));',
    '    float dd = length(px - gp) / (cell * .5);',
    '    float dotm = smoothstep(lum * 1.35 + .1, lum * 1.35 - .05, dd);',
    '    vec3 ink = vec3(.045, .03, .02);',
    '    vec3 gilt = mix(vec3(.96, .74, .38), sc * 1.6 + .1, .4);',
    '    vec3 latent = mix(ink, gilt, dotm);',
    '    latent *= .9 + .1 * step(.5, fract(px.y / 3.));',
    '    float scan = smoothstep(.0, .02, abs(fract(gs.y * 4. - uTime * .15) - .5));',
    '    latent += vec3(.25, .18, .07) * (1. - scan) * .5;',
    '    float edge = smoothstep(uLensR, uLensR - 2.5, d);',
    '    col = mix(col, latent, edge * uLensOn);',
    '  }',
    '  col += (hash(px + fract(uTime * 7.) * 91.) - .5) * .04;',
    '  float iField = length((st - vec2(.5, .55)) * vec2(asp, 1.)) + (n - .5) * .55;',
    '  float ir = uIntro * (1.4 + asp * .3) - .05;',
    '  float im = 1. - smoothstep(ir - .02, ir + .02, iField);',
    '  float iband = exp(-pow((iField - ir) / .04, 2.)) * step(uIntro, .999);',
    '  col = col * im + vec3(.9, .64, .28) * iband * .55;',
    '  gl_FragColor = vec4(col, 1.);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  var prog, U = {}, tex = [], sizes = [], loaded = 0, introStart = 0, dpr = 1;

  function initGL() {
    var vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return false;
    prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(prog)); return false; }
    gl.useProgram(prog);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uA', 'uB', 'uRes', 'uSizeA', 'uSizeB', 'uMouse', 'uLens', 'uCamA', 'uCamB', 'uTintA', 'uTintB', 'uScrimA', 'uScrimB',
     'uLightA', 'uLightB', 'uMix', 'uTime', 'uLensR', 'uLensOn', 'uIntro'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    gl.uniform1i(U.uA, 0); gl.uniform1i(U.uB, 1);
    // placeholder 1x1 textures until images arrive
    CH.forEach(function (c, i) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([26, 18, 11, 255]));
      setParams(); tex[i] = t; sizes[i] = [1, 1];
    });
    return true;
  }
  function setParams() {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function loadTex(i) {
    var im = new Image();
    im.decoding = 'async';
    im.onload = function () {
      gl.bindTexture(gl.TEXTURE_2D, tex[i]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      setParams();
      sizes[i] = [im.naturalWidth, im.naturalHeight];
      CH[i].size = sizes[i];
      loaded++;
      if (i === 0) introStart = performance.now();
      if (i === 0) for (var k = 1; k < CH.length; k++) loadTex(k);
    };
    im.src = CH[i].img;
  }
  function resize() {
    measure();
    if (!gl) return;
    dpr = Math.min(window.devicePixelRatio || 1, vw < 800 ? 1.5 : 1.25);
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  /* ---------- pointer ---------- */
  var mouse = [0.5, 0.45], mouseS = [0.5, 0.45];
  window.addEventListener('pointermove', function (e) { mouse[0] = e.clientX / vw; mouse[1] = e.clientY / vh; }, { passive: true });

  /* ---------- main loop ---------- */
  var lensXY = null;
  function tick(now) {
    smoothY += (target - smoothY) * (reduce ? 1 : 0.14);
    if (Math.abs(target - smoothY) < 0.3) smoothY = target;
    var st = state(smoothY), i = st.i, p = st.p;
    setActive(state(target).i);
    updateTitles();
    if (railFill) railFill.style.setProperty('--p', clamp(smoothY / Math.max(1, docH - vh), 0, 1).toFixed(4));

    var last = i >= CH.length - 1;
    var mix = last ? 0 : smooth(0.8, 1.0, p);
    var travel = last ? 0 : easeIO(smooth(0.6, 0.84, p));
    var A = CH[i], B = CH[last ? i : i + 1];
    var sA = A.size || [1600, 1100], sB = B.size || [1600, 1100];
    var fA = frame(A, sA, p), fB = frame(B, sB, 0);

    // oculus position: anchor on A's focal point, travelling to B's
    var pa = toScreen(fA, A.focus[0], A.focus[1]);
    var pb = toScreen(fB, B.focus[0], B.focus[1]);
    var lx = lerp(pa[0], pb[0], travel), ly = lerp(pa[1], pb[1], travel);
    var mn = Math.min(vw, vh) * (vw < 720 ? 1.25 : 1);
    var R = mn * lerp(A.lens, B.lens, travel);
    if (vw < 720) { lx = clamp(lx, R + 10, vw - R - 10); ly = clamp(ly, R + 70, vh - R - 70); }
    var bloom = Math.sin(Math.PI * mix);
    var lensOn = (1 - bloom) * smooth(0.0, 0.08, i === 0 ? p + 0.08 : 1) ;
    if (i === 0) lensOn = Math.min(1, lensOn);
    var cameo = i === 0 ? 1 - smooth(0.35, 0.62, p) : 0;

    if (gl) {
      mouseS[0] += (mouse[0] - mouseS[0]) * 0.06; mouseS[1] += (mouse[1] - mouseS[1]) * 0.06;
      var intro = introStart ? clamp((now - introStart) / 2600, 0, 1) : 0;
      intro = 1 - Math.pow(1 - intro, 3);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[i]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[last ? i : i + 1]);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform2f(U.uSizeA, sA[0], sA[1]); gl.uniform2f(U.uSizeB, sB[0], sB[1]);
      gl.uniform3f(U.uCamA, fA.z, fA.fx, fA.fy); gl.uniform3f(U.uCamB, fB.z, fB.fx, fB.fy);
      gl.uniform4fv(U.uTintA, A.tint); gl.uniform4fv(U.uTintB, B.tint);
      gl.uniform1f(U.uScrimA, vw < 720 ? 2 : A.scrim); gl.uniform1f(U.uScrimB, vw < 720 ? 2 : B.scrim);
      gl.uniform1f(U.uLightA, A.light); gl.uniform1f(U.uLightB, B.light);
      gl.uniform2f(U.uMouse, mouseS[0], mouseS[1]);
      gl.uniform2f(U.uLens, lx * dpr, ly * dpr);
      gl.uniform1f(U.uLensR, R * dpr * (cameo > 0.02 ? 0 : 1));
      gl.uniform1f(U.uLensOn, lensOn * (1 - cameo));
      gl.uniform1f(U.uMix, mix);
      gl.uniform1f(U.uTime, now / 1000);
      gl.uniform1f(U.uIntro, intro);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      lensEl.style.setProperty('--x', lx.toFixed(1) + 'px');
      lensEl.style.setProperty('--y', ly.toFixed(1) + 'px');
      lensEl.style.setProperty('--d', (2 * R).toFixed(1) + 'px');
      lensEl.style.setProperty('--s', (1 + 0.5 * bloom).toFixed(3));
      lensEl.style.setProperty('--o', (intro * (1 - 0.85 * bloom)).toFixed(3));
      lensEl.style.setProperty('--cameo', cameo.toFixed(3));
    }
    if (!document.hidden) requestAnimationFrame(tick);
  }

  /* ---------- boot ---------- */
  measure();
  var glOK = gl && initGL();
  if (glOK) {
    doc.classList.add('gl');
    resize();
    loadTex(0);
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); doc.classList.remove('gl'); doc.classList.add('no-gl'); gl = null; });
  } else {
    gl = null;
    doc.classList.add('no-gl');
  }
  window.addEventListener('scroll', function () { target = scrollY; }, { passive: true });
  window.addEventListener('resize', function () { resize(); target = scrollY; });
  window.addEventListener('load', measure);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) requestAnimationFrame(tick); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  requestAnimationFrame(tick);

  /* keyboard: 1–5 jump to chapters */
  document.addEventListener('keydown', function (e) {
    if (e.target.closest('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 5) { sections[n - 1].scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); }
  });

  /* back to classic: light curtain */
  var t = $('.art-toggle');
  function goClassic(e, el) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    var r = el.getBoundingClientRect();
    var c = document.createElement('div'); c.className = 'curtain';
    c.style.setProperty('--cx', (r.left + r.width / 2) + 'px');
    c.style.setProperty('--cy', (r.top + r.height / 2) + 'px');
    document.body.appendChild(c);
    if (t) { t.classList.add('is-going'); t.setAttribute('aria-checked', 'false'); }
    if (reduce) { location.href = el.href; return; }
    requestAnimationFrame(function () { requestAnimationFrame(function () { c.classList.add('is-on'); }); });
    setTimeout(function () { location.href = el.href; }, 950);
  }
  $$('.art-toggle, .back-classic').forEach(function (el) { el.addEventListener('click', function (e) { goClassic(e, el); }); });
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted) { $$('.curtain').forEach(function (c) { c.remove(); }); if (t) { t.classList.remove('is-going'); t.setAttribute('aria-checked', 'true'); } }
  });
})();
