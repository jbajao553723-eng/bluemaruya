(() => {
  const screen = document.querySelector('#loginScreen');
  const slots = [...screen.querySelectorAll('.login-bg-slide')];
  const dots = [...screen.querySelectorAll('[data-login-photo]')];
  const counter = document.querySelector('#loginPhotoCounter');
  const pause = document.querySelector('#loginPhotoPause');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let playlist = [];
  let index = 0;
  let activeSlot = 0;
  let paused = motion.matches;
  let timer;
  const preloaded = new Map();

  function totalCount() {
    return playlist.length || slots.length;
  }

  function shuffle(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function preloadImage(url) {
    if (preloaded.has(url)) return preloaded.get(url);
    const task = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(url);
      img.onerror = reject;
      img.src = url;
    });
    preloaded.set(url, task);
    return task;
  }

  function warmUpcoming(fromIndex) {
    if (!playlist.length) return;
    for (let step = 1; step <= 3; step++) {
      const item = playlist[(fromIndex + step) % playlist.length];
      if (item?.url) preloadImage(item.url).catch(() => {});
    }
  }

  function schedule() {
    clearTimeout(timer);
    if (!paused && !document.hidden && !screen.hidden) {
      timer = setTimeout(() => nextSlide(), 7000);
    }
  }

  function updatePause() {
    screen.querySelector('.login-scene').classList.toggle('is-paused', paused);
    pause.setAttribute('aria-pressed', String(paused));
    pause.setAttribute('aria-label', paused ? 'Resume background rotation' : 'Pause background rotation');
    pause.innerHTML = `<svg${paused ? ' class="fill-icon"' : ''}><use href="${paused ? '#i-play' : '#i-pause'}"/></svg>`;
  }

  function updateIndicators() {
    const total = totalCount();
    const dotIndex = dots.length ? index % dots.length : 0;
    dots.forEach((dot, i) => {
      dot.classList.toggle('is-current', i === dotIndex);
      dot.setAttribute('aria-pressed', String(i === dotIndex));
    });
    counter.replaceChildren(document.createTextNode(String(index + 1).padStart(2, '0') + ' '));
    const totalEl = document.createElement('span');
    totalEl.textContent = '/ ' + String(total).padStart(2, '0');
    counter.append(totalEl);
  }

  function applySlot(slotIndex, item) {
    const slot = slots[slotIndex];
    if (!slot || !item?.url) return;
    slot.style.backgroundImage = `url("${item.url.replace(/"/g, '%22')}")`;
    slot.style.backgroundPosition = 'center center';
  }

  function select(nextIndex) {
    const total = totalCount();
    if (!total) return;
    index = ((nextIndex % total) + total) % total;

    if (playlist.length) {
      const item = playlist[index];
      const nextSlot = (activeSlot + 1) % slots.length;
      const targetIndex = index;
      preloadImage(item.url).then(() => {
        if (index !== targetIndex) return;
        applySlot(nextSlot, item);
        activeSlot = nextSlot;
        slots.forEach((slot, i) => slot.classList.toggle('is-current', i === activeSlot));
        warmUpcoming(index);
      }).catch(() => {});
    } else {
      activeSlot = index % slots.length;
      slots.forEach((slot, i) => slot.classList.toggle('is-current', i === activeSlot));
    }

    updateIndicators();
    schedule();
  }

  function nextSlide() {
    if (playlist.length && index + 1 >= playlist.length) {
      playlist = shuffle(playlist);
      select(0);
      return;
    }
    select(index + 1);
  }

  async function loadImgflipSlides() {
    try {
      const response = await fetch('/api/login-slides?count=all', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data?.slides) || !data.slides.length) return;
      const valid = data.slides.filter(item => item && typeof item.url === 'string' && /^https:\/\//i.test(item.url));
      if (!valid.length) return;
      playlist = valid;
      index = 0;
      const first = playlist[0];
      preloadImage(first.url).then(() => {
        applySlot(activeSlot, first);
        slots.forEach((slot, i) => slot.classList.toggle('is-current', i === activeSlot));
        updateIndicators();
        warmUpcoming(0);
      }).catch(() => {});
    } catch {}
  }

  pause.addEventListener('click', () => { paused = !paused; updatePause(); schedule(); });
  document.querySelector('#loginPhotoNext').addEventListener('click', () => nextSlide());
  dots.forEach((dot, i) => dot.addEventListener('click', () => {
    if (playlist.length) {
      const pageStart = Math.floor(index / dots.length) * dots.length;
      select(pageStart + i);
    } else {
      select(i);
    }
  }));
  document.addEventListener('visibilitychange', schedule);
  new MutationObserver(schedule).observe(screen, { attributes: true, attributeFilter: ['hidden'] });
  motion.addEventListener('change', event => { paused = event.matches; updatePause(); schedule(); });
  updatePause();
  updateIndicators();
  schedule();
  loadImgflipSlides();
})();
