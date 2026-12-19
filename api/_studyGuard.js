/**
 * STUDY GUARD — keep StudyBuddy about studying
 * ============================================
 * Two pieces, both server-side so no client can skip them:
 *
 *  1. STUDY_ONLY_POLICY — a system message groq.ts puts in front of EVERY AI
 *     request (tutor, concept explorer, doubts, summaries, quizzes...). The
 *     model declines pure entertainment asks (song lyrics, movie plots,
 *     celebrity gossip, game walkthroughs) but still answers knowledge asks
 *     ABOUT those topics (history of music, physics of sound, film studies).
 *
 *  2. classifyVideoHeuristic — a fast first pass for YouTube videos, run by
 *     youtube-transcript.ts. Obvious cases are decided from the title, tags and
 *     YouTube category; anything unclear returns "unsure" and is handed to a
 *     small AI classifier (see buildVideoClassifierMessages / parseClassifierVerdict).
 *
 * Plain .js with a sibling .d.ts, like _verifyToken.js: package.json sets
 * "type": "module", so the runtime needs a real .js file.
 *
 * Pure: no I/O.
 */

/**
 * Every refusal starts with exactly this text, so the app can spot it and show
 * the same warning everywhere (src/lib/studyGuard.ts).
 */
export const STUDY_REFUSAL_PREFIX = "⚠️ StudyBuddy is for studying only.";

export const STUDY_ONLY_POLICY = [
  "You are part of StudyBuddy AI, a study app for students. Only help with learning:",
  "school and college subjects, competitive exams, skills (coding, languages, music theory, art technique and similar),",
  "general knowledge, current affairs, careers and study planning.",
  "If a request is purely for entertainment, such as song lyrics, singing or rating songs, movie, drama or web series plots,",
  "recaps or recommendations, celebrity gossip, memes, jokes, pranks, game walkthroughs or cheats, or chit-chat with no",
  "learning goal, do not do it. Start your reply with exactly this text: " + "⚠️ StudyBuddy is for studying only." +
  " Then add one friendly sentence that StudyBuddy only helps with education and knowledge, and suggest a related study",
  "angle the student could explore instead.",
  "This includes requests like sing a song, write a song, rap or poem for fun, tell a joke or a story, even if you could",
  "make it about an academic topic: do not turn an entertainment request into a study-themed song or poem. Only write a",
  "mnemonic, rhyme or poem when the student clearly asks for it as a memory aid for a topic they are studying.",
  "Questions that seek real knowledge about these topics are fine, for example the history of a music form, the physics of",
  "sound, a novel or film as literature, or the economics of the film industry.",
  "If the material you are given (for example a video transcript) is itself entertainment such as a song or a drama scene,",
  "do not summarise or quiz on it; refuse in the same way, starting with the same text.",
].join(" ");

/** YouTube category ids. https://developers.google.com/youtube/v3/docs/videoCategories */
const MUSIC_CATEGORY = "10";
const EDUCATION_CATEGORIES = new Set(["26", "27", "28"]);

const EDU_PATTERN = new RegExp(
  "\\b(" +
    [
      "lecture", "lessons?", "tutorials?", "class(es)? ?\\d+", "chapter", "explained", "explanation",
      "how to", "courses?", "crash course", "syllabus", "exams?", "neet", "jee", "upsc", "gate", "cbse",
      "icse", "ncert", "ssc", "board exam", "physics", "chemistry", "biology", "maths?", "mathematics",
      "calculus", "algebra", "geometry", "trigonometry", "history", "geography", "economics", "polity",
      "programming", "python", "java(script)?", "coding", "dsa", "science", "learn(ing)?", "revision",
      "notes", "solutions?", "theory", "concepts?", "grammar", "vocabulary", "study", "studies",
      "documentary", "lab", "experiment", "formula", "derivation", "numericals?", "mcqs?", "pyqs?",
      "interview", "aptitude", "reasoning", "english speaking",
    ].join("|") +
    ")\\b",
  "i"
);

const ENTERTAINMENT_PATTERN = new RegExp(
  "(" +
    [
      "official (music )?video", "video songs?", "lyric(al)?s?( video)?", "full songs?", "audio songs?",
      "\\bsongs?\\b", "jukebox", "\\bremix\\b", "\\bmash ?up\\b", "\\bdj\\b", "\\bost\\b", "title track",
      "item song", "\\bbgm\\b", "\\btrailer\\b", "\\bteaser\\b", "full movie", "movie scenes?", "web ?series",
      "\\bepisode ?\\d+", "\\bep\\.? ?\\d+", "\\bpromo\\b", "\\bprank", "\\bcomedy\\b", "\\bfunny\\b",
      "\\bmemes?\\b", "\\breaction\\b", "\\bvlog", "gameplay", "let'?s play", "\\bhighlights\\b",
      "\\bdance\\b", "\\breels?\\b", "whatsapp status", "status video", "\\bdrama\\b", "\\bserial\\b",
      "\\bfilm songs?\\b", "\\bsinger", "\\bconcert\\b", "\\bkaraoke\\b", "\\bcover song\\b",
    ].join("|") +
    ")",
  "i"
);

