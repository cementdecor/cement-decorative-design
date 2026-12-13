(function () {
  const TOKEN_KEY = 'cdd_user_token';
  const ADMIN_TOKEN_KEY = 'cdd_admin_token';

  window.CDD = {
    getToken() {
      return localStorage.getItem(TOKEN_KEY);
    },
    setToken(t) {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    },
    getAdminToken() {
      return localStorage.getItem(ADMIN_TOKEN_KEY);
    },
    setAdminToken(t) {
      if (t) localStorage.setItem(ADMIN_TOKEN_KEY, t);
      else localStorage.removeItem(ADMIN_TOKEN_KEY);
    },
    api(path, opts = {}) {
      const headers = { ...(opts.headers || {}) };
      let t;
      if (opts.useAdminToken) t = window.CDD.getAdminToken();
      else t = window.CDD.getToken();
      if (t) headers.Authorization = `Bearer ${t}`;
      const body = opts.body;
      if (body && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
      }
      return fetch(path, { ...opts, headers, body }).then(async (r) => {
        const ct = r.headers.get('content-type');
        const data = ct && ct.includes('json') ? await r.json() : await r.text();
        if (!r.ok) {
          const err = new Error(data.error || data || r.statusText);
          err.status = r.status;
          err.data = data;
          throw err;
        }
        return data;
      });
    },
    config: null,
    async loadConfig() {
      if (this.config) return this.config;
      this.config = await this.api('/api/config');
      return this.config;
    },
    whatsappLink(message) {
      const num = (this.config && this.config.whatsappNumber) || '919876543210';
      const text = encodeURIComponent(message);
      return `https://wa.me/${num}?text=${text}`;
    },
  };

  // Footer contact links come from /api/config.
  window.CDD.initFooterContacts = async function initFooterContacts() {
    document.querySelectorAll('[data-year]').forEach((e) => (e.textContent = new Date().getFullYear()));
    if (!document.querySelector('.site-footer')) return;
    try {
      const cfg = await window.CDD.loadConfig();
      const msg = encodeURIComponent('Hello, I would like to discuss a cement design project.');
      document.querySelectorAll('[data-footer-wa]').forEach((a) => {
        a.href = `https://wa.me/${cfg.whatsappNumber}?text=${msg}`;
      });
      if (cfg.phoneNumber) {
        const digits = String(cfg.phoneNumber).replace(/\D/g, '');
        document.querySelectorAll('[data-footer-call]').forEach((a) => (a.href = `tel:+${digits}`));
        document.querySelectorAll('[data-footer-phone]').forEach((e) => (e.textContent = `+${digits}`));
      }
      const addr = document.querySelector('[data-footer-address]');
      if (addr && cfg.address) addr.textContent = cfg.address;
      [['[data-footer-fb]', cfg.facebookUrl], ['[data-footer-ig]', cfg.instagramUrl]].forEach(([sel, url]) => {
        const a = document.querySelector(sel);
        if (a && /^https?:\/\//i.test(url || '')) {
          a.href = url;
          a.classList.remove('hidden');
        }
      });
    } catch {
      /* keep defaults */
    }
  };
  document.addEventListener('DOMContentLoaded', () => window.CDD.initFooterContacts());

  window.CDD.openAuthModal = function openAuthModal() {
    const el = document.getElementById('authModal');
    if (el) el.classList.add('is-open');
  };

  window.CDD.closeAuthModal = function closeAuthModal() {
    const el = document.getElementById('authModal');
    if (el) el.classList.remove('is-open');
  };

  window.CDD.requireLogin = function requireLogin(fn) {
    return function (...args) {
      if (!window.CDD.getToken()) {
        window.CDD.openAuthModal();
        return;
      }
      return fn.apply(this, args);
    };
  };

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-close-auth]');
    if (t) window.CDD.closeAuthModal();
  });
})();
