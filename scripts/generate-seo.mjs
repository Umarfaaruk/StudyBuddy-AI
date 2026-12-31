/**
 * SEO PRERENDER  (Phase 4.1 / 4.7)
 * ================================
 * Post-build step. Emits a real HTML file per public route with correct
 * per-page metadata, plus a topic page for every syllabus chapter that has
 * published questions, plus sitemap.xml.
 *
 * WHY THIS AND NOT SSR: the app is a Vite SPA served from Vercel. Every route
 * currently returns the SAME index.html, so every page shares one <title> and
 * one description — search and social previews cannot tell them apart. Full SSR
 * would mean migrating to Next.js and rewriting routing, auth wiring and every
 * page shell. Emitting static HTML for the handful of PUBLIC routes gets the
 * crawlable metadata without touching the authenticated app at all.
 *
 * Vercel matches the filesystem BEFORE applying the SPA rewrite in vercel.json,
 * so a generated dist/<route>/index.html is served in preference to the
 * fallback. The SPA still hydrates over it, so users get the normal app.
 *
 * Content is placed INSIDE #root deliberately: React replaces it on mount, so
 * users never see it twice, while crawlers that do not execute JavaScript —
 * social scrapers especially — still get real text rather than an empty div.
 *
 * Degrades gracefully. If Supabase is unreachable at build time this logs and
 * skips the topic pages rather than failing the deploy; shipping without a few
 * SEO pages is far better than shipping nothing.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

import { buildSync } from "esbuild";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = resolve(ROOT, "dist");

/* ── Config ───────────────────────────────────────────────────────────────── */

function loadEnv() {
  const env = { ...process.env };
  for (const file of [".env", ".env.local"]) {
    const p = resolve(ROOT, file);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/i);
      if (!m) continue;
      const v = m[2].trim().replace(/^["']|["']$/g, "");
      if (v) env[m[1]] = v;
    }
  }
  return env;
}

const env = loadEnv();
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const SUPABASE_KEY = env.VITE_SUPABASE_ANON_KEY;

// Absolute URLs are required in canonical/og tags — relative ones are ignored
// by most crawlers.
const SITE =
  (env.VITE_SITE_URL || env.PUBLIC_APP_URL || "https://studybudieai.com")
    .replace(/\/+$/, "");

// The page component and this script share one definition of a topic page, so
// the static HTML and what React shows cannot drift apart.
const { TOPIC_DATA_ID, topicPath, topicQuestions } = await import(
  "data:text/javascript;base64," +
  Buffer.from(
    buildSync({
      entryPoints: [resolve(ROOT, "src/lib/topicPage.ts")],
      bundle: true, format: "esm", write: false,
    }).outputFiles[0].text
  ).toString("base64")
);

// JSON inside a <script> tag: "<" must not be able to close the tag.
const scriptJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c");

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/* ── Template ─────────────────────────────────────────────────────────────── */

const shell = readFileSync(resolve(DIST, "index.html"), "utf8");

function renderPage({ path, title, description, bodyHtml, jsonLd, afterRoot = "", notFound = false }) {
  const url = `${SITE}${path}`;
  let html = shell;

  // Replace the shared defaults with this page's own metadata.
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  html = html.replace(
    /<meta name="description"[^>]*>/,
    `<meta name="description" content="${esc(description)}" />`
  );
  html = html.replace(
    /<meta property="og:title"[^>]*>/,
    `<meta property="og:title" content="${esc(title)}" />`
  );
  html = html.replace(
    /<meta property="og:description"[^>]*>/,
    `<meta property="og:description" content="${esc(description)}" />`
  );

  // index.html ships a default og:url (the homepage); replace it so each page
  // has exactly one, pointing at itself.
  html = html.replace(/\s*<meta property="og:url"[^>]*>/g, "");
  if (notFound) {
    // Served for every unknown address, so it has no address of its own.
    html = html.replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex" />');
  }
  const extraHead = notFound ? "" :
    `<link rel="canonical" href="${esc(url)}" />\n` +
    `    <meta property="og:url" content="${esc(url)}" />\n` +
    (jsonLd
      ? `    <script type="application/ld+json">${scriptJson(jsonLd)}</script>\n`
      : "");
  // Function replacements: question text may contain "$", which a plain string
  // replacement would treat as a pattern.
  html = html.replace("</head>", () => `    ${extraHead}  </head>`);

  if (bodyHtml) {
    // Injected inside #root; React clears it on mount.
    html = html.replace(
      /<div id="root"><\/div>/,
      () => `<div id="root">${bodyHtml}</div>${afterRoot}`
    );
  }
  return html;
}

