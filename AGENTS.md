# AGENTS.md — Cement Decorative Design Rebuild
**Directive:** Keep the layout, light aesthetic, and ideas from old `public/` files, modernized with **Tailwind CSS** for future UI edits. Discard `server/`, `data/`, `scripts/`, `.env`. Build a secure backend at $0 on current free plans.
**Rule:** Do one phase at a time. Test, summarize, and **STOP AND WAIT FOR MY APPROVAL**.

## 0. Owner Questions (Ask First — Never Invent)
Use `[PLACEHOLDER]` until confirmed:
1. **Brand & Artisan:** Studio name, artisan name, real portrait, bio, verified years of experience.
2. **Contact & Socials:** WhatsApp, phone, address, hours, Facebook/Instagram URLs, legal email.
3. **Admin Email:** Single Google email for `role = 'admin'`.
4. **Categories:** Keep defaults (*Ceiling Design, Pillar Design, Wall Design, Mural Art, Elevation Design*) or edit?

## Architecture, Security & v2 Feed
* **Stack:** Next.js (App Router, TS) + **Tailwind CSS** + **Supabase** (Postgres, `@supabase/ssr` Google Auth, RLS) + **Cloudinary** (CDN/uploads) + **Cloudflare Workers** via `@opennextjs/cloudflare` (`middleware.ts`, not `proxy.ts` or old Pages adapter).
* **UI Tokens (`styles.css`):** `#fafafa` bg, `#fff` surface, `#1a1a1a` text, `#5c5c5c` muted, `#e8e8e8` border, `#2d2d2d` accent, `12px` radius; sticky blurred header, category carousel, Before/After slider, modal, About overlay.
* **Modular Wrappers:** Isolate services in `src/lib/supabase/`, `src/lib/cloudinary.ts`, `src/lib/feed.ts`, `src/lib/config.ts`.
* **v2 Personalized Feed (Schema-Ready Only):** Do **not** rank by favorites in v1; prep DB + `src/lib/feed.ts` so v2 needs zero migrations: lowercase `images.tags text[]` + `GIN` index; index `images(category_id, created_at DESC)`, `favorites(user_id, created_at DESC)`, and `favorites(image_id)`.
* **Security:** Google OAuth via `@supabase/ssr` cookies (no `/signup`/JWT/`localStorage`); keep service/Cloudinary secrets server-only; RLS on all tables + `BEFORE UPDATE` trigger blocking `role` edits from `anon`/`authenticated` roles only (SQL Editor works); `display_name` from Google `full_name` (fallback `"Guest"`, never email/phone); length checks (`comments` 1–500, `feedback` 1–1000); headers in `next.config.ts`; zero `public/uploads`.

## Free Plan Limits & Cost Flags (Dec 2026)
| Service | Free Plan Limits | Cost / Risk Flag |
| --- | --- | --- |
| **Cloudflare Workers** | Unlimited static assets, 100K Worker req/day (10 ms CPU/req), **commercial OK** | Keep `/` cached, routes <10 ms CPU. Paid: **$5/mo**. |
| **Supabase Free** | 500 MB Postgres (text only), 50K MAU, unlimited API calls, no card | **Pauses after 7d idle** (3d ping in Ph 8). Built-in SMTP is team-only (2/hr) → **Google OAuth only**. Pro: **$25/mo**. |
| **Cloudinary Free** | 25 credits/mo (1 credit = 1 GB storage/bandwidth or 1K transforms), no card | Use only **3 presets** (`w_480`, `w_1600`, `w_1200,f_jpg`) + ≤2000px client resize + `unoptimized` `<img>`. Plus: **$89/mo**. |
| **Domain** | `*.workers.dev` = **$0 on current free plan** (HTTPS) | Custom `.in`/`.com` **costs ~₹550–₹950/yr**. Plans can change. |

## Phase 1: Setup, Design Styles, Header, Footer & Test Deploy
* **Goal:** Scaffold Next.js + Tailwind + `@opennextjs/cloudflare`, Header/Footer, and test Workers deploy early.
* **Tasks:**
1. Init Next.js (App Router, TS, Tailwind) + `@opennextjs/cloudflare` + `wrangler.jsonc`; copy `logo.png` & `logo.svg`.
2. Set Tailwind theme tokens, security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, CSP) in `next.config.ts`, and `src/lib/config.ts`.
3. Build sticky blurred `Header` (logo opens About, Home, Search slot, Contact, Sign In) and 4-column `Footer` (brand, links, WhatsApp/call/social pills, hours, `/privacy`, `/terms`).
* **Files:** `package.json`, `next.config.ts`, `wrangler.jsonc`, `src/app/layout.tsx`, `src/app/globals.css`, `src/lib/config.ts`, `src/components/Header.tsx`, `src/components/Footer.tsx`, `.env.example`.
* **Manual Steps:** Create **private** GitHub repo; create Cloudflare account; deploy test build to `*.workers.dev`; create `.env.local`.
* **Test:** Live `*.workers.dev` loads with HTTPS + security headers, responsive UI & footer links work.
**STOP AND WAIT FOR MY APPROVAL.**

