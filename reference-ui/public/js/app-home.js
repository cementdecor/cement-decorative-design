(function () {
  const galleryEl = document.getElementById('mainGallery');
  const searchInput = document.getElementById('searchInput');
  const categoryTrack = document.getElementById('categoryTrack');
  const aboutOverlay = document.getElementById('aboutOverlay');
  const viewGalleryBtn = document.getElementById('viewGalleryBtn');
  let aboutOpen = false;

  function scrollToMain() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const logoBtn = document.querySelector('[data-logo]');
  if (logoBtn && aboutOverlay) {
    logoBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!aboutOpen) {
        aboutOverlay.classList.add('is-open');
        aboutOpen = true;
      } else {
        aboutOverlay.classList.remove('is-open');
        aboutOpen = false;
        scrollToMain();
      }
    });
  }

  // About page: Back returns to the page underneath; Home reloads the home page.
  const aboutBack = document.querySelector('[data-about-back]');
  if (aboutBack && aboutOverlay) {
    aboutBack.addEventListener('click', () => {
      aboutOverlay.classList.remove('is-open');
      aboutOpen = false;
    });
  }
  const aboutHome = document.querySelector('[data-about-home]');
  if (aboutHome) {
    aboutHome.addEventListener('click', () => {
      aboutOpen = false;
      if (aboutOverlay) aboutOverlay.classList.remove('is-open');
      window.location.href = '/index.html';
    });
  }

  const homeBtn = document.querySelector('[data-home]');
  if (homeBtn) {
    homeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      aboutOpen = false;
      if (aboutOverlay) aboutOverlay.classList.remove('is-open');
      window.location.href = '/index.html';
    });
  }

  if (viewGalleryBtn) {
    viewGalleryBtn.addEventListener('click', () => {
      const target = document.getElementById('galleryStart');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  async function loadGallery(q) {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    const path = `/api/images${qs.toString() ? `?${qs}` : ''}`;
    const images = await window.CDD.api(path);
    window.CDD.gallery.renderGallery(galleryEl, images, (img) => {
      window.CDD.gallery.openDetailModal(img);
      const url = new URL(window.location.href);
      url.searchParams.set('openImage', String(img.id));
      window.history.replaceState({}, '', url);
    });
  }

  let searchTimer;
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => loadGallery(searchInput.value.trim()), 320);
    });
  }

  function initCarouselNav() {
    const prev = document.querySelector('[data-carousel-prev]');
    const next = document.querySelector('[data-carousel-next]');
    if (!categoryTrack || !prev || !next) return;
    prev.addEventListener('click', () => {
      categoryTrack.scrollBy({ left: -220, behavior: 'smooth' });
    });
    next.addEventListener('click', () => {
      categoryTrack.scrollBy({ left: 220, behavior: 'smooth' });
    });
  }

  async function initCategories() {
    const cats = await window.CDD.api('/api/categories');
    if (!categoryTrack) return;
    categoryTrack.innerHTML = '';
    cats.forEach((c) => {
      const a = document.createElement('a');
      a.href = `/category.html?slug=${encodeURIComponent(c.slug)}`;
      a.className = 'category-story';
      const coverUrl = c.coverImageUrl || '/assets/logo.png';
      a.innerHTML = `
        <span class="category-story__image-wrap">
          <img class="category-story__image" src="${coverUrl}" alt="${c.name}" loading="lazy" />
        </span>
        <span class="category-story__name">${c.name}</span>
      `;
      categoryTrack.appendChild(a);
    });
  }

  function initBaSlider() {
    const box = document.getElementById('baCompare');
    const handle = document.getElementById('baHandle');
    if (!box || box.dataset.ready) return;
    box.dataset.ready = '1';
    const set = (pct) => {
      const p = Math.max(0, Math.min(100, pct));
      box.style.setProperty('--ba-pos', p + '%');
      handle.setAttribute('aria-valuenow', Math.round(p));
    };
    const fromEvent = (e) => {
      const r = box.getBoundingClientRect();
      set(((e.clientX - r.left) / r.width) * 100);
    };
    let dragging = false;
    box.addEventListener('pointerdown', (e) => {
      dragging = true;
      box.setPointerCapture(e.pointerId);
      fromEvent(e);
    });
    box.addEventListener('pointermove', (e) => dragging && fromEvent(e));
    ['pointerup', 'pointercancel'].forEach((t) => box.addEventListener(t, () => (dragging = false)));
    handle.addEventListener('keydown', (e) => {
      const cur = Number(handle.getAttribute('aria-valuenow')) || 50;
      if (e.key === 'ArrowLeft') { set(cur - 5); e.preventDefault(); }
      if (e.key === 'ArrowRight') { set(cur + 5); e.preventDefault(); }
    });
  }

  async function initBeforeAfter() {
    const section = document.getElementById('beforeAfterSection');
    if (!section) return;
    try {
      const d = await window.CDD.api('/api/before-after');
      if (d.before && d.after) {
        document.getElementById('baBeforeImg').src = d.before.url;
        document.getElementById('baAfterImg').src = d.after.url;
        section.classList.remove('hidden');
        initBaSlider();
      } else {
        section.classList.add('hidden');
      }
    } catch {
      section.classList.add('hidden');
    }
  }

  async function boot() {
    await window.CDD.loadConfig();
    await initCategories();
    initBeforeAfter();
    initCarouselNav();
    await loadGallery('');

    const params = new URLSearchParams(window.location.search);
    const oid = params.get('openImage');
    if (oid) {
      try {
        const img = await window.CDD.api(`/api/images/${oid}`);
        window.CDD.gallery.openDetailModal(img);
      } catch {
        /* ignore */
      }
    }
  }

  boot().catch(console.error);
})();
