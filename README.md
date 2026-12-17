# Shailesh Kumar — Personal Brand Site

A modern, animated personal-brand website built with [Astro](https://astro.build) + Tailwind CSS v4.
Showcases the career journey (2007 → 2026), core competencies, consulting offerings, and a **no-code blog/writing
section** you can edit entirely from the browser — no coding required to publish a post.

## ✨ What's inside

- **Home** — animated gradient hero, live career stats, current role, featured writing.
- **Journey** (`/journey`) — full career timeline 2007–2026 built from real career data (`src/data/career.ts`).
- **What I Do** (`/work`) — consulting/advisory offerings + full capability map.
- **Writing** (`/writing`) — blog, research, patterns, architecture, and strategy posts. Content lives as
  Markdown files in `src/content/writing/`.
- **Contact** (`/contact`) — simple, direct contact links.
- **/admin** — a visual content editor ([Sveltia CMS](https://sveltiacms.app), the actively-maintained
  successor to Netlify/Decap CMS) for writing, editing, and publishing posts with zero code. This is the
  "editable page" requested — a rich Markdown editor with fields for title, description, category, tags,
  cover image, and draft/publish toggle.

## 🎨 Design

Dark, bold-gradient, animated "portfolio-agency" style: glassmorphism cards, glowing gradient borders,
floating animated blobs, and scroll-reveal animations — built with plain CSS/Tailwind, no heavy JS framework
needed, so the site stays extremely fast.

## 🧱 Tech stack

- [Astro](https://astro.build) (static site generator, ships zero JS by default)
- Tailwind CSS v4 + `@tailwindcss/typography` for the blog post prose
- [Sveltia CMS](https://sveltiacms.app) for no-code content editing (git-based — every published post
  becomes a real, versioned Markdown file in this repo). Note: Decap CMS's Netlify Identity + Git Gateway
  backend was discontinued by Netlify, so this project uses Sveltia CMS's GitHub backend instead.
- Vercel (host — Hobby tier, project `vantessence` in the `vantessence` team, same team as Hamare Zamaane Mein)

## 🚀 Local development

```bash
npm install
npm run dev
```

Visit `http://localhost:4321`.

## 🔁 Deploying changes to the live site

Vercel watches the GitHub `main` branch and auto-builds + publishes on every push — that's
the only step required. Pull requests get their own preview URL. To push from your local machine:

```bash
npm run deploy "Describe what changed"
```

This builds locally first (catching errors before they reach GitHub), commits, pulls/rebases
any remote changes, and pushes to `main`. Vercel then rebuilds and publishes automatically
in ~30-60 seconds at https://vantessence-vantessence.vercel.app/.

## 📦 Hosting on Vercel

Build settings live in `vercel.json` (framework `astro`, build `npm run build`, output `dist`,
unknown paths return the home page with a 404 status).

### Editing content (`/admin`)
`public/admin/config.yml` points at this repo's GitHub backend, so the editor works on any host:
1. On GitHub: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Scope it to this repository only, with **Contents: Read and write**.
3. Visit `/admin` on the live site, click **Sign In with Token**, and paste the token.
4. Every save creates a real commit to this repo and triggers an automatic Vercel rebuild.

### Custom domain
1. In Vercel: **Project vantessence → Settings → Domains → Add** `vantessence.com` and `www.vantessence.com`.
2. Vercel shows the DNS records to set at your registrar (an `A` record for the apex and a `CNAME` for `www`).
3. Vercel provisions HTTPS automatically once DNS resolves.

## ✍️ Writing a new post without the CMS UI (optional, manual method)

Add a new Markdown file to `src/content/writing/your-post-slug.md`:

```md
---
title: "Your Post Title"
description: "One or two sentence summary shown on the writing index."
date: 2026-09-26
category: "Blog" # Blog | Research | Pattern | Architecture | Strategy | Consulting
tags: ["tag1", "tag2"]
featured: false
draft: false
---

Your content in Markdown goes here.
```

## 📁 Project structure

```
src/
  content/writing/     # every blog/research/pattern/strategy post (Markdown)
  content.config.ts    # content collection schema
  data/career.ts        # career timeline, competencies, stats — edit this to update your journey
  layouts/BaseLayout.astro
  components/           # SectionHeading, TimelineItem, PostCard
  pages/                 # index, journey, work, writing, contact
public/
  admin/                 # Sveltia CMS no-code editor (index.html + config.yml)
```
