# AGENTS.md

This file provides guidance to Codex (Codex.ai/code) when working with code in this repository.

## Overview

Personal academic website for Junhao Liu (PKU), built as a bespoke static site with **Astro 5** (Peking Crimson Editorial Academic design system, zero Bootstrap/jQuery bloat, native View Transitions). Hosted on GitHub Pages at https://outerform.site.

All existing content sources remain in their original locations for zero-friction maintenance: `_bibliography/papers.bib`, `_news/announcement_*.md`, `assets/json/resume.json`, `assets/tex/CV_{en,zh}.tex`, `_data/footprints.yml`, `_data/footprint_places.yml`, and `bin/footprints_admin`.

## Build & Development Commands

```bash
# Local dev server (Astro, serves ./assets live)
npm run dev                          # http://localhost:4321

# Production static build (outputs to ./dist)
npm run build

# Preview built production output locally
npm run preview

# Local travel photo album manager (Footprints)
./bin/footprints_admin

# Sync phone-enabled private CV PDFs
CV_PHONE="..." PRIVATE_CV_REPO_PATH="/Users/liujunhao/GithubProject/private_cv" ./bin/sync_private_cv
```

## CI/CD

GitHub Actions (`.github/workflows/deploy.yml`) triggers on push to `main`/`master`. It builds the Astro site with Node.js 22 (`npm ci && npm run build`) and deploys `dist/` via GitHub Pages.

## Architecture

### Publications (`_bibliography/papers.bib` + `_layouts/bib.liquid`)

The publication system is the most complex part of the site. Papers are defined as BibTeX entries with custom fields:

- **`abbr`**: Venue badge label (e.g., `AAAI`, `TOPLAS`, `Preprint`). Colors/URLs configured in `_data/venues.yml`.
- **`selected={true}`**: Shows on homepage under "selected publications".
- **`preview`**: Filename in `assets/img/publication_preview/` for thumbnail.
- **`award` / `award_name`**: Award badge (e.g., `Oral (4.68%)`).
- **`annotation`**: Tooltip text shown via info icon next to authors (e.g., `* Equal contribution`).
- **Links**: `pdf`, `code`, `website`, `blog`, `video`, `poster`, `slides`, `supp`, `arxiv`.
- **Badges**: `google_scholar_id`, `altmetric`, `dimensions`, `inspirehep_id`.

**Author superscripts**: Characters `*∗†‡§¶‖&^` in author last names are rendered as `<sup>` tags by `bib.liquid` (line 62-63). Use `Yan*, Zhenyu` to show "Zhenyu Yan*" with superscript. The `_plugins/hide-custom-bibtex.rb` strips these from the raw BibTeX display.

**Coauthor linking**: Author last names are matched against `_data/coauthors.yml` (lowercased, accents removed) to auto-link to coauthor websites. Self-author (configured in `_config.yml` under `scholar.last_name/first_name`) is rendered in `<em>`.

### News (`_news/announcement_N.md`)

Sequential markdown files with YAML front matter:
```yaml
---
layout: post
date: YYYY-MM-DD
inline: true
related_posts: false
---
```
- `inline: true`: Content rendered directly in the news table on homepage.
- `inline: false`: Title becomes a clickable link to a full post page.
- Displayed in reverse chronological order, limited by `announcements.limit` in `_config.yml` (currently 5).

### Key Directories

- **`_layouts/`**: 14 Liquid templates. `bib.liquid` (370 lines) handles all publication rendering.
- **`_includes/`**: 26 components. Key: `news.liquid`, `selected_papers.liquid`, `header.liquid`, `footer.liquid`.
- **`_plugins/`**: 9 custom Ruby plugins. Notable: `hide-custom-bibtex.rb` (strips custom fields), `google-scholar-citations.rb` (fetches citation counts).
- **`_data/`**: `coauthors.yml` (author links), `cv.yml` (CV content), `venues.yml` (venue badge config).
- **`_pages/`**: `about.md` (homepage), `publications.md`, `cv.md`.

### Image Handling

- Publication previews go in `assets/img/publication_preview/`.
- ImageMagick auto-generates responsive WebP variants (480, 800, 1400px).
- Use `{% include figure.liquid %}` for responsive images in templates.

## Conventions

- BibTeX keys: `authorYYYYkeyword` (e.g., `liu2025rex`, `li2026loris`)
- News files: `announcement_N.md` with sequential numbering
- Preview images: named to match the paper/tool (e.g., `loris.jpg`, `conlux.jpg`)

## Important Rules

- **CV sync**: The web CV (`assets/json/resume.json`) MUST stay in sync with the PDF CVs (`assets/tex/CV_en.tex` → `assets/pdf/CV.pdf`, `assets/tex/CV_zh.tex` → `assets/pdf/CV_zh.pdf`). When updating CV content, always update all three: tex sources, compiled PDFs, and resume.json.
- **Chinese CV PDF rendering**: Compile the Chinese CV with LuaLaTeX (`latexmk -lualatex`); the source enforces this engine so Chinese fonts include embedded ToUnicode maps. Verify Chinese text extraction and render with PDF.js without external CMaps. Ghostscript alone does not detect the missing-Chinese-text failure seen in the macOS Codex preview. Apply the same engine and checks to the private Chinese CV.
- **CV privacy**: Public CV sources, PDFs, JSON, and generated site output must not contain a phone number. Phone-enabled CV PDFs may only be generated locally with `CV_PHONE` and synced to the private repository `git@github.com:outerform/private_cv.git`; never commit phone numbers, private wrappers, or private PDFs to this public site repository.
- **Private CV sync**: Every CV content update must also update the phone-enabled private CV PDFs via the `CV_PHONE` local generation flow and sync them to `git@github.com:outerform/private_cv.git`, in addition to updating the public phone-free CV files in this repository.
- **Project Up = 青云计划**: Tencent internship program "Project Up" is called "青云计划" in Chinese.
- **News only for accepted papers**: News announcements are only created for papers accepted at conferences/journals, not for preprints.
- **Homepage news limit**: The homepage news list should show only the latest 4 announcements (`announcements.limit: 4` in `_config.yml`).
- **Publications ordering**: First-author papers are listed before non-first-author papers within each section/year group.
- **Publications page split**: The publications page separates formally published papers from preprints using `{% bibliography --query %}` filters.
