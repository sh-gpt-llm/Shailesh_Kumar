# Shailesh Kumar — Personal Brand Site

A modern, animated personal-brand website built with [Astro](https://astro.build) + Tailwind CSS v4.
Showcases the career journey (2007 → 2026), core competencies, consulting offerings, and a **no-code blog/writing
section** you can edit entirely from the browser — no coding required to publish a post.

## ✨ What's inside

- **Home** — animated gradient hero, live career stats, current role, featured writing.
- **Journey** (`/journey`) — full career timeline 2007–2026, built from the `timeline` and `education` content
  collections (Markdown files in `src/content/timeline/` and `src/content/education/`, editable in `/admin`).
- **What I Do** (`/work`) — consulting/advisory offerings + full capability map.
- **Writing** (`/writing`) — blog, research, patterns, architecture, and strategy posts. Content lives as
  Markdown files in `src/content/writing/`.
- **Practice** (`/practice`) — four working enterprise-architecture instruments (see below).
- **Contact** (`/contact`) — simple, direct contact links.
- **/admin** — a visual content editor ([Sveltia CMS](https://sveltiacms.app), the actively-maintained
  successor to Netlify/Decap CMS) for writing, editing, and publishing posts with zero code. This is the
  "editable page" requested — a rich Markdown editor with fields for title, description, category, tags,
  cover image, and draft/publish toggle.

## 🧭 Practice tools

`/practice` is the hub for four interactive instruments, arranged as Scout → Decide → Govern → Assure. Each one
publishes its method openly and exposes its data as a JSON endpoint. They run entirely in the browser: no account,
and nothing is sent to a server.

| Instrument | Route | What it answers | Pages | Data and code |
| --- | --- | --- | --- | --- |
| **Emerging Technology & Innovation Radar** | `/radar/` | What is out there, and what do we think of it? Technologies across five industries placed in Adopt, Trial, Assess or Hold, each with a written brief. | `/radar/how-it-works/`, one page per technology at `/radar/<industry>/<tech>/`, generated OG images, `/radar/data.json` | `src/data/radar/` (one file per industry in `industries/`), `src/scripts/radar-app.ts` |
| **NEXA** (technology assessment) | `/nexa/` | Should we do this specific thing? Scores a vendor, product or capability gap across weighted dimensions and returns a verdict: proof of concept, pilot, explore later, or park. | `/nexa/framework/`, `/nexa/data.json` | `src/data/nexa/framework.ts`, `src/scripts/nexa-app.ts` |
| **EARB** (architecture review board) | `/earb/` | Is it ready to be decided, and who should decide it? Triage, readiness criteria, six decision outcomes, and the questions the board will ask. | `/earb/framework/`, `/earb/engage/`, `/earb/data.json` | `src/data/earb/`, `src/scripts/earb-app.ts`, `src/scripts/earb-engage.ts` |
| **AI Governance** | `/ai-governance/` | What actually attaches to this AI use case? Classifies a use case into a review lane, assessment modules, generative and agentic overlays, and obligations, mapped to the EU AI Act, NIST AI RMF, ISO/IEC 42001 and the OECD principles. | `/ai-governance/framework/`, `/ai-governance/accountability/`, `/ai-governance/responsible-ai/`, `/ai-governance/standards/`, `/ai-governance/data.json` | `src/data/ai-governance/`, `src/scripts/ai-*.ts` |

The instruments' content lives in TypeScript under `src/data/`, not in the CMS, so changing a score, weight or
radar placement is a code change. `src/components/InstrumentSwitcher.astro` provides the navigation between them.

**Radar build check:** `npm run build` first runs `scripts/validate-radar.mjs` (the `prebuild` step). It fails the
build if any alias in `src/data/radar/canonical.ts` names a technology that doesn't exist in one of the industry
files, which would otherwise silently drop rows from the cross-industry Compare view. If you rename or remove a
radar technology, update `canonical.ts` too.

## 🤖 Weekly draft-article Action

`.github/workflows/content-research-agent.yml` runs every Monday at 08:00 UTC (and on demand from the Actions tab).
It runs `scripts/content-agent.mjs`, which picks a rotating theme, asks an OpenAI model with web search to draft an
article, and commits it to `src/content/writing/` with `draft: true`. Drafts never appear on the live site until you
review them in `/admin` and turn the draft toggle off.

- Needs an `OPENAI_API_KEY` repository secret (**Settings → Secrets and variables → Actions**).
- Runs on Node 22, matching the `engines` requirement in `package.json`.
- Theme rotation state is kept in `scripts/.content-agent-state.json`.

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
- Netlify (recommended host — free tier, easy custom domain)

## 🚀 Local development

Requires Node.js 22.12 or newer (see `engines` in `package.json`).

```bash
npm install
npm run dev
```

Visit `http://localhost:4321`.

## 🔁 Deploying changes to the live site

Netlify watches the GitHub `main` branch and auto-builds + publishes on every push — that's
the only step required. To do it in one command from your local machine:

```bash
npm run deploy "Describe what changed"
```

This builds locally first (catching errors before they reach GitHub), commits, pulls/rebases
any remote changes, and pushes to `main`. Netlify then rebuilds and publishes automatically
in ~30-60 seconds at https://fastidious-praline-2bbf62.netlify.app/.

## 📦 Deploying to a public domain (step-by-step)

This site is designed to deploy on **Netlify's free tier**.

### 1. Push this project to GitHub
```bash
git init
git add -A
git commit -m "Initial personal brand site"
# create a new empty repo on github.com, then:
git remote add origin https://github.com/<your-username>/shailesh-kumar-brand.git
git branch -M main
git push -u origin main
```

### 2. Connect to Netlify
1. Go to [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project**.
2. Pick your GitHub repo. Build command: `npm run build`. Publish directory: `dist`. (Already configured in `netlify.toml`.)
3. Deploy — you'll get a free `https://<random-name>.netlify.app` URL immediately.
4. New Netlify projects are **private by default**. Once you have a successful deploy, click **Make public**
   in the pre-launch toolbar (or Project configuration → General → Visitor access) so anyone can view it.

### 3. Enable the no-code editor (`/admin`)
`public/admin/config.yml` already points at this repo's GitHub backend. To log in:
1. On GitHub: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Scope it to this repository only, with **Contents: Read and write** (and **Pull requests: Read and write**
   if you ever enable the editorial workflow).
3. Visit `https://<your-site>.netlify.app/admin`, click **Sign In with Token**, and paste the token.
4. You can now create, edit, and delete posts visually. Every save creates a real commit to this GitHub repo
   and triggers an automatic Netlify rebuild.

To let someone else edit content too, just invite them to the GitHub repo with write access — no extra
CMS configuration needed.

### 4. Add your custom domain
1. Buy a domain (e.g. via Namecheap, GoDaddy, Google Domains, Cloudflare Registrar — any registrar works).
2. In Netlify: **Site configuration → Domain management → Add a domain**.
3. Point your domain's DNS to Netlify (Netlify shows the exact records — usually an `A` record to Netlify's
   load balancer + a `CNAME` for `www`), or transfer DNS to Netlify DNS for the simplest setup.
4. Netlify automatically provisions a free HTTPS certificate (Let's Encrypt) once DNS resolves.

Your site is now live on your own domain, publicly accessible, and editable from any browser at `/admin`.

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
  content/
    writing/            # every blog/research/pattern/strategy post (Markdown)
    timeline/           # career roles shown on /journey
    education/          # education entries shown on /journey
    competencies/       # core competencies
    offerings/          # consulting offerings shown on /work
  content.config.ts     # content collection schemas
  data/
    site.json           # hero text, stats and other site-wide settings (editable in /admin → Settings)
    radar/              # Technology Radar data, one file per industry
    nexa/               # NEXA framework dimensions and weights
    earb/               # EARB operating model and engagement data
    ai-governance/      # AI Governance model, triage rules, standards mapping
  scripts/              # client-side code for the Practice instruments
  layouts/BaseLayout.astro
  components/           # SectionHeading, TimelineItem, PostCard, InstrumentSwitcher, Analytics
  pages/                # index, journey, work, writing, contact, practice, radar, nexa, earb, ai-governance,
                        # plus sitemap.xml and llms.txt
scripts/
  content-agent.mjs     # weekly draft-article generator (run by the GitHub Action)
  validate-radar.mjs    # prebuild check for the Radar's canonical aliases
  deploy.sh             # `npm run deploy`
public/
  admin/                # Sveltia CMS no-code editor (index.html + config.yml)
.github/workflows/
  content-research-agent.yml  # weekly draft-article Action
```

Most career content (timeline, education, competencies, offerings, site settings) can be edited without code in
`/admin`. The Practice instruments are edited in code under `src/data/`.
