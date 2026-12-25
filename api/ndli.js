/**
 * NDLI + Open Library API Proxy
 * ===================================================
 * Uses Open Library's free search API to provide actual eBook results,
 * and supplements with direct NDLI search links for Indian academic content.
 * 
 * Endpoint: /api/ndli?q=<query>&type=<ebook|notebook|all>&page=<num>
 */

import { requireAuth } from "./_verifyToken.js";
import { allowForUser } from "./_rateLimit.js";
import { isEntertainmentQuery, STUDY_REFUSAL_MESSAGE } from "./_studyGuard.js";
import { parseGateQuery, gateBooksFor, openLibraryQueryFor, matchDoc, toCuratedItem, isFiction, readerIdFor } from "./_gateBooks.js";

const OPEN_LIBRARY_API = "https://openlibrary.org/search.json";
const OL_FIELDS = "key,title,author_name,first_publish_year,subject,language,cover_i,edition_count,ebook_access,isbn,publisher,number_of_pages_median,ia,lending_identifier_s";
const OL_HEADERS = {
  "Accept": "application/json",
  "User-Agent": "StudyBuddyAI-LearningPlatform/1.0 (educational)",
};

async function openLibrarySearch(params, timeoutMs = 12000) {
  const url = new URL(OPEN_LIBRARY_API);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("fields", OL_FIELDS);
  const response = await fetch(url.toString(), { headers: OL_HEADERS, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`Open Library API returned ${response.status}`);
  return response.json();
}

/**
 * Standard GATE books for the query, with cover and free-read info from
 * Open Library when it answers. The list is shown even if Open Library is
 * down, because it comes from our own catalog.
 */
async function curatedGateItems(parsed) {
  const books = gateBooksFor(parsed);
  const batches = [];
  for (let i = 0; i < books.length; i += 10) batches.push(books.slice(i, i + 10));
  const settled = await Promise.allSettled(
    batches.map((batch) => openLibrarySearch({ q: openLibraryQueryFor(batch), limit: "200" }, 9000)),
  );
  const docs = settled.flatMap((r) => (r.status === "fulfilled" ? r.value.docs || [] : []));
  return books.map((book) => toCuratedItem(book, matchDoc(book, docs)));
}

export default async function handler(req, res) {
  // Only allow GET
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // ── Authentication: only signed-in users may proxy through our function ──
  const caller = await requireAuth(req, res);
  if (!caller) return; // requireAuth already wrote the 401 response

  const { q, type = "all", page = "1" } = req.query;

  if (!q || typeof q !== "string" || q.trim().length < 2) {
    return res.status(400).json({ error: "Query parameter 'q' is required (min 2 chars)" });
  }

  // Study-only rule: no library search for songs, movies, games and the like.
  if (q.length > 200) {
    return res.status(400).json({ error: "Search query is too long (max 200 characters)" });
  }
  if (isEntertainmentQuery(q)) {
    return res.status(200).json({ query: q, items: [], blocked: true, message: STUDY_REFUSAL_MESSAGE });
  }

  if (!(await allowForUser(req, res, "library"))) return;

  const gate = parseGateQuery(q);

  try {
    let curated = [];
    let data = { docs: [], numFound: 0 };

    if (gate) {
      // "GATE" on Open Library matches novels, so search our standard-book
      // catalog instead, plus the subject words if the student typed any.
      const generalQuery = gate.rest;
      const [curatedResult, generalResult] = await Promise.allSettled([
        curatedGateItems(gate),
        generalQuery
          ? openLibrarySearch({ q: generalQuery, page, limit: "20", ...(type === "ebook" ? { has_fulltext: "true" } : {}) })
          : Promise.resolve({ docs: [], numFound: 0 }),
      ]);
      curated = curatedResult.status === "fulfilled" ? curatedResult.value : [];
      if (generalResult.status === "fulfilled") {
        data = generalResult.value;
        data.docs = (data.docs || []).filter((doc) => !isFiction(doc));
      }
      if (type === "ebook") curated = curated.filter((item) => item.hasFullText);
    } else {
      data = await openLibrarySearch({
        q: q.trim(),
        page,
        limit: "20",
        ...(type === "ebook" ? { has_fulltext: "true" } : {}),
      });
    }

    // Normalize results
    const items = (data.docs || []).map((doc) => {
      const coverId = doc.cover_i;
      const key = doc.key || "";
      const olId = key.replace("/works/", "");
      
      return {
        id: olId || doc.isbn?.[0] || Math.random().toString(36).substring(7),
        title: doc.title || "Untitled",
        author: (doc.author_name || []).join(", ") || "Unknown Author",
        type: doc.ebook_access === "public" ? "Free eBook" : doc.ebook_access === "borrowable" ? "Borrowable" : "Reference",
        description: doc.subject ? doc.subject.slice(0, 3).join(", ") : "",
        thumbnail: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null,
        url: `https://openlibrary.org${key}`,
        readUrl: doc.ebook_access === "public" || doc.ebook_access === "borrowable" 
          ? `https://openlibrary.org${key}?mode=all#editions-list`
          : null,
        year: doc.first_publish_year ? String(doc.first_publish_year) : null,
        subject: doc.subject ? doc.subject.slice(0, 2).join(", ") : null,
        language: doc.language ? doc.language.map(l => l === "eng" ? "English" : l === "hin" ? "Hindi" : l).join(", ") : "English",
        pages: doc.number_of_pages_median || null,
        editions: doc.edition_count || 0,
        publisher: doc.publisher ? doc.publisher[0] : null,
        hasFullText: doc.ebook_access === "public" || doc.ebook_access === "borrowable",
        access: doc.ebook_access || "no_ebook",
        readerId: readerIdFor(doc),
      };
    });

    const curatedKeys = new Set(curated.map((item) => item.url));
    const allItems = [...curated, ...items.filter((item) => !curatedKeys.has(item.url))];

    const results = {
      query: q,
      page: parseInt(page),
      totalResults: curated.length + (data.numFound || 0),
      items: allItems,
      ...(gate ? { exam: "GATE", curatedCount: curated.length } : {}),
      // Always provide NDLI supplementary links
      ndliLinks: {
        schoolSearch: `https://ndl.iitkgp.ac.in/se_search?q=${encodeURIComponent(q.trim())}`,
        higherEdSearch: `https://ndl.iitkgp.ac.in/he_search?q=${encodeURIComponent(q.trim())}`,
        researchSearch: `https://ndl.iitkgp.ac.in/re_search?q=${encodeURIComponent(q.trim())}`,
      },
    };

    // Cache for 10 minutes
    res.setHeader("Cache-Control", "s-maxage=600, stale-while-revalidate=1200");
    return res.status(200).json(results);
  } catch (error) {
    console.error("[NDLI/OpenLibrary API] Error:", error);

    // Return fallback with direct search links
    return res.status(200).json({
      query: q,
      page: parseInt(page),
      totalResults: 0,
      items: [],
      fallback: true,
      ndliLinks: {
        schoolSearch: `https://ndl.iitkgp.ac.in/se_search?q=${encodeURIComponent(q.trim())}`,
        higherEdSearch: `https://ndl.iitkgp.ac.in/he_search?q=${encodeURIComponent(q.trim())}`,
        researchSearch: `https://ndl.iitkgp.ac.in/re_search?q=${encodeURIComponent(q.trim())}`,
      },
      message: "Search results from Open Library are temporarily unavailable. Use the NDLI links below.",
    });
  }
}
