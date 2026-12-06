(() => {
  const screen = document.querySelector('#loginScreen');
  const slides = [...screen.querySelectorAll('.login-bg-slide')];
  const dots = [...screen.querySelectorAll('[data-login-photo]')];
  const counter = document.querySelector('#loginPhotoCounter');
  const pause = document.querySelector('#loginPhotoPause');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0, paused = motion.matches, timer;
  function schedule() {
    clearTimeout(timer);
    if (!paused && !document.hidden && !screen.hidden) timer = setTimeout(() => select((index + 1) % slides.length), 7000);
  }
  function updatePause() {
    screen.querySelector('.login-scene').classList.toggle('is-paused', paused);
    pause.setAttribute('aria-pressed', String(paused));
    pause.setAttribute('aria-label', paused ? 'Resume background rotation' : 'Pause background rotation');
    pause.innerHTML = `<svg${paused ? ' class="fill-icon"' : ''}><use href="${paused ? '#i-play' : '#i-pause'}"/></svg>`;
  }
  function select(next) {
    index = next;
    slides.forEach((slide, i) => slide.classList.toggle('is-current', i === index));
    dots.forEach((dot, i) => { dot.classList.toggle('is-current', i === index); dot.setAttribute('aria-pressed', String(i === index)); });
    counter.replaceChildren(document.createTextNode(String(index + 1).padStart(2, '0') + ' '));
    const total = document.createElement('span'); total.textContent = '/ ' + String(slides.length).padStart(2, '0'); counter.append(total);
    schedule();
  }
  function preloadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(url);
      img.onerror = reject;
      img.src = url;
    });
  }
  async function loadImgflipSlides() {
    try {
      const response = await fetch(`/api/login-slides?count=${slides.length}`, { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data?.slides) || !data.slides.length) return;
      data.slides.slice(0, slides.length).forEach((item, i) => {
        if (!item || typeof item.url !== 'string' || !/^https:\/\//i.test(item.url)) return;
        preloadImage(item.url).then(url => {
          slides[i].style.backgroundImage = `url("${url.replace(/"/g, '%22')}")`;
          slides[i].style.backgroundPosition = 'center center';
          if (dots[i] && item.name) dots[i].setAttribute('aria-label', `Show photo ${i + 1}: ${item.name}`);
        }).catch(() => {});
      });
    } catch {}
  }
  pause.addEventListener('click', () => { paused = !paused; updatePause(); schedule(); });
  document.querySelector('#loginPhotoNext').addEventListener('click', () => select((index + 1) % slides.length));
  dots.forEach((dot, i) => dot.addEventListener('click', () => select(i)));
  document.addEventListener('visibilitychange', schedule);
  new MutationObserver(schedule).observe(screen, { attributes: true, attributeFilter: ['hidden'] });
  motion.addEventListener('change', event => { paused = event.matches; updatePause(); schedule(); });
  updatePause(); schedule(); loadImgflipSlides();
})();