function writePage(path, html) {
  const dir = path === "/" ? DIST : resolve(DIST, `.${path}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "index.html"), html, "utf8");
}

/* ── Static public routes ─────────────────────────────────────────────────── */

// Organization + WebSite on the homepage is what lets Google show the brand
// name and logo for searches like "StudyBudieai".
// Ways people actually type the name. Google autocorrects "budie" to "buddy",
// which puts other "Study Buddy AI" products first; naming the spaced and
// split forms on the page and in structured data teaches it that these
// spellings mean this site. Keep "buddy" spellings OUT: that is a different
// brand and claiming it would only add confusion.
const BRAND_ALIASES = ["Study Budie AI", "StudyBudie AI", "Study Budieai", "studybudieai.com"];

const HOME_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE}/#organization`,
      name: "StudyBudieai",
      alternateName: BRAND_ALIASES,
      url: `${SITE}/`,
      logo: `${SITE}/icon-512.png`,
      email: "support@studybudieai.com",
      description:
        "StudyBudieai (Study Budie AI) is an AI study partner for JEE, NEET and GATE students in India.",
      areaServed: "IN",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE}/#website`,
      name: "StudyBudieai",
      alternateName: BRAND_ALIASES,
      url: `${SITE}/`,
      inLanguage: "en-IN",
      publisher: { "@id": `${SITE}/#organization` },
    },
  ],
};

const STATIC_PAGES = [
  {
    path: "/",
    title: "StudyBudieai (Study Budie AI) — AI tutor for JEE, NEET & GATE",
    h1: "StudyBudieai (Study Budie AI): AI study partner for JEE, NEET and GATE",
    description:
      "Diagnostic-led practice for JEE, NEET and GATE: syllabus-grounded answers and a study plan built around your exam date. Free to start.",
    extra:
      "<ul>" +
      "<li>Free 8-question diagnostic that finds the chapters costing you the most marks</li>" +
      "<li>AI doubt solving grounded in the JEE, NEET and GATE syllabus</li>" +
      "<li>A day-by-day study plan built around your exam date</li>" +
      "<li>Mock tests, flashcards and spaced revision</li>" +
      "</ul>" +
      '<p><a href="/signup">Create a free account</a> or <a href="/free-test">take the free test first</a>.</p>',
    jsonLd: HOME_JSON_LD,
  },
  {
    path: "/about",
    title: "About StudyBudieai",
    description:
      "Why StudyBudieai exists and how diagnostic-led, syllabus-grounded practice differs from generic AI tutoring.",
  },
  {
    path: "/pricing",
    title: "Pricing — StudyBudieai Free and Pro plans",
    description:
      "Start free with daily AI help, a monthly mock test and the diagnostic. Pro unlocks unlimited AI and every mock test. Pay by UPI.",
  },
  {
    path: "/free-test",
    title: "Free JEE, NEET & GATE diagnostic test — no signup",
    description:
      "Answer 8 questions and find the chapters costing you the most marks. No account needed.",
  },
  {
    path: "/signup",
    title: "Create your free StudyBudieai account",
    description:
      "Sign up free for JEE, NEET and GATE preparation: a diagnostic, AI doubt solving, mock tests and a study plan for your exam date.",
  },
  {
    path: "/login",
    title: "Log in to StudyBudieai",
    description:
      "Log in to continue your JEE, NEET or GATE preparation: your study plan, doubts, mock tests and progress.",
  },
  {
    path: "/privacy",
    title: "Privacy Policy — StudyBudieai",
    description:
      "What StudyBudieai collects, who processes it, and how to have it corrected or deleted. Includes our position on students under 18.",
  },
  {
    path: "/terms",
    title: "Terms of Service — StudyBudieai",
    description:
      "Terms for using StudyBudieai, including our independence from the examination bodies and the limits of AI-generated study material.",
  },
  {
    path: "/refunds",
    title: "Refund and Cancellation Policy — StudyBudieai",
    description:
      "How refunds work for StudyBudieai Pro: a one-time pass with no automatic renewal and a 7-day refund.",
  },
  {
    path: "/most-improved",
    title: "Most improved students — StudyBudieai",
    description:
      "Measured score improvement between students' first and latest mock test, shared with their permission.",
    // Same text as src/pages/public/PublicLeaderboard.tsx.
    extra:
      "<h2>How improvement is measured</h2><ul>" +
      "<li>Improvement is the latest mock test score minus the first one.</li>" +
      "<li>A student needs at least two completed mock tests to be listed.</li>" +
      "<li>Only students who switch on public sharing appear, under a display name they choose.</li>" +
      "<li>The board shows up to ten students, biggest improvement first.</li>" +
      "</ul>",
  },
];

