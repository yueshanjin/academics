/* The Living Canvas
 * One eased scroll position drives the set, the actor, and the light.
 * Coordinates are fractions of the viewport. The actor is never swapped
 * during a transition; the rider and the cloak keep their own pivots.
 */
(() => {
  'use strict';

  const root = document.documentElement;
  const stage = document.querySelector('.stage');
  const sets = [...stage.querySelectorAll('.set')].map(element => ({
    element,
    backdrop: element.querySelector('.backdrop'),
    props: [...element.querySelectorAll('.prop')]
  }));
  const sections = [...document.querySelectorAll('.chapter')];
  const links = [...document.querySelectorAll('.chapters a')];
  const actor = stage.querySelector('.rider');
  const cape = actor.querySelector('.rider-cape');
  const orbit = stage.querySelector('.orbit');
  const rail = document.querySelector('.progress-rail span');
  const reading = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(max-width: 820px)');
  const pointer = matchMedia('(pointer: fine) and (hover: hover)');

  // Actor: horizontal center, foot position, scale, angle, opacity, cloak angle.
  const desktopPoses = [
    [.755, .925, 1, -2, 1, -1.8],
    [.295, .925, .90, 3.8, .93, 3.5],
    [.60, .89, .53, -4.5, .63, -2.4],
    [.77, .95, .87, 5, .96, 2.7],
    [1.05, 1.11, .48, -3.5, 0, -2]
  ];
  const mobilePoses = [
    [.54, .66, 1, -2, 1, -1.8],
    [.43, .58, .82, 3.8, .93, 3.5],
    [.31, .58, .54, -4.5, .53, -2.4],
    [.67, .67, .85, 5, .93, 2.7],
    [1.06, .85, .42, -3.5, 0, -2]
  ];

  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
  const mix = (from, to, amount) => from + (to - from) * amount;
  const smooth = value => value * value * (3 - 2 * value);
  const limit = (value, target) => Math.abs(target - value) < .0005 ? target : value;
  let width = 0;
  let height = 1;
  let maxScroll = 1;
  let headerOffset = 0;
  let boundaries = [];
  let currentScroll = window.scrollY;
  let mouseX = 0;
  let mouseY = 0;
  let currentX = 0;
  let currentY = 0;
  let active = -1;
  let frame = 0;
  let previousTime = 0;
  let stationaryUntil = 0;

  function measure() {
    width = root.clientWidth;
    height = stage.clientHeight;
    headerOffset = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    maxScroll = Math.max(1, root.scrollHeight - window.innerHeight);
    boundaries = sections.slice(1).map(section => section.offsetTop);
    schedule();
  }

  function sceneAt(scroll) {
    // Complete each dissolve slightly before the new chapter starts to enter
    // at the top, so the work is in place by the time its copy comes into view.
    for (let index = 0; index < boundaries.length; index++) {
      const end = boundaries[index] - Math.max(height * .23, headerOffset + 22);
      const start = end - height * .68;
      if (scroll < start) return { index, blend: 0 };
      if (scroll < end) return { index, blend: smooth(clamp((scroll - start) / (end - start))) };
    }
    return { index: sets.length - 1, blend: 0 };
  }

  function updateNavigation(scroll) {
    const next = activeScene(scroll);
    if (next === active) return;
    active = next;
    links.forEach((link, index) => {
      if (index === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  function render(time) {
    frame = 0;
    const target = window.scrollY;
    const still = reading.matches || time < stationaryUntil;
    const delta = previousTime ? clamp(time - previousTime, 1, 35) : 16.7;
    const catchUp = 1 - Math.exp(-delta / 67);
    previousTime = time;

    currentScroll = still ? target : mix(currentScroll, target, catchUp);
    if (Math.abs(currentScroll - target) < .25) currentScroll = target;
    currentX = still ? 0 : limit(mix(currentX, mouseX, catchUp * .7), mouseX);
    currentY = still ? 0 : limit(mix(currentY, mouseY, catchUp * .7), mouseY);

    const reduced = reading.matches;
    const { index, blend } = reduced ? { index: activeScene(target), blend: 0 } : sceneAt(currentScroll);
    const compact = small.matches;
    const poses = compact ? mobilePoses : desktopPoses;
    const from = poses[index];
    const to = poses[Math.min(index + 1, poses.length - 1)];
    const pose = from.map((value, i) => mix(value, to[i], blend));
    drawSet(index, blend, currentScroll, reduced);
    placeActor(pose, currentX, currentY, blend, still);

    stage.dataset.cover = target < height * .75 ? 'opening' : 'reading';
    stage.style.setProperty('--right-scrim', index === 0 ? blend : index === 1 ? 1 - blend : 0);
    rail.style.transform = `scale${compact ? 'X' : 'Y'}(${clamp(target / maxScroll)})`;
    updateNavigation(target);
    if (currentScroll !== target || (!still && (currentX !== mouseX || currentY !== mouseY))) schedule();
    else previousTime = 0;
  }

  function activeScene(scroll) {
    return boundaries.filter(top => scroll >= top - Math.max(height * .32, headerOffset + 12)).length;
  }

  function drawSet(index, blend, scroll, still) {
    sets.forEach(({ element, backdrop, props }, order) => {
      const incoming = order === index + 1 && blend > 0;
      const visible = order === index || incoming;
      element.classList.toggle('is-visible', visible);
      if (!visible) return;

      // The incoming layer is lifted through the centre first. By the end it
      // covers every pixel, so dropping the older set cannot flash the stage.
      element.style.opacity = incoming ? Math.min(1, blend * 1.3) : 1;
      element.style.maskImage = incoming && blend < .998
        ? `radial-gradient(ellipse at 56% 50%, black ${(blend * 127).toFixed(1)}%, transparent ${(54 + blend * 102).toFixed(1)}%)`
        : '';

      const start = order ? boundaries[order - 1] : 0;
      const drift = still ? 0 : clamp((scroll - start) / (height * 1.4), -.65, 1);
      const shake = still ? 0 : currentX * 11;
      const vertical = still ? 0 : currentY * 8;
      backdrop.style.transform = `translate3d(${drift * -13 - shake}px, ${drift * -14 - vertical}px, 0) scale(${1.055 + .045 * (drift + .65)})`;
      props.forEach((prop, layer) => {
        const depth = layer + 1;
        const shift = drift * (14 + depth * 10) + shake * (1 + depth * .37);
        const rise = drift * (9 + depth * 9) + vertical * depth;
        prop.style.transform = `translate3d(${shift}px, ${-rise}px, 0) rotate(${drift * (depth - 2) * 1.4}deg)`;
      });
    });
  }

  function placeActor(pose, x, y, blend, still) {
    const [anchor, foot, scale, turn, alpha, tilt] = pose;
    const breath = still ? 0 : Math.sin(clamp(currentScroll / height, 0, 18) * 3.1);
    const lift = Math.sin(blend * Math.PI);
    const px = anchor * width + x * 20;
    const py = foot * height + breath * 7 + y * 13 - lift * 29;
    actor.style.transform = `translate3d(${px}px, ${py}px, 0) rotate(${turn + lift * 3}deg) scale(${scale})`;
    actor.style.opacity = alpha;
    cape.style.transform = `translateX(50%) rotate(${tilt + breath * 1.6 + x * 2 + lift * 2}deg)`;
    orbit.style.transform = `translate3d(${(anchor - .5) * width + x * 7}px, ${y * 9 - blend * 14}px, 0) translate(-50%, -50%) scale(${.78 + scale * .22})`;
    orbit.style.opacity = reading.matches ? 0 : alpha * (.72 + Math.sin(blend * Math.PI) * .15);
  }

  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(render);
  }

  const year = document.querySelector('#year');
  year.textContent = new Date().getFullYear();
  root.classList.add('art-enhanced');
  measure();
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', measure, { passive: true });
  addEventListener('pageshow', () => {
    currentScroll = window.scrollY;
    measure();
  });
  window.visualViewport?.addEventListener('resize', measure, { passive: true });
  document.fonts?.ready.then(measure);
  stage.addEventListener('load', schedule, true);
  document.addEventListener('visibilitychange', schedule);
  reading.addEventListener('change', schedule);

  if (pointer.matches) {
    document.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || reading.matches) return;
      mouseX = clamp(event.clientX / width - .5, -.5, .5);
      mouseY = clamp(event.clientY / height - .5, -.5, .5);
      schedule();
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => {
      mouseX = mouseY = 0;
      schedule();
    });
  }

  document.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat ||
        event.target.closest('input, textarea, select, [contenteditable]') ||
        !/^[1-5]$/.test(event.key)) return;
    links[Number(event.key) - 1].click();
  });

  // Fast history/fragment restoration should start on the restored scene.
  addEventListener('popstate', () => {
    stationaryUntil = performance.now() + 180;
    schedule();
  });
})();