## Phase 2: Database Tables, RLS & Security Tests
* **Goal:** Create 8-table v2-ready Postgres schema + strict RLS; verify zero unauthorized writes/PII leaks.
* **Tasks:**
1. SQL: `profiles` (`id` FK `auth.users`, `display_name`, `role` `user|admin`), `categories` (`id`, `name`, `slug` unique, `sort_order`, `cover_image_id` FK `images` `ON DELETE SET NULL`), `images` (`id`, `cloudinary_public_id`, `width`, `height`, `title`, `description`, `category_id` FK `RESTRICT`, `tags text[]`, `created_at`), `favorites` (PK `user_id,image_id`, `CASCADE`), `comments` (`body` 1..500, `CASCADE`), `feedback` (`message` 1..1000, `CASCADE`), singleton `before_after` (`id=1`, `before_public_id`, `before_width`, `before_height`, `after_image_id` `SET NULL`).
2. v2 feed indexes: `GIN(tags)`, `images(category_id, created_at DESC)`, `favorites(user_id, created_at DESC)`, `favorites(image_id)`.
3. Triggers/views: signup trigger (`role='user'`, Google `full_name` or `"Guest"`), `BEFORE UPDATE` blocking `role` edits from `anon`/`authenticated` roles only (SQL Editor works), read-only `public_comments` view (`id`, `image_id`, `display_name`, `body`, `created_at`), `get_site_stats()` `SECURITY DEFINER` RPC, seed 5 categories.
4. RLS: public read catalog/`before_after`/`public_comments`; users read own `profiles`, manage own favorites/comments, insert feedback; admins write catalog, read feedback, read/delete any comment.
* **Files:** `supabase/migrations/001_schema_rls.sql`, `supabase/tests/rls_security.sql`, `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`.
* **Manual Steps:** Create Supabase project (`ap-south-1`), add URL/Anon key to `.env.local`, run `001_schema_rls.sql`.
* **Test:** `rls_security.sql`: anon blocked on writes/`feedback`, users blocked on `role`/others' comments, over-length fails, `public_comments` leaks no PII, `get_site_stats()` works anon.
**STOP AND WAIT FOR MY APPROVAL.**

## Phase 3: Google Auth, Admin Guard & Image Upload Functions
* **Goal:** Wire Google OAuth + admin guard so Cloudinary upload/delete routes can be tested immediately.
* **Tasks:**
1. Build `/login`, `/auth/callback`, `AuthModal` (Google only, no `/signup`), and `src/middleware.ts` session refresh + `/admin` guard.
2. Build `src/lib/cloudinary.ts` (`getFeedThumbUrl` `w_480,c_limit,f_auto,q_auto:eco`, `getHdUrl` `w_1600,c_limit,f_auto,q_auto:best`, `getOgImageUrl` `w_1200,c_limit,f_jpg,q_auto`) & `src/lib/cloudinary.server.ts` (`deleteCloudinaryImage`).
3. Build admin-only `POST /api/admin/cloudinary-sign` (`cement-designs/`), `DELETE /api/admin/cloudinary-delete`, and `src/lib/compressImage.ts` (≤2000px WebP).
* **Files:** `src/middleware.ts`, `src/app/login/page.tsx`, `src/app/auth/callback/route.ts`, `src/components/AuthModal.tsx`, `src/lib/cloudinary.ts`, `src/lib/cloudinary.server.ts`, `src/lib/compressImage.ts`, `src/app/api/admin/cloudinary-sign/route.ts`, `src/app/api/admin/cloudinary-delete/route.ts`.
* **Manual Steps:** Enable Google OAuth; sign in as admin & run `UPDATE profiles SET role='admin' WHERE id='<uid>';`; add Cloudinary keys to `.env.local`.
* **Test:** Normal user gets `403` on sign/delete; admin upload + delete removes file from Cloudinary.
**STOP AND WAIT FOR MY APPROVAL.**

## Phase 4: Admin Dashboard
* **Goal:** Build protected `/admin` CMS with all old features + Feedback/Comments moderation.
* **Tasks:**
1. Build `/admin` server role-checked layout + dashboard: live stats, **Upload Design** (compress → Cloudinary → Supabase with lowercase `tags[]`, `width`, `height`), **Categories** (add/delete if empty + set cover from same category), **Before/After** (upload Before + pick gallery After + clear), **Image Table** (filter, Edit modal, Delete cleaning Cloudinary + FK refs), and **Feedback/Comments** tab.
* **Files:** `src/app/admin/layout.tsx`, `src/app/admin/page.tsx`, `src/app/admin/actions.ts`.
* **Manual Steps:** Upload 6–10 designs across categories in `/admin`.
* **Test:** Normal users blocked from `/admin`; admin uploads, edits, sets cover, deletes image (DB + Cloudinary).
**STOP AND WAIT FOR MY APPROVAL.**