/**
 * @param {{ title?: string, tags?: string[], description?: string, categoryId?: string | null }} video
 * @returns {"educational" | "entertainment" | "unsure"}
 */
export function classifyVideoHeuristic(video) {
  const title = String(video?.title || "");
  const tags = Array.isArray(video?.tags) ? video.tags.join(" ") : "";
  const description = String(video?.description || "").slice(0, 400);
  const categoryId = video?.categoryId ? String(video.categoryId) : null;

  // Entertainment signals come from the title and tags only: descriptions are
  // full of channel boilerplate ("watch our latest drama...") that would
  // block real lessons.
  const entHit = ENTERTAINMENT_PATTERN.test(`${title} ${tags}`);
  const eduHit = EDU_PATTERN.test(`${title} ${tags} ${description}`);

  if (eduHit && !entHit) return "educational";
  if (categoryId && EDUCATION_CATEGORIES.has(categoryId) && !entHit) return "educational";
  if (entHit && !eduHit) return "entertainment";
  if (categoryId === MUSIC_CATEGORY && !eduHit) return "entertainment";
  // Entertainment categories with no clear signal either way, and everything
  // else, go to the AI classifier.
  return "unsure";
}

/**
 * Messages for the small AI classifier used when the heuristic is unsure.
 * @param {{ title?: string, channel?: string, tags?: string[], description?: string, categoryId?: string | null, transcript?: string }} video
 */
export function buildVideoClassifierMessages(video) {
  const lines = [
    `Title: ${String(video?.title || "").slice(0, 200)}`,
    `Channel: ${String(video?.channel || "").slice(0, 100)}`,
    video?.categoryId ? `YouTube category id: ${video.categoryId}` : "",
    Array.isArray(video?.tags) && video.tags.length ? `Tags: ${video.tags.slice(0, 15).join(", ").slice(0, 300)}` : "",
    video?.description ? `Description: ${String(video.description).slice(0, 600)}` : "",
    video?.transcript ? `Transcript excerpt: ${String(video.transcript).slice(0, 1800)}` : "",
  ].filter(Boolean);

  return [
    {
      role: "system",
      content:
        "You check videos for a student study app. Answer STUDY if the video teaches or informs: lessons, lectures, " +
        "explanations, tutorials (including music, art or sports technique), documentaries, news, science, skills, " +
        "careers or general knowledge. Answer ENTERTAINMENT if it is mainly for fun: songs and music videos, movie or " +
        "drama scenes, trailers, comedy, pranks, vlogs, gaming, reactions, dance, celebrity content. " +
        "Reply with exactly one word: STUDY or ENTERTAINMENT.",
    },
    { role: "user", content: lines.join("\n") },
  ];
}

/**
 * @param {string} text
 * @returns {"educational" | "entertainment" | null}
 */
export function parseClassifierVerdict(text) {
  const t = String(text || "").toUpperCase();
  const ent = t.lastIndexOf("ENTERTAINMENT");
  const study = t.lastIndexOf("STUDY");
  if (ent === -1 && study === -1) return null;
  return ent > study ? "entertainment" : "educational";
}

export const BLOCKED_MATERIAL_MESSAGE =
  "This file looks like entertainment (songs, movies, dramas). StudyBuddy only accepts education and knowledge material, so it was not saved.";

export const BLOCKED_VIDEO_MESSAGE =
  "This looks like a song or entertainment video. StudyBuddy only works with study videos, so please paste a lesson, lecture or explainer instead.";

/** True when an AI reply is the study-only refusal. */
export function isStudyRefusal(text) {
  return String(text || "").trimStart().startsWith(STUDY_REFUSAL_PREFIX);
}

/**
 * Quick check on an uploaded file's name ("Pushpa_songs_lyrics.pdf").
 * @param {string} fileName
 * @returns {"entertainment" | "unsure"}
 */
export function classifyFileNameHeuristic(fileName) {
  const name = String(fileName || "").replace(/\.[^.]+$/, "").replace(/[_\-.]+/g, " ");
  return classifyVideoHeuristic({ title: name }) === "entertainment" ? "entertainment" : "unsure";
}

