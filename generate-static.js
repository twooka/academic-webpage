/*
 * Regenerate the crawlable HTML fallback in publications.html and cv.html
 * from the canonical data in content.js. Run with: node generate-static.js
 */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const source = fs.readFileSync(path.join(root, "content.js"), "utf8");
const context = {};
vm.runInNewContext(
  `${source}\nglobalThis.__SITE_DATA__ = { SITE, PUBLICATIONS, WORKS, CV };`,
  context,
  { filename: "content.js" }
);
const { SITE, PUBLICATIONS, WORKS, CV } = context.__SITE_DATA__;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const filled = (value) => Array.isArray(value)
  ? value.length > 0
  : value != null && String(value).trim() !== "";
const monthNumber = (month) => Number(month) ||
  ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    .findIndex((name) => String(month).toLowerCase().startsWith(name.toLowerCase())) + 1;
const formatDate = (item) => {
  const month = monthNumber(item.month);
  return [month ? new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2020, month - 1, 1))) : "", item.year]
    .filter(Boolean).join(" ");
};
const byDate = (items) => [...items].sort((a, b) => (b.year || 0) - (a.year || 0) || monthNumber(b.month) - monthNumber(a.month));
const arxivUrl = (value) => /^https?:/.test(value) ? value : `https://arxiv.org/abs/${value}`;
function renderPublications() {
  const entries = byDate(PUBLICATIONS.filter((item) => filled(item.title)));
  let currentYear = null;
  let html = "";
  for (const item of entries) {
    if (item.year !== currentYear) {
      if (currentYear !== null) html += "</ol></section>";
      currentYear = item.year || "Other";
      html += `<section aria-labelledby="pub-${escapeHtml(currentYear)}"><h2 id="pub-${escapeHtml(currentYear)}">${escapeHtml(currentYear)}</h2><ol>`;
    }
    const authors = [SITE.name, ...(item.coauthors || [])];
    const authorMeta = authors.map((name) => `<meta itemprop="author" content="${escapeHtml(name)}">`).join("");
    const meta = [item.field, item.journal, formatDate(item)].filter(filled).map(escapeHtml).join(" · ");
    const arxiv = filled(item.arxiv)
      ? `<p><a itemprop="url" href="${escapeHtml(arxivUrl(item.arxiv))}">arXiv:${escapeHtml(String(item.arxiv).replace(/^https?:.*\/abs\//, ""))}</a></p>` : "";
    html += `<li><article itemscope itemtype="https://schema.org/ScholarlyArticle"><h3 itemprop="name">${escapeHtml(item.title)}</h3>${authorMeta}<p>${escapeHtml(authors.length > 1 ? `With ${item.coauthors.join(", ")}` : SITE.name)}${meta ? ` · ${meta}` : ""}</p>${filled(item.abstract) ? `<p itemprop="abstract">${escapeHtml(item.abstract)}</p>` : ""}${arxiv}</article></li>`;
  }
  if (currentYear !== null) html += "</ol></section>";
  const scholar = (SITE.links || []).find((link) => /scholar/i.test(link.label) && filled(link.url));
  return `<h1>Publications</h1>${scholar ? `<p>An up-to-date list is also available on <a href="${escapeHtml(scholar.url)}">${escapeHtml(scholar.label)}</a>.</p>` : ""}${html || "<p>No publications yet.</p>"}`;
}

function cvItem(item) {
  const content = [item.what, item.where].filter(filled).map(escapeHtml).join(", ");
  return `<article>${item.what ? `<h3>${escapeHtml(item.what)}</h3>` : ""}<p>${escapeHtml(item.when)}${content && item.when ? " · " : ""}${item.where ? escapeHtml(item.where) : ""}</p>${filled(item.details) ? `<p>${item.details}</p>` : ""}</article>`;
}

function cvPublication(item) {
  const details = [
    filled(item.coauthors) && `With ${item.coauthors.map(escapeHtml).join(", ")}`,
    escapeHtml(item.journal),
    filled(item.arxiv) && `<a href="${escapeHtml(arxivUrl(item.arxiv))}">arXiv:${escapeHtml(String(item.arxiv).replace(/^https?:.*\/abs\//, ""))}</a>`,
  ].filter(Boolean).join(" · ");
  return `<article><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(formatDate(item))}${details ? ` · ${details}` : ""}</p></article>`;
}

function cvWork(item) {
  const link = filled(item.link) ? `<a href="${escapeHtml(item.link)}">${/\.pdf(?:$|\?)/i.test(item.link) ? "PDF" : "link"}</a>` : "";
  const details = [item.description && escapeHtml(item.description), link].filter(Boolean).join(" · ");
  return `<article><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(formatDate(item))}</p>${details ? `<p>${details}</p>` : ""}</article>`;
}

function renderCv() {
  const sections = CV.sections.map((section) => {
    let items;
    if (section.fromPublications) {
      items = byDate(PUBLICATIONS.filter((item) => filled(item.title))).map(cvPublication);
    } else if (section.fromWorks) {
      const types = section.fromWorks.map((type) => type.toLowerCase());
      items = byDate(WORKS.filter((item) => filled(item.title) && types.includes(String(item.type).toLowerCase()))).map(cvWork);
    } else {
      items = (section.items || []).map(cvItem);
    }
    if (!items.length && section.hideIfEmpty) return "";
    return `<section><h2>${escapeHtml(section.title)}</h2>${items.join("") || "<p>—</p>"}</section>`;
  }).join("");
  const pdf = filled(CV.pdf) ? `<p><a href="${escapeHtml(CV.pdf)}">Download CV (PDF)</a></p>` : "";
  return `<h1>Curriculum Vitae</h1><p>${escapeHtml(SITE.name)} · ${escapeHtml(SITE.affiliation)}</p>${pdf}${sections || "<p>Coming soon.</p>"}`;
}

function replaceFallback(file, content) {
  const filePath = path.join(root, file);
  const html = fs.readFileSync(filePath, "utf8");
  const start = "    <!-- SEO_CONTENT_START -->";
  const end = "    <!-- SEO_CONTENT_END -->";
  const startAt = html.indexOf(start);
  const endAt = html.indexOf(end);
  if (startAt < 0 || endAt < startAt) throw new Error(`SEO content markers are missing or out of order in ${file}`);
  const updated = html.slice(0, startAt + start.length) + "\n    " + content + "\n" + html.slice(endAt);
  fs.writeFileSync(filePath, updated);
}

replaceFallback("publications.html", renderPublications());
replaceFallback("cv.html", renderCv());
console.log("Updated crawlable fallback content in publications.html and cv.html.");