/* ── Crawlable text for the static pages ──────────────────────────────────
 * The static routes used to ship an empty #root, so a crawler that does not
 * run JavaScript (and Google's first, pre-render pass) saw a title and nothing
 * else. Each page now carries its heading, its description and links to the
 * other public pages. React replaces this on mount, exactly like topic pages.
 */
const PUBLIC_LINKS = [
  ["/", "Home"],
  ["/free-test", "Free diagnostic test"],
  ["/pricing", "Pricing"],
  ["/about", "About"],
  ["/most-improved", "Most improved students"],
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/refunds", "Refunds"],
];

function staticBody(page) {
  const heading = page.h1 ?? page.title;
  const links = PUBLIC_LINKS
    .filter(([href]) => href !== page.path)
    .map(([href, label]) => `<li><a href="${href}">${esc(label)}</a></li>`)
    .join("");
  return (
    `<main><h1>${esc(heading)}</h1>` +
    `<p>${esc(page.description)}</p>` +
    (page.extra ?? "") +
    `<nav aria-label="StudyBudieai"><ul>${links}</ul></nav></main>`
  );
}

/* ── Topic pages from real syllabus + question data ───────────────────────── */

async function withRetries(fn, attempts = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts) throw err;
      console.warn(`  [seo] attempt ${i} failed (${err.message}), retrying`);
      await new Promise((r) => setTimeout(r, i * 2000));
    }
  }
}

