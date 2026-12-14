# ethend.net

Markdown files in `content/` become pages. `build.js` is the entire site generator and `public/style.css` is the entire design.

```
npm install
npm run dev      # preview at http://localhost:3000, drafts included
npm run build    # writes dist/, which is what Vercel serves
```

## Writing

- **A post**: add `content/blog/some-name.md`. It appears at `/blog/some-name/` and in the list on the front page.
- **A page of any kind**: add `content/whatever.md` and it appears at `/whatever/`. Link to it from `content/index.md` if you want it found. New folders work the same way.
- **A post with pictures**: give it a folder of its own, e.g. `content/blog/trip/` holding `index.md` (or `trip.md`) and the images. It appears at `/blog/trip/` and can refer to the images by file name alone.
- **A draft**: put it in `content/_drafts/` (any folder starting with `_`). Drafts show up in `npm run dev` only, and `content/_drafts/` is git-ignored so they never reach the public repo. Move the file out to publish it.
- **The front page** is `content/index.md`. Edit it like any other page.

Frontmatter is optional. Without it, the title comes from the first `# Heading`.

```
---
title: Post title
date: 2026-01-31
excerpt: One line shown under the title in lists, in the RSS feed and in the newsletter email.
slug: custom-url        # optional, defaults to the file name
---
```

Put `{{list blog}}` on its own line in any page to get a dated list of everything in `content/blog/`. Any folder name works. `{{list blog nodates}}` gives the same list without the dates, as on the front page.

Raw HTML is allowed inside markdown. Files in `content/` that are not markdown (images, PDFs, a hand-written `.html` page) are copied through untouched, so an image can sit next to the post that uses it.

## Newsletter

Nothing is emailed automatically. To announce a post to the Resend subscriber list, wait until it is live, then on GitHub go to Actions -> "Send Newsletter Notification" -> Run workflow and enter the file path, e.g. `content/blog/ai-trend.md`. The email uses the post's `title`, `excerpt` and `slug` from its frontmatter, so set all three first.
