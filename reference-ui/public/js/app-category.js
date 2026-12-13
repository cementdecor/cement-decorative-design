(function () {
  const params = new URLSearchParams(window.location.search);
  const slug = params.get('slug') || '';
  const galleryEl = document.getElementById('categoryGallery');
  const titleEl = document.getElementById('categoryTitle');

  async function boot() {
    await window.CDD.loadConfig();
    if (!slug) {
      titleEl.textContent = 'Category';
      window.CDD.gallery.renderGallery(galleryEl, [], () => {});
      return;
    }

    const cats = await window.CDD.api('/api/categories');
    const cat = cats.find((c) => c.slug === slug);
    titleEl.textContent = cat ? cat.name : slug;

    const images = await window.CDD.api(
      `/api/images?category=${encodeURIComponent(slug)}`
    );
    window.CDD.gallery.renderGallery(galleryEl, images, (img) => {
      window.CDD.gallery.openDetailModal(img);
    });
  }

  boot().catch(console.error);
})();