async function fetchTopics() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.warn("  [seo] Supabase not configured — skipping topic pages");
    return [];
  }

  const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };
  const get = async (p) => {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${p}`, { headers });
    if (!r.ok) throw new Error(`${p} -> HTTP ${r.status}`);
    return r.json();
  };

  // PostgREST returns at most 1000 rows a request.
  const getAll = async (p) => {
    const all = [];
    for (;;) {
      const page = await get(`${p}&limit=1000&offset=${all.length}`);
      all.push(...page);
      if (page.length < 1000) return all;
    }
  };

  const [tracks, nodes, questions] = await Promise.all([
    get("exam_tracks?select=id,name&is_active=eq.true"),
    get("syllabus_nodes?select=id,exam_track_id,parent_id,name,level,code"),
    getAll("questions?select=syllabus_node_id,question_text,options,source&status=eq.published&order=id"),
  ]);

  const trackName = new Map(tracks.map((t) => [t.id, t.name]));
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const byNode = new Map();
  for (const q of questions) {
    if (!q.syllabus_node_id) continue;
    if (!byNode.has(q.syllabus_node_id)) byNode.set(q.syllabus_node_id, []);
    byNode.get(q.syllabus_node_id).push(q);
  }

  // Only chapters that actually HAVE questions. A page promising "practice
  // questions" that has none is a bad landing page and a thin-content signal.
  const chapters = nodes.filter((n) => n.level === "chapter" && byNode.has(n.id));
  const subjectOf = (n) => (n.parent_id ? byId.get(n.parent_id)?.name : undefined);

  return chapters.map((n) => ({
    path: topicPath(n.exam_track_id, subjectOf(n), n.name),
    // Exactly the TopicData shape TopicPage.tsx reads.
    data: {
      chapter: n.name,
      subject: subjectOf(n) ?? "General",
      trackName: trackName.get(n.exam_track_id) ?? n.exam_track_id,
      trackId: n.exam_track_id,
      questionCount: byNode.get(n.id).length,
      questions: topicQuestions(byNode.get(n.id)),
      siblings: chapters
        .filter((s) => s.parent_id === n.parent_id && s.exam_track_id === n.exam_track_id && s.id !== n.id)
        .slice(0, 8)
        .map((s) => ({ name: s.name, path: topicPath(s.exam_track_id, subjectOf(s), s.name) })),
    },
  }));
}

function topicBody(t) {
  const questions = t.questions
    .map((q) => {
      const text = q.paperUrl ? `<a href="${esc(q.paperUrl)}">${esc(q.text)}</a>` : esc(q.text);
      const options = q.options.length
        ? `<ol type="A">${q.options.map((o) => `<li>${esc(o)}</li>`).join("")}</ol>`
        : "";
      return `<li><p>${text}</p>${options}</li>`;
    })
    .join("");
  const siblings = t.siblings.map((s) => `<li><a href="${esc(s.path)}">${esc(s.name)}</a></li>`).join("");
  return (
    `<main><article>` +
    `<h1>${esc(t.trackName)} ${esc(t.subject)} — ${esc(t.chapter)} practice questions</h1>` +
    `<p>Practise ${t.questionCount} ${esc(t.chapter)} question${t.questionCount === 1 ? "" : "s"} for ${esc(t.trackName)} ${esc(t.subject)}, ` +
    `with worked explanations and revision scheduled from how you actually perform.</p>` +
    `<h2>${esc(t.chapter)} questions to try</h2><ol>${questions}</ol>` +
    `<p><a href="/free-test">Take a free 8-question diagnostic</a> to find your weakest chapters — no signup required.</p>` +
    (siblings ? `<h2>More ${esc(t.subject)} chapters</h2><ul>${siblings}</ul>` : "") +
    `</article></main>`
  );
}

/* ── Run ──────────────────────────────────────────────────────────────────── */

console.log("\n[seo] generating static pages…");

/**
 * WHICH SUPABASE PROJECT DID THIS BUILD COMPILE AGAINST?
 *
 * `VITE_SUPABASE_URL` is inlined into the bundle at build time, so a wrong or
 * stale value produces a perfectly healthy build that talks to the wrong
 * database — and nothing in the deploy output says so. Diagnosing that from
 * outside is genuinely hard: the built asset URLs sit behind Vercel
 * Authentication, and the project ref is only visible by reading the bundle.
 *
 * During the ap-south-1 move, three separate attempts appeared to succeed and
 * had in fact compiled against the old project. Printing the host here is the
 * cheapest possible answer: it lands in the deployment's build log, which is
 * readable without credentials or a sign-in.
 *
 * Only the HOST is logged. It is public — it already ships inside the JS
 * bundle and in every request the browser makes. No key is ever logged.
 *
 * Reading this LOCALLY: loadEnv() lets .env / .env.local override process.env,
 * so a local run reports whatever .env.local holds, not your shell. That does
 * not affect the build log — both files are gitignored (only .env.example is
 * tracked), so on Vercel there is nothing to shadow process.env and this line
 * reports exactly what Vite inlined.
 */
console.log(
  `  [env] VITE_SUPABASE_URL host: ${
    SUPABASE_URL
      ? (() => { try { return new URL(SUPABASE_URL).host; } catch { return `(unparseable: ${SUPABASE_URL.slice(0, 40)})`; } })()
      : "(not set)"
  }`
);
console.log(`  [env] VITE_SUPABASE_ANON_KEY: ${SUPABASE_KEY ? "set" : "(not set)"}`);

if (!existsSync(DIST)) {
  console.error("[seo] dist/ not found — run the build first.");
  process.exit(1);
}

const urls = [];

for (const page of STATIC_PAGES) {
  writePage(page.path, renderPage({ ...page, bodyHtml: staticBody(page) }));
  urls.push({ loc: `${SITE}${page.path}`, priority: page.path === "/" ? "1.0" : "0.7" });
}
console.log(`  ${STATIC_PAGES.length} static pages`);

// Vercel serves this file, with a real 404 status, for any address that is not
// a file and not one of the app routes listed in vercel.json. It is the normal
// app shell, so a visitor gets the designed NotFound page.
writeFileSync(
  resolve(DIST, "404.html"),
  renderPage({
    title: "Page not found | StudyBudieai",
    description: "This page doesn't exist.",
    bodyHtml: '<main><h1>This page doesn\'t exist.</h1><p><a href="/">Back to home</a></p></main>',
    notFound: true,
  }),
  "utf8"
);
console.log("  404.html");

// vercel.json has no fallback for /learn/*, so a deploy without these files would
// answer every chapter URL with a 404. On Vercel, fail the build instead: the
// previous deployment then stays live. Elsewhere a missing database is normal.
let topics = [];
try {
  topics = await withRetries(fetchTopics);
  if (process.env.VERCEL && topics.length === 0) throw new Error("no chapters with published questions");
} catch (err) {
  if (process.env.VERCEL) {
    console.error(`[seo] topic pages failed, stopping the deploy: ${err.message}`);
    process.exit(1);
  }
  console.warn(`  [seo] topic pages skipped: ${err.message}`);
}

for (const { path, data: t } of topics) {
  const title = `${t.trackName} ${t.subject} — ${t.chapter} practice questions | StudyBudieai`;
  const description =
    `Practise ${t.questionCount} ${t.chapter} question${t.questionCount === 1 ? "" : "s"} for ${t.trackName} ${t.subject}, ` +
    `with explanations and revision scheduled from your performance. Free diagnostic, no signup.`;

  writePage(path, renderPage({
    path,
    title,
    description,
    bodyHtml: topicBody(t),
    afterRoot: `<script type="application/json" id="${TOPIC_DATA_ID}">${scriptJson({ path, data: t })}</script>`,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "LearningResource",
      name: `${t.chapter} practice questions`,
      educationalLevel: t.trackName,
      about: `${t.subject} — ${t.chapter}`,
      url: `${SITE}${path}`,
      provider: { "@type": "Organization", name: "StudyBudieai", url: SITE },
    },
  }));
  urls.push({ loc: `${SITE}${path}`, priority: "0.6" });
}
console.log(`  ${topics.length} topic pages`);

const today = new Date().toISOString().slice(0, 10);
const sitemap =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls
    .map((u) =>
      `  <url><loc>${esc(u.loc)}</loc><lastmod>${today}</lastmod><priority>${u.priority}</priority></url>`
    )
    .join("\n") +
  `\n</urlset>\n`;
writeFileSync(resolve(DIST, "sitemap.xml"), sitemap, "utf8");
console.log(`  sitemap.xml (${urls.length} urls)`);

// Point crawlers at the sitemap, and keep authenticated areas out of the index.
//
// The Disallow lines MUST sit inside the "User-agent: *" group with NO blank
// line before them. A blank line TERMINATES a group in robots.txt, so appending
// them to the end of the file leaves them attached to no user-agent at all and
// crawlers ignore them entirely — /dashboard and /admin would stay indexable.
//
// Rebuilt from the source file each time rather than patched in place, so a
// re-run is idempotent instead of stacking duplicate groups.
const robotsSrc = readFileSync(resolve(ROOT, "public", "robots.txt"), "utf8").replace(/\s*$/, "");
const disallow = [
  "Disallow: /dashboard",
  "Disallow: /admin",
  "Disallow: /onboarding",
  "Disallow: /profile",
  "Disallow: /settings",
].join("\n");

// Split into groups on blank lines, then extend the wildcard group in place.
const groups = robotsSrc.split(/\n\s*\n/).map((g) => g.trim()).filter(Boolean);
let wildcardFound = false;
const rebuilt = groups.map((g) => {
  if (/^User-agent:\s*\*/im.test(g)) {
    wildcardFound = true;
    return `${g}\n${disallow}`;
  }
  return g;
});
if (!wildcardFound) rebuilt.push(`User-agent: *\nAllow: /\n${disallow}`);

writeFileSync(
  resolve(DIST, "robots.txt"),
  `${rebuilt.join("\n\n")}\n\nSitemap: ${SITE}/sitemap.xml\n`,
  "utf8"
);
console.log("  robots.txt updated");

console.log("[seo] done\n");