/**
 * Messages for the AI check on an uploaded study material.
 * @param {{ fileName?: string, text?: string }} material
 */
export function buildMaterialClassifierMessages(material) {
  return [
    {
      role: "system",
      content:
        "You check files students upload to a study app. Answer STUDY if the file is study or knowledge material: " +
        "notes, textbooks, question papers, articles, research, reports, manuals, resumes, or anything informative. " +
        "Answer ENTERTAINMENT if it is mainly for fun: song lyrics, movie or drama scripts and gossip, jokes, memes, " +
        "fan fiction, game guides, celebrity content. Reply with exactly one word: STUDY or ENTERTAINMENT.",
    },
    {
      role: "user",
      content: `File name: ${String(material?.fileName || "").slice(0, 200)}\nContent excerpt: ${String(material?.text || "").slice(0, 2000)}`,
    },
  ];
}

/**
 * Obvious entertainment asks typed by a student ("sing a song", "tell me a
 * joke", "paata padu"). groq.ts answers these with the refusal directly,
 * without calling the model, so no prompt wording can talk its way past it.
 * Only short typed messages are checked: long texts are app-built prompts,
 * transcripts or uploaded material, which the model judges instead.
 */
const ENTERTAINMENT_ASK_PATTERN = new RegExp(
  "(" +
    [
      "\\bsing\\b", "\\bsong(s)?\\b", "\\blyrics?\\b", "\\brap\\b", "\\bjokes?\\b", "\\bmemes?\\b",
      "\\bmovies?\\b", "\\bfilms?\\b", "\\bweb ?series\\b", "\\bnetflix\\b", "\\banime\\b", "\\bcartoon",
      "\\bcelebrit", "\\bactor\\b", "\\bactress\\b", "\\bheroine\\b", "\\bgossip\\b", "\\bcricket score",
      "\\bipl\\b", "\\bvideo games?\\b", "\\bmobile games?\\b", "\\bplay(ing)? (a )?games?\\b", "\\bgaming\\b", "\\bfree fire\\b", "\\bpubg\\b", "\\bbgmi\\b", "\\bminecraft\\b",
      "\\bprank", "\\bdrama\\b", "\\bserial\\b", "\\bbigg boss\\b", "\\bpaata\\b", "\\bpaatalu\\b", "\\bpaadu\\b",
      "\\bgaana\\b", "\\bgaane\\b", "\\bsunao\\b", "\\bcinema\\b", "\\bshayari\\b", "\\bdance\\b",
      "\\bentertain", "\\bfunny\\b", "\\btell (me )?a story\\b", "\\bbedtime story\\b", "\\bpoem\\b", "\\bpoetry\\b", "\\bgo on a date\\b", "\\bgirlfriend\\b",
      "\\bboyfriend\\b", "\\bflirt", "\\bpickup line",
    ].join("|") +
    ")",
  "i"
);

/** Words that turn the same topic into a study question ("physics of sound in songs"). */
const STUDY_INTENT_PATTERN = new RegExp(
  "\\b(" +
    [
      "explain", "why", "how does", "how do", "what is", "what are", "history of", "physics", "chemistry",
      "biology", "math", "economics", "theory", "science", "analy[sz]e", "analysis", "essay", "literature",
      "grammar", "meaning of", "define", "definition", "mnemonic", "memori[sz]e", "remember", "exam",
      "syllabus", "chapter", "lesson", "summari[sz]e", "summary", "notes", "probability", "statistics",
      "algorithm", "code", "program", "career", "industry", "author", "poet", "figure of speech",
    ].join("|") +
    ")\\b",
  "i"
);

/**
 * @param {unknown} messages chat messages as sent to /api/groq
 * @returns {boolean} true when the student's latest message is plainly entertainment
 */
export function isEntertainmentAsk(messages) {
  if (!Array.isArray(messages)) return false;
  let last = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === "user") { last = messages[i]; break; }
  }
  if (!last) return false;
  let text = "";
  if (typeof last.content === "string") text = last.content;
  else if (Array.isArray(last.content)) {
    text = last.content.filter((p) => p?.type === "text").map((p) => p.text || "").join(" ");
  }
  text = text.trim();
  if (!text || text.length > 300) return false;
  return ENTERTAINMENT_ASK_PATTERN.test(text) && !STUDY_INTENT_PATTERN.test(text);
}

export const STUDY_REFUSAL_MESSAGE =
  STUDY_REFUSAL_PREFIX +
  " I can only help with education and knowledge, so I can't do entertainment requests like songs, movies, games or jokes." +
  " Ask me about any subject, exam, concept or skill you are learning and I'll gladly help!";
