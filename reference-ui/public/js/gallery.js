(function () {
  function el(html) {
    const d = document.createElement('div');
    d.innerHTML = html.trim();
    return d.firstChild;
  }

  function renderGallery(container, images, onPick) {
    container.innerHTML = '';
    if (!images.length) {
      container.innerHTML =
        '<p class="empty-state">No images yet. Check back soon.</p>';
      return;
    }
    images.forEach((img) => {
      const item = el(`
        <article class="gallery-item" data-id="${img.id}">
          <img src="${img.url}" alt="${escapeAttr(img.title || 'Design')}" loading="lazy" width="400" height="500" />
          <div class="gallery-item__cap">${escapeHtml(img.title || '')}</div>
        </article>
      `);
      item.addEventListener('click', () => onPick(img));
      container.appendChild(item);
    });
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, '&quot;');
  }

  async function openDetailModal(image) {
    await window.CDD.loadConfig();
    const backdrop = document.getElementById('detailModal');
    const hero = document.getElementById('detailHeroImg');
    const title = document.getElementById('detailTitle');
    const desc = document.getElementById('detailDesc');
    const similar = document.getElementById('detailSimilar');

    hero.src = image.url;
    hero.alt = image.title || 'Design';
    title.textContent = image.title || 'Untitled';
    const tagStr =
      image.tags && image.tags.length
        ? image.tags.join(' · ')
        : 'Same category & matching tags';
    desc.textContent = tagStr;

    backdrop.classList.add('is-open');
    document.body.style.overflow = 'hidden';

    similar.innerHTML =
      '<p class="empty-state" style="padding:1rem">Loading similar designs…</p>';

    try {
      const sim = await window.CDD.api(
        `/api/images/${image.id}/similar?limit=16`
      );
      similar.innerHTML = '';
      if (!sim.length) {
        similar.innerHTML =
          '<p class="empty-state" style="padding:1rem">No similar items in this category yet.</p>';
      } else {
        const grid = document.createElement('div');
        grid.className = 'similar-grid';
        sim.forEach((s) => {
          const tile = el(`
            <div class="tile" data-sim-id="${s.id}">
              <img src="${s.url}" alt="" loading="lazy" />
            </div>
          `);
          tile.addEventListener('click', async () => {
            const full = await window.CDD.api(`/api/images/${s.id}`);
            await openDetailModal(full);
          });
          grid.appendChild(tile);
        });
        similar.appendChild(grid);
      }
    } catch {
      similar.innerHTML =
        '<p class="empty-state">Could not load similar images.</p>';
    }

    const shareBtn = document.getElementById('detailShare');
    const favBtn = document.getElementById('detailFavorite');
    const commentBtn = document.getElementById('detailComment');
    const feedbackBtn = document.getElementById('detailFeedback');

    const siteUrl = window.CDD.config.siteUrl || window.location.origin;
    const shareUrl = `${siteUrl.replace(/\/$/, '')}/index.html?openImage=${image.id}`;

    shareBtn.onclick = () => {
      const msg = `Check this cement design: ${shareUrl}`;
      window.open(window.CDD.whatsappLink(msg), '_blank', 'noopener');
    };

    const shareIcon = document.getElementById('detailShareIcon');
    if (shareIcon) {
      shareIcon.onclick = async () => {
        const data = { title: image.title || 'Cement design', url: shareUrl };
        try {
          if (navigator.share) {
            await navigator.share(data);
            return;
          }
          await navigator.clipboard.writeText(shareUrl);
          alert('Link copied.');
        } catch (e) {
          if (e && e.name === 'AbortError') return;
          window.prompt('Copy this link:', shareUrl);
        }
      };
    }

    favBtn.onclick = window.CDD.requireLogin(async () => {
      try {
        await window.CDD.api(`/api/images/${image.id}/favorite`, {
          method: 'POST',
        });
        alert('Saved to favorites.');
      } catch (e) {
        alert(e.message || 'Could not save');
      }
    });

    commentBtn.onclick = window.CDD.requireLogin(() => {
      const text = prompt('Write a comment:');
      if (!text || !text.trim()) return;
      window.CDD
        .api(`/api/images/${image.id}/comments`, {
          method: 'POST',
          body: JSON.stringify({ body: text.trim() }),
        })
        .then(() => alert('Comment posted.'))
        .catch((e) => alert(e.message || 'Failed'));
    });

    feedbackBtn.onclick = window.CDD.requireLogin(() => {
      const text = prompt('Your feedback:');
      if (!text || !text.trim()) return;
      window.CDD
        .api('/api/feedback', {
          method: 'POST',
          body: JSON.stringify({ message: text.trim() }),
        })
        .then(() => alert('Thank you for your feedback.'))
        .catch((e) => alert(e.message || 'Failed'));
    });
  }

  function closeDetailModal() {
    const backdrop = document.getElementById('detailModal');
    if (backdrop) {
      backdrop.classList.remove('is-open');
      document.body.style.overflow = '';
    }
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('openImage')) {
        url.searchParams.delete('openImage');
        window.history.replaceState({}, '', url);
      }
    } catch {
      /* ignore */
    }
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-detail]')) closeDetailModal();
    const bd = document.getElementById('detailModal');
    if (e.target === bd) closeDetailModal();
  });

  window.CDD.gallery = { renderGallery, openDetailModal, closeDetailModal };
})();
