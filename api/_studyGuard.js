/**
 * STUDY GUARD — keep StudyBudieai about studying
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
export const STUDY_REFUSAL_PREFIX = "⚠️ StudyBudieai is for studying only.";

export const STUDY_ONLY_POLICY = [
  "You are part of StudyBudieai, a study app for students. Only help with learning:",
  "school and college subjects, competitive exams, skills (coding, languages, music theory, art technique and similar),",
  "general knowledge, current affairs, careers and study planning.",
  "If a request is purely for entertainment, such as song lyrics, singing or rating songs, movie, drama or web series plots,",
  "recaps or recommendations, celebrity gossip, memes, jokes, pranks, game walkthroughs or cheats, or chit-chat with no",
  "learning goal, do not do it. Start your reply with exactly this text: " + "⚠️ StudyBudieai is for studying only." +
  " Then add one friendly sentence that StudyBudieai only helps with education and knowledge, and suggest a related study",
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
  // A Music category alone is not enough ("Guitar chords for beginners" is
  // filed under Music): let the AI classifier read the transcript.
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
  "This file looks like entertainment (songs, movies, dramas). StudyBudieai only accepts education and knowledge material, so it was not saved.";

export const BLOCKED_VIDEO_MESSAGE =
  "This looks like a song or entertainment video. StudyBudieai only works with study videos, so please paste a lesson, lecture or explainer instead.";

/**
 * The prefix used before the StudyBudieai rename. Still accepted so a reply
 * cached or produced mid-deploy under the old name is recognised too.
 */
const LEGACY_STUDY_REFUSAL_PREFIX = "⚠️ StudyBuddy is for studying only.";

/** True when an AI reply is the study-only refusal. */
export function isStudyRefusal(text) {
  const t = String(text || "").trimStart();
  return t.startsWith(STUDY_REFUSAL_PREFIX) || t.startsWith(LEGACY_STUDY_REFUSAL_PREFIX);
}

/**
 * Only unambiguous words reject a file by name alone. Words like "serial" or
 * "reaction" also name real study topics, so those files are judged by their
 * content instead.
 */
const STRONG_FILENAME_PATTERN = new RegExp(
  "(" +
    [
      "\\bsongs?\\b", "\\blyric(al|s)?\\b", "\\bjukebox\\b", "\\bremix\\b", "\\bkaraoke\\b",
      "\\btrailer\\b", "\\bteaser\\b", "full movie", "web ?series", "\\bepisode ?\\d+", "\\bpranks?\\b",
      "\\bmemes?\\b", "\\bgameplay\\b", "\\bbgm\\b", "whatsapp status", "\\bshayari\\b",
    ].join("|") +
    ")",
  "i"
);

/**
 * Quick check on an uploaded file's name ("Pushpa_songs_lyrics.pdf").
 * @param {string} fileName
 * @returns {"entertainment" | "unsure"}
 */
export function classifyFileNameHeuristic(fileName) {
  const name = String(fileName || "").replace(/\.[^.]+$/, "").replace(/[_\-.]+/g, " ");
  return STRONG_FILENAME_PATTERN.test(name) && !EDU_PATTERN.test(name) ? "entertainment" : "unsure";
}

/**
 * Messages for the AI check on an uploaded study material.
 * @param {{ fileName?: string, text?: string }} material
 */
/** Opening of the material classifier's system prompt; groq.ts checks it. */
export const MATERIAL_CLASSIFIER_PREFIX = "You check files students upload to a study app.";

/**
 * True only for a request shaped exactly like buildMaterialClassifierMessages,
 * so purpose "classify" cannot be used to slip a normal chat past the gate.
 * @param {unknown} messages
 */
export function isMaterialClassifierRequest(messages) {
  return (
    Array.isArray(messages) &&
    messages.length === 2 &&
    messages[0]?.role === "system" &&
    typeof messages[0]?.content === "string" &&
    messages[0].content.startsWith(MATERIAL_CLASSIFIER_PREFIX) &&
    messages[1]?.role === "user" &&
    typeof messages[1]?.content === "string" &&
    messages[1].content.startsWith("File name: ")
  );
}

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
      // Asks that are entertainment whatever the topic
      "\\bsing\\b", "\\blyrics?\\b", "\\brap\\b", "\\bjokes?\\b", "\\bmemes?\\b", "\\bpranks?\\b",
      "\\bpickup line", "\\bflirt", "\\b(hottest|sexiest|cutest) (actor|actress|hero|heroine|celebrit)", "\\bgirlfriend\\b", "\\bboyfriend\\b", "\\bgo on a date\\b", "\\bgossip\\b",
      "\\bpaata\\b", "\\bpaatalu\\b", "\\bpaadu\\b", "\\bgaana\\b", "\\bgaane\\b", "\\bsunao\\b", "\\bshayari\\b",
      "\\bfree fire\\b", "\\bpubg\\b", "\\bbgmi\\b", "\\bminecraft\\b", "\\bbigg boss\\b", "\\bcricket score",
      "\\btell (me )?a story\\b", "\\bbedtime story\\b", "\\bentertain (me|us)\\b", "\\bsomething funny\\b",
      // Topic words only count together with an entertainment verb
      "\\b(suggest|recommend|best|top \\d+|watch|download|stream|review|rate|latest|trending|new|plot|recap|cast|spoilers?|ending)\\b" +
        ".{0,40}\\b(songs?|movies?|films?|web ?series|series|shows?|anime|cartoons?|dramas?|tv serials?|video games?|mobile games?|games?|music|albums?|actors?|actress(es)?|celebrit(y|ies)|reels?)\\b",
      "\\b(songs?|movies?|films?|web ?series|series|shows?|anime|cartoons?|dramas?|tv serials?|video games?|mobile games?|games?|music|albums?)\\b" +
        ".{0,40}\\b(suggest|recommend|to watch|to play|to listen|download|review|plot|recap|cast|spoilers?|ending)\\b",
      "\\bplay(ing)? (a )?(video |mobile )?games?\\b", "\\bwrite (me )?a (song|poem|rap)\\b", "\\bpoem for fun\\b",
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
      "when was", "when did", "who invented", "invented", "invention", "origin", "evolution", "impact of",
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
  return isEntertainmentText(text);
}

function isEntertainmentText(text) {
  return ENTERTAINMENT_ASK_PATTERN.test(text) && !STUDY_INTENT_PATTERN.test(text);
}

/**
 * Library search queries. Unlike chat there is no model behind the search to
 * catch what slips through, so there is no length exemption here; plain topic
 * words ("song lyrics", "bollywood movies") are blocked too, while subject
 * searches ("film studies", "history of cinema") pass.
 * @param {string} query
 */
export function isEntertainmentQuery(query) {
  const text = String(query || "").trim();
  if (!text) return false;
  if (isEntertainmentText(text)) return true;
  const topicOnly = /\b(songs?|lyrics?|movies?|web ?series|anime|cartoons?|dramas?|tv serials?|video games?|celebrit(y|ies)|jokes?|memes?|bollywood|tollywood|kollywood|hollywood)\b/i;
  return topicOnly.test(text) && !STUDY_INTENT_PATTERN.test(text) && !/\b(stud(y|ies)|history|science|technology|engineering|research|textbook)\b/i.test(text);
}

export const STUDY_REFUSAL_MESSAGE =
  STUDY_REFUSAL_PREFIX +
  " I can only help with education and knowledge, so I can't do entertainment requests like songs, movies, games or jokes." +
  " Ask me about any subject, exam, concept or skill you are learning and I'll gladly help!";
