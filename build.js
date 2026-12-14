// Turns content/ into dist/.
//
//   node build.js            build the site
//   node build.js --serve    preview at http://localhost:3000 (rebuilds on every page load, shows drafts)
//
// Rules:
//   content/foo.md            -> /foo/
//   content/blog/bar.md       -> /blog/bar/      (or /blog/<slug>/ if the frontmatter sets slug)
//   content/_anything/baz.md  -> /baz/           but only in --serve: a leading underscore means draft
//   anything that isn't .md   -> copied as is (images, hand-written .html, PDFs)
//   public/*                  -> copied to the site root
//   {{list blog}} on its own line in any page becomes a dated list of that folder ({{list blog nodates}} leaves the dates out)

import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { marked } from 'marked'

const SITE = {
  title: 'Ethen Daniels',
  url: 'https://ethend.net',
  description: 'Writing and notes by Ethen Daniels.',
  sections: { blog: 'Essays & Articles', stories: 'Stories', poems: 'Poems' }, // folder -> name shown on its index page
}

const dev = process.argv.includes('--serve')
const SRC = 'content'
const OUT = 'dist'

const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))

function readPage(file) {
  const rel = path.relative(SRC, file).split(path.sep)
  const draft = rel.some((part) => part.startsWith('_'))
  const dirs = rel.slice(0, -1).filter((part) => !part.startsWith('_'))
  const name = rel.at(-1).replace(/\.md$/, '')

  let body = fs
    .readFileSync(file, 'utf8')
    .replace(/\r\n/g, '\n')
    // Typora writes link references as `[1]: url<TAB>"title"`, which marked only accepts with a space.
    .replace(/^(\[[^\]]+\]:[ \t]*\S+)\t+/gm, '$1 ')
  const meta = {}
  const fm = body.match(/^---\n([\s\S]*?)\n---\n?/)
  if (fm) {
    body = body.slice(fm[0].length)
    for (const line of fm[1].split('\n')) {
      const m = line.match(/^(\w+):\s*(.*)$/)
      if (m) meta[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2')
    }
  }

  // Numbered link references (`[1]: url "title"` lines) become bracketed citations in the text
  // and a References list at the end of the page.
  const refs = [...body.matchAll(/^\[(\d+)\]:[ \t]*(\S+)(?:[ \t]+"(.*)")?[ \t]*$/gm)]
  if (refs.length) {
    const known = new Set(refs.map((r) => r[1]))
    body = body
      .replace(/^\[\d+\]:.*\n?/gm, '')
      .replace(/\[(\d+)\](?![(\[:])/g, (m, n) => (known.has(n) ? `<a href="#ref-${n}">[${n}]</a>` : m))
    if (!/^#+\s*\**References/im.test(body)) body += '\n\n## References\n'
    body += '\n' + refs.map(([, n, url, title]) => `<p class="ref" id="ref-${n}">[${n}] <a href="${esc(url)}">${esc(title || url)}</a></p>`).join('\n') + '\n'
  }

  // A leading heading that just repeats the title would show up twice, so drop it.
  const heading = body.match(/^\s*(#{1,2})\s+(.+)\n/)
  if (heading) {
    const text = heading[2].replace(/[*_`]/g, '').trim()
    if (!meta.title && heading[1] === '#') meta.title = text
    if (meta.title && norm(text).includes(norm(meta.title))) body = body.slice(heading[0].length)
  }

  // A page in a folder of its own (with its pictures) is index.md or named after the folder: poems/treetop/treetop.md -> /poems/treetop/
  const slug = name === 'index' || name === dirs.at(-1) ? '' : meta.slug || name
  const url = '/' + [...dirs, slug].filter(Boolean).map((p) => p + '/').join('')
  return {
    url,
    section: dirs[0] || '',
    title: meta.title || slug || SITE.title,
    date: (meta.date || '').slice(0, 10),
    excerpt: meta.excerpt || '',
    cls: meta.class || '', // frontmatter `class:` is put on <main> so the stylesheet can target one page
    draft,
    body,
    out: name === '404' && !dirs.length ? '404.html' : path.join(url, 'index.html'),
  }
}

function list(pages, section, dates = true) {
  const items = pages
    .filter((p) => p.section === section && p.url !== `/${section}/`)
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))
  if (!items.length) return '<p><i>Nothing here yet.</i></p>'
  const row = (p) =>
    `<li>${dates ? `<time>${p.date}</time>` : ''}<div><a href="${p.url}">${esc(p.title)}</a>${p.draft ? ' <small>(draft)</small>' : ''}` +
    `${p.excerpt ? `<br><small>${esc(p.excerpt)}</small>` : ''}</div></li>`
  return `<ul class="index">\n${items.map(row).join('\n')}\n</ul>`
}

function longDate(iso) {
  const d = new Date(iso + 'T00:00:00Z')
  return isNaN(d) ? iso : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
}

function layout(page, html) {
  // <main> carries the page's folder name and any frontmatter `class:`, so the stylesheet can target them (e.g. .poems).
  const cls = [page.section, page.cls].filter(Boolean).join(' ')
  const home = page.url === '/'
  const crumbs = [`<a href="/">${esc(SITE.title)}</a>`]
  if (page.section && page.url !== `/${page.section}/`) {
    crumbs.push(`<a href="/${page.section}/">${esc(SITE.sections[page.section] || page.section)}</a>`)
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(home ? SITE.title : `${page.title} · ${SITE.title}`)}</title>
<meta name="description" content="${esc(page.excerpt || SITE.description)}">
<link rel="stylesheet" href="/style.css">
<link rel="icon" href="/favicon.png">
<link rel="alternate" type="application/rss+xml" title="${esc(SITE.title)}" href="/feed.xml">
</head>
<body>
${home ? '' : `<nav>${crumbs.join(' / ')}</nav>\n`}<main${cls ? ` class="${esc(cls)}"` : ''}>
<h1>${esc(page.title)}</h1>
${page.date ? `<p class="date"><time datetime="${page.date}">${longDate(page.date)}</time>${page.draft ? ' · draft' : ''}</p>\n` : ''}${html}
</main>
${dev ? '' : `<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
<script defer src="/_vercel/insights/script.js"></script>
`}</body>
</html>
`
}

function feed(pages) {
  const items = pages
    .filter((p) => p.date)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(
      (p) => `<item>
<title>${esc(p.title)}</title>
<link>${SITE.url}${p.url}</link>
<guid>${SITE.url}${p.url}</guid>
<pubDate>${new Date(p.date + 'T12:00:00Z').toUTCString()}</pubDate>
<description>${esc(p.excerpt)}</description>
</item>`
    )
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel>
<title>${esc(SITE.title)}</title>
<link>${SITE.url}/</link>
<description>${esc(SITE.description)}</description>
${items.join('\n')}
</channel></rss>
`
}

function write(file, data) {
  const dest = path.join(OUT, file)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, data)
}

function build() {
  fs.rmSync(OUT, { recursive: true, force: true })
  fs.cpSync('public', OUT, { recursive: true })

  const files = walk(SRC)
  const pages = files
    .filter((f) => f.endsWith('.md'))
    .map(readPage)
    .filter((p) => dev || !p.draft)

  // Every folder with pages in it gets an index page, unless it has its own index.md.
  for (const section of new Set(pages.map((p) => p.section).filter(Boolean))) {
    if (pages.some((p) => p.url === `/${section}/`)) continue
    const title = SITE.sections[section] || section
    pages.push({ url: `/${section}/`, section, title, date: '', excerpt: '', body: `{{list ${section}}}`, out: `${section}/index.html` })
  }

  for (const page of pages) {
    const body = page.body.replace(/^\{\{\s*list\s+([\w-]+)(\s+nodates)?\s*\}\}[ \t]*$/gm, (_, section, nodates) => list(pages, section, !nodates))
    write(page.out, layout(page, marked.parse(body)))
  }

  for (const f of files.filter((f) => !f.endsWith('.md'))) {
    // Same rule as pages: a leading-underscore folder means draft, and is left out of the address.
    const parts = path.relative(SRC, f).split(path.sep)
    const draft = parts.some((part) => part.startsWith('_'))
    if (dev || !draft) write(path.join(...parts.filter((part) => !part.startsWith('_'))), fs.readFileSync(f))
  }

  write('feed.xml', feed(pages.filter((p) => !p.draft)))
  return pages.length
}

if (!dev) {
  console.log(`Built ${build()} pages into ${OUT}/`)
} else {
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.xml': 'application/xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.woff2': 'font/woff2' }
  http
    .createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
      if (!path.extname(p)) {
        try {
          build()
        } catch (err) {
          res.writeHead(500, { 'content-type': 'text/plain' })
          return res.end(String(err.stack))
        }
        p = path.join(p, 'index.html')
      }
      let file = path.join(OUT, path.normalize(p))
      let status = 200
      if (!file.startsWith(OUT) || !fs.existsSync(file)) [file, status] = [path.join(OUT, '404.html'), 404]
      res.writeHead(status, { 'content-type': types[path.extname(file)] || 'application/octet-stream' })
      res.end(fs.readFileSync(file))
    })
    .listen(process.env.PORT || 3000, function () { console.log(`Preview at http://localhost:${this.address().port}  (drafts included)`) })
}
