(function () {
  if (!window.CDD.getAdminToken()) {
    window.location.href = '/admin-login.html';
    return;
  }

  const summaryEl = document.getElementById('adminSummary');
  const upCat = document.getElementById('upCat');
  const filterCat = document.getElementById('filterCat');
  const coverCat = document.getElementById('coverCat');
  const coverImage = document.getElementById('coverImage');
  const tbody = document.querySelector('#imgTable tbody');
  const editModal = document.getElementById('editModal');
  const editCat = document.getElementById('editCat');

  let categories = [];

  async function loadSummary() {
    const s = await window.CDD.api('/api/admin/summary', { useAdminToken: true });
    categories = s.categories;
    summaryEl.textContent = `${s.imageCount} image(s) · ${categories.length} categories`;

    upCat.innerHTML = '';
    filterCat.innerHTML = '<option value="">All categories</option>';
    coverCat.innerHTML = '';
    editCat.innerHTML = '';

    categories.forEach((c) => {
      const o = document.createElement('option');
      o.value = String(c.id);
      o.textContent = c.name;
      upCat.appendChild(o.cloneNode(true));
      editCat.appendChild(o);

      const fo = document.createElement('option');
      fo.value = c.slug;
      fo.textContent = c.name;
      filterCat.appendChild(fo);

      const co = document.createElement('option');
      co.value = String(c.id);
      co.textContent = c.name;
      coverCat.appendChild(co);
    });
    await refreshCoverImageOptions();
  }

  async function loadImages() {
    const slug = filterCat.value;
    const qs = slug ? `?category=${encodeURIComponent(slug)}` : '';
    const imgs = await window.CDD.api(`/api/admin/images${qs}`, { useAdminToken: true });
    tbody.innerHTML = '';
    imgs.forEach((img) => {
      const cat = categories.find((c) => c.id === img.categoryId);
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><img class="thumb" src="${img.url}" alt="" width="48" height="48" /></td>
        <td>${escapeHtml(img.title || '—')}</td>
        <td>${escapeHtml(cat ? cat.name : '')}</td>
        <td>${escapeHtml((img.tags || []).join(', '))}</td>
        <td>
          <button type="button" class="small-btn" data-edit="${img.id}">Edit</button>
          <button type="button" class="small-btn danger" data-del="${img.id}">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => openEdit(Number(btn.getAttribute('data-edit'))));
    });
    tbody.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => removeImg(Number(btn.getAttribute('data-del'))));
    });
  }

  async function refreshCoverImageOptions() {
    if (!coverCat.value && categories.length) {
      coverCat.value = String(categories[0].id);
    }
    const selectedCatId = Number(coverCat.value);
    if (!selectedCatId) {
      coverImage.innerHTML = '<option value="">Choose image</option>';
      return;
    }
    const selectedCat = categories.find((c) => c.id === selectedCatId);
    if (!selectedCat) return;
    const imgs = await window.CDD.api(
      `/api/admin/images?category=${encodeURIComponent(selectedCat.slug)}`,
      { useAdminToken: true }
    );
    coverImage.innerHTML = '<option value="">Choose image</option>';
    imgs.forEach((img) => {
      const op = document.createElement('option');
      op.value = String(img.id);
      op.textContent = img.title || `Image #${img.id}`;
      coverImage.appendChild(op);
    });
    if (selectedCat.coverImageId) {
      coverImage.value = String(selectedCat.coverImageId);
    }
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async function openEdit(id) {
    const img = await window.CDD.api(`/api/images/${id}`);
    if (!img) return;
    document.getElementById('editId').value = String(img.id);
    document.getElementById('editTitle').value = img.title || '';
    document.getElementById('editDesc').value = img.description || '';
    document.getElementById('editTags').value = (img.tags || []).join(', ');
    document.getElementById('editCat').value = String(img.categoryId);
    document.getElementById('editError').classList.add('hidden');
    editModal.classList.add('is-open');
  }

  function closeEdit() {
    editModal.classList.remove('is-open');
  }

  async function removeImg(id) {
    if (!confirm('Delete this image permanently?')) return;
    await window.CDD.api(`/api/admin/images/${id}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
    await loadImages();
    await loadSummary();
    await loadBeforeAfter().catch(() => {});
  }

  document.getElementById('uploadForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('uploadError');
    err.classList.add('hidden');
    const fd = new FormData();
    const file = document.getElementById('upFile').files[0];
    if (!file) return;
    fd.append('file', file);
    fd.append('title', document.getElementById('upTitle').value);
    fd.append('description', document.getElementById('upDesc').value);
    fd.append('categoryId', document.getElementById('upCat').value);
    fd.append('tags', document.getElementById('upTags').value);
    try {
      await window.CDD.api('/api/admin/images', {
        method: 'POST',
        body: fd,
        useAdminToken: true,
      });
      e.target.reset();
      await loadImages();
      await loadSummary();
      await loadBeforeAfter().catch(() => {});
    } catch (x) {
      err.textContent = x.message || 'Upload failed';
      err.classList.remove('hidden');
    }
  });

  document.getElementById('catForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('catError');
    err.classList.add('hidden');
    const name = document.getElementById('newCatName').value.trim();
    const slug = document.getElementById('newCatSlug').value.trim();
    try {
      await window.CDD.api('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name, slug }),
        useAdminToken: true,
      });
      e.target.reset();
      await loadSummary();
      await loadImages();
    } catch (x) {
      err.textContent = x.message || 'Could not add category';
      err.classList.remove('hidden');
    }
  });

  document.getElementById('coverForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('coverError');
    err.classList.add('hidden');
    const categoryId = Number(coverCat.value);
    const imageId = Number(coverImage.value);
    if (!categoryId || !imageId) {
      err.textContent = 'Choose both category and image.';
      err.classList.remove('hidden');
      return;
    }
    try {
      await window.CDD.api(`/api/admin/categories/${categoryId}/cover`, {
        method: 'PUT',
        body: JSON.stringify({ imageId }),
        useAdminToken: true,
      });
      await loadSummary();
      alert('Category cover updated.');
    } catch (x) {
      err.textContent = x.message || 'Could not set cover image';
      err.classList.remove('hidden');
    }
  });

  document.getElementById('editForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('editError');
    err.classList.add('hidden');
    const id = Number(document.getElementById('editId').value);
    const body = {
      title: document.getElementById('editTitle').value,
      description: document.getElementById('editDesc').value,
      categoryId: Number(document.getElementById('editCat').value),
      tags: document.getElementById('editTags').value,
    };
    try {
      await window.CDD.api(`/api/admin/images/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
        useAdminToken: true,
      });
      closeEdit();
      await loadImages();
      await loadSummary();
      await loadBeforeAfter().catch(() => {});
    } catch (x) {
      err.textContent = x.message || 'Save failed';
      err.classList.remove('hidden');
    }
  });

  document.getElementById('editClose').addEventListener('click', closeEdit);
  editModal.addEventListener('click', (e) => {
    if (e.target === editModal) closeEdit();
  });

  document.getElementById('filterCat').addEventListener('change', loadImages);
  coverCat.addEventListener('change', () => {
    refreshCoverImageOptions().catch(() => {});
  });

  // --- Before & After ---
  // Before: file from the computer. After: existing gallery image.
  const baPicker = document.getElementById('baPicker');
  const baError = document.getElementById('baError');
  const baStatus = document.getElementById('baStatus');
  const baFile = document.getElementById('baBeforeFile');
  const ba = { before: null, after: null, newFile: null };
  let baImages = [];
  let baObjectUrl = null;

  function renderBaSlot(el, url, label) {
    el.innerHTML = url ? `<img src="${url}" alt="" /><span>${escapeHtml(label)}</span>` : 'Not selected';
    el.classList.toggle('has-image', !!url);
  }

  function renderBa() {
    if (baObjectUrl) {
      URL.revokeObjectURL(baObjectUrl);
      baObjectUrl = null;
    }
    if (ba.newFile) {
      baObjectUrl = URL.createObjectURL(ba.newFile);
      renderBaSlot(document.getElementById('baPreviewBefore'), baObjectUrl, ba.newFile.name);
    } else {
      renderBaSlot(
        document.getElementById('baPreviewBefore'),
        ba.before && ba.before.url,
        'Current Before image'
      );
    }
    renderBaSlot(
      document.getElementById('baPreviewAfter'),
      ba.after && ba.after.url,
      ba.after ? ba.after.title || `Image #${ba.after.id}` : ''
    );
    baPicker.innerHTML = '';
    baImages.forEach((img) => {
      const isAfter = ba.after && ba.after.id === img.id;
      const item = document.createElement('div');
      item.className = 'ba-item' + (isAfter ? ' is-selected' : '');
      item.innerHTML = `
        <img src="${img.url}" alt="" loading="lazy" />
        <span class="ba-item__title">${escapeHtml(img.title || `Image #${img.id}`)}</span>
        <div class="ba-item__btns">
          <button type="button" class="small-btn${isAfter ? ' is-active' : ''}" data-ba-after="${img.id}">${isAfter ? 'Selected' : 'Use as After'}</button>
        </div>`;
      baPicker.appendChild(item);
    });
  }

  async function loadBeforeAfter() {
    baImages = await window.CDD.api('/api/admin/images', { useAdminToken: true });
    const cur = await window.CDD.api('/api/admin/before-after', { useAdminToken: true });
    ba.before = cur.before;
    ba.after = cur.after;
    ba.newFile = null;
    baFile.value = '';
    renderBa();
  }

  function baMsg(el, text) {
    baError.classList.add('hidden');
    baStatus.classList.add('hidden');
    if (text) {
      el.textContent = text;
      el.classList.remove('hidden');
    }
  }

  baFile.addEventListener('change', () => {
    ba.newFile = baFile.files[0] || null;
    baMsg(null);
    renderBa();
  });

  baPicker.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ba-after]');
    if (!btn) return;
    ba.after = baImages.find((i) => i.id === Number(btn.getAttribute('data-ba-after'))) || null;
    baMsg(null);
    renderBa();
  });

  document.getElementById('baSave').addEventListener('click', async () => {
    baMsg(null);
    if (!ba.newFile && !ba.before) {
      return baMsg(baError, 'Choose a Before image file from your computer.');
    }
    if (!ba.after) return baMsg(baError, 'Select an After image from the gallery.');
    const fd = new FormData();
    if (ba.newFile) fd.append('before', ba.newFile);
    fd.append('afterImageId', String(ba.after.id));
    try {
      await window.CDD.api('/api/admin/before-after', { method: 'PUT', body: fd, useAdminToken: true });
      await loadBeforeAfter();
      baMsg(baStatus, 'Saved. Before & After is now live on the home page.');
    } catch (x) {
      baMsg(baError, x.message || 'Could not save');
    }
  });

  document.getElementById('baClear').addEventListener('click', async () => {
    if (!confirm('Remove the Before & After section from the home page?')) return;
    baMsg(null);
    try {
      await window.CDD.api('/api/admin/before-after', { method: 'DELETE', useAdminToken: true });
      await loadBeforeAfter();
      baMsg(baStatus, 'Cleared. The section is hidden on the home page.');
    } catch (x) {
      baMsg(baError, x.message || 'Could not clear');
    }
  });

  document.getElementById('adminLogout').addEventListener('click', () => {
    window.CDD.setAdminToken(null);
    window.location.href = '/admin-login.html';
  });

  loadSummary()
    .then(loadImages)
    .then(loadBeforeAfter)
    .catch((e) => {
      if (e.status === 401) {
        window.CDD.setAdminToken(null);
        window.location.href = '/admin-login.html';
      } else {
        summaryEl.textContent = e.message || 'Error';
      }
    });
})();