## Phase 5: Feed, Categories & Search
* **Goal:** Build fast Pinterest-style feed, dynamic stats, category carousel/page, and live search.
* **Tasks:**
1. Build Hero + Stat Strip via `get_site_stats()` RPC.
2. Build `CategoryCarousel` (`sort_order`, `w_480` covers, scroll arrows) and `/category/[slug]`.
3. Build `src/lib/feed.ts` (isolated query layer for future v2 favorite ranking) + `GalleryFeed` with **20-item cursor pagination**, `IntersectionObserver` infinite scroll, `aspectRatio: width/height`, `loading="lazy"`, `decoding="async"`, `w_480` WebP thumbs.
4. Wire 320ms debounced Search across `title`, `description`, `tags`.
* **Files:** `src/lib/feed.ts`, `src/app/page.tsx`, `src/app/category/[slug]/page.tsx`, `src/components/CategoryCarousel.tsx`, `src/components/GalleryFeed.tsx`, `src/app/api/images/route.ts`.
* **Manual Steps:** None.
* **Test:** Fast 3G → ~30–50 KB WebP thumbs, zero scroll jump, infinite scroll, categories, live search.
**STOP AND WAIT FOR MY APPROVAL.**

## Phase 6: Detail View, Favorites, Comments & Feedback
* **Goal:** Build `/design/[id]` + thumb-to-HD `DetailModal`, "More like this", and gated interactions.
* **Tasks:**
1. Build `DetailModal` (card click) + `/design/[id]` share page: show cached `w_480` thumb instantly, fade in `w_1600` HD on load.
2. Add **"More like this"** (up to 16 designs ranked by category + tag overlap).
3. Wire **WhatsApp Share** (`/design/[id]`), **Web Share/Copy**, **Favorite toggle** + `/favorites`, **Comments** (`public_comments`), **Feedback** modal (gated via Google `AuthModal`).
* **Files:** `src/components/DetailModal.tsx`, `src/app/design/[id]/page.tsx`, `src/app/favorites/page.tsx`, `src/app/api/images/[id]/similar/route.ts`, `src/app/actions/interactions.ts`.
* **Manual Steps:** None.
* **Test:** Card click → thumb-to-HD swap; `/design/[id]` loads; actions gate via `AuthModal` logged out & persist logged in (zero PII).
**STOP AND WAIT FOR MY APPROVAL.**

## Phase 7: Before/After, Contact, About & Privacy
* **Goal:** Complete Before/After slider, About overlay, Contact page, and Privacy/Terms pages.
* **Tasks:**
1. Build `BeforeAfterSlider` (pointer drag + `ArrowLeft`/`ArrowRight`, hidden when unset).
2. Build `AboutOverlay` (logo toggle, Back/Home, verified artisan details).
3. Build `/contact` (WhatsApp, `tel:`, address, hours), `/privacy`, `/terms`.
* **Files:** `src/components/BeforeAfterSlider.tsx`, `src/components/AboutOverlay.tsx`, `src/app/contact/page.tsx`, `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`.
* **Manual Steps:** Set one Before & After pair in `/admin`.
* **Test:** Drag + arrow keys work on mobile/desktop; clearing hides section; zero 404s in footer.
**STOP AND WAIT FOR MY APPROVAL.**

## Phase 8: SEO, Speed, Keep-Alive Ping & Deployment
* **Goal:** Add WhatsApp `f_jpg` OG previews on `/design/[id]`, keep `/` cached, add 3-day keep-alive, and deploy.
* **Tasks:**
1. Add `generateMetadata` on `/design/[id]` (`og:image` via `w_1200,c_limit,f_jpg,q_auto`); keep `/` cached.
2. Add `sitemap.ts`, `robots.ts`, JSON-LD `LocalBusiness`, `unoptimized` on Cloudinary `<img>`.
3. Add `GET /api/health` (`SELECT id FROM categories LIMIT 1`) + `.github/workflows/keep-alive.yml` every **3 days**.
* **Files:** `src/app/sitemap.ts`, `src/app/robots.ts`, `src/app/api/health/route.ts`, `.github/workflows/keep-alive.yml`.
* **Manual Steps:** Add prod `.env` secrets in Workers, update `NEXT_PUBLIC_SITE_URL` + OAuth redirects, add `SITE_URL` GitHub secret, run keep-alive once.
* **Test:** Live `/design/[id]` shows JPG preview in WhatsApp/OG debugger; Lighthouse ≥90; keep-alive `200 OK`.
**STOP AND WAIT FOR MY APPROVAL.**

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
