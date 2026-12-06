(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* year */
  var y = $('#year'); if (y) y.textContent = new Date().getFullYear();

  /* theme toggle */
  var toggle = $('.theme-toggle');
  function isDark() {
    var t = doc.dataset.theme;
    if (t) return t === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  if (toggle) toggle.addEventListener('click', function () {
    var next = isDark() ? 'light' : 'dark';
    doc.dataset.theme = next;
    localStorage.setItem('theme', next);
  });

  /* reveal on scroll, with stagger among siblings */
  var reveals = $$('.reveal');
  if ('IntersectionObserver' in window && !reduce) {
    var groups = new Map();
    reveals.forEach(function (el) {
      var p = el.parentElement; var i = groups.get(p) || 0;
      el.style.setProperty('--d', Math.min(i * 0.07, 0.42) + 's');
      groups.set(p, i + 1);
    });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    reveals.forEach(function (el) {
      if (el.getBoundingClientRect().top < window.innerHeight) {
        setTimeout(function () { el.classList.add('is-in'); }, 60);
      } else io.observe(el);
    });
    /* safety net: never leave content hidden */
    setTimeout(function () {
      reveals.forEach(function (el) { if (el.getBoundingClientRect().top < window.innerHeight * 1.5) el.classList.add('is-in'); });
    }, 2500);
  } else {
    reveals.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* scroll: progress bar, nav state, timeline fill */
  var nav = $('.nav');
  var bar = $('.progress');
  var timeline = $('.timeline');
  var ticking = false;
  function onScroll() {
    var st = window.scrollY;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    if (bar) bar.style.transform = 'scaleX(' + (max > 0 ? st / max : 0) + ')';
    if (nav) nav.classList.toggle('is-scrolled', st > 12);
    if (timeline) {
      var r = timeline.getBoundingClientRect();
      var h = Math.max(0, Math.min(r.height - 16, window.innerHeight * 0.6 - r.top));
      timeline.style.setProperty('--fill', h + 'px');
    }
    ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
  }, { passive: true });
  onScroll();

  /* active nav link with sliding pill */
  var links = $$('.nav-links a');
  var list = $('.nav-links');
  var pill = null;
  if (list) { pill = document.createElement('span'); pill.className = 'nav-pill'; pill.setAttribute('aria-hidden', 'true'); list.appendChild(pill); }
  function movePill(a) {
    if (!pill) return;
    if (!a) { pill.style.opacity = 0; return; }
    pill.style.opacity = 1;
    pill.style.width = a.offsetWidth + 'px';
    pill.style.transform = 'translateX(' + (a.offsetLeft) + 'px)';
    pill.style.left = '0px';
  }
  var sections = links.map(function (a) { return $(a.getAttribute('href')); }).filter(Boolean);
  if ('IntersectionObserver' in window) {
    var current = null;
    var so = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) current = e.target.id;
      });
      links.forEach(function (a) {
        var on = a.getAttribute('href') === '#' + current;
        a.classList.toggle('is-active', on);
        if (on) { a.setAttribute('aria-current', 'true'); movePill(a); } else a.removeAttribute('aria-current');
      });
      if (!current) movePill(null);
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach(function (s) { so.observe(s); });
    var hero = $('.hero');
    if (hero) new IntersectionObserver(function (e) {
      if (e[0].isIntersecting) { current = null; links.forEach(function (a) { a.classList.remove('is-active'); }); movePill(null); }
    }, { rootMargin: '-45% 0px -50% 0px' }).observe(hero);
  }
  window.addEventListener('resize', function () { movePill($('.nav-links a.is-active')); });

  /* rotating "currently" line */
  var phrases = [
    'researching RL recipes with Stanford OpenThoughts',
    'building Altier, an AI travel planner',
    'TA-ing Microeconomics Accelerated at CMU',
    'evaluating frontier models on Terminal-Bench Science'
  ];
  var rot = $('.rot-text');
  if (rot && !reduce) {
    var idx = 0;
    setInterval(function () {
      if (document.hidden) return;
      rot.classList.add('out');
      setTimeout(function () {
        idx = (idx + 1) % phrases.length;
        rot.textContent = phrases[idx];
        rot.classList.remove('out'); rot.classList.add('in');
        void rot.offsetWidth;
        rot.classList.remove('in');
      }, 480);
    }, 3400);
  }

  /* pointer effects (desktop only) */
  if (finePointer && !reduce) {
    var hero = $('.hero');
    if (hero) hero.addEventListener('pointermove', function (e) {
      var r = hero.getBoundingClientRect();
      hero.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      hero.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });

    $$('.tilt').forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        card.style.setProperty('--ry', ((px - 0.5) * 10).toFixed(2) + 'deg');
        card.style.setProperty('--rx', ((0.5 - py) * 10).toFixed(2) + 'deg');
        card.style.setProperty('--sx', (px * 100) + '%');
        card.style.setProperty('--sy', (py * 100) + '%');
      });
      card.addEventListener('pointerleave', function () {
        card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg');
      });
    });

    $$('.spot').forEach(function (c) {
      c.addEventListener('pointermove', function (e) {
        var r = c.getBoundingClientRect();
        c.style.setProperty('--cx', (e.clientX - r.left) + 'px');
        c.style.setProperty('--cy', (e.clientY - r.top) + 'px');
      });
    });

    $$('.magnetic').forEach(function (b) {
      b.addEventListener('pointermove', function (e) {
        var r = b.getBoundingClientRect();
        b.style.setProperty('--tx', ((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1) + 'px');
        b.style.setProperty('--ty', ((e.clientY - r.top - r.height / 2) * 0.28).toFixed(1) + 'px');
      });
      b.addEventListener('pointerleave', function () { b.style.setProperty('--tx', '0px'); b.style.setProperty('--ty', '0px'); });
    });
  }

  /* experience filter */
  var filters = $$('.filter');
  var items = $$('.t-item');
  filters.forEach(function (f) {
    f.addEventListener('click', function () {
      var cat = f.dataset.filter;
      filters.forEach(function (o) { var on = o === f; o.classList.toggle('is-active', on); o.setAttribute('aria-pressed', on); });
      items.forEach(function (it) {
        var match = cat === 'all' || it.dataset.cat.split(' ').indexOf(cat) > -1;
        it.classList.toggle('is-dim', !match);
      });
    });
  });

  /* copy email */
  var toast = $('.toast'); var tt;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg; toast.classList.add('show');
    clearTimeout(tt); tt = setTimeout(function () { toast.classList.remove('show'); }, 2200);
  }
  $$('.copy-email').forEach(function (b) {
    b.addEventListener('click', function () {
      var email = b.dataset.email;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(email).then(function () { showToast('Email copied: ' + email); }, function () { showToast(email); });
      } else { showToast(email); }
    });
  });

  /* duplicate ticker items for seamless loop */
  var ticker = $('.ticker');
  if (ticker && !reduce) {
    $$('li', ticker).forEach(function (li) {
      var c = li.cloneNode(true); c.setAttribute('aria-hidden', 'true'); ticker.appendChild(c);
    });
  }
})();

/* art edition switch: ink curtain then navigate */
(function () {
  var t = document.querySelector('.art-toggle');
  if (!t) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  t.addEventListener('click', function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    var r = t.getBoundingClientRect();
    var c = document.createElement('div'); c.className = 'curtain';
    c.style.setProperty('--cx', (r.left + r.width / 2) + 'px');
    c.style.setProperty('--cy', (r.top + r.height / 2) + 'px');
    document.body.appendChild(c);
    t.classList.add('is-going'); t.setAttribute('aria-checked', 'true');
    if (reduce) { location.href = t.href; return; }
    requestAnimationFrame(function () { requestAnimationFrame(function () { c.classList.add('is-on'); }); });
    setTimeout(function () { location.href = t.href; }, 950);
  });
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted) { var c = document.querySelector('.curtain'); if (c) c.remove(); t.classList.remove('is-going'); t.setAttribute('aria-checked', 'false'); }
  });
})();
