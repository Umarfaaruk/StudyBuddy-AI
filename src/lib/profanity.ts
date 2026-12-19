/**
 * Bad-word filter for text that students type into the app (issue reports,
 * feedback, testimonials, AI chat). It covers English plus the Indian
 * languages our users write in, both romanized ("Tenglish", "Hinglish") and
 * in native script.
 *
 * Matching rules, chosen to avoid blocking normal study text:
 *  - Latin text is lowercased, accents stripped, leetspeak undone (f*ck, sh1t,
 *    @ss) and repeated letters collapsed (fuuuck -> fuck).
 *  - WORDS must match a whole word, so "class", "assess", "Scunthorpe" and
 *    "dengue" are fine. ROOTS are long and distinctive enough to match inside a
 *    word (motherfucker, behenchodd).
 *  - Spaced-out letters ("f u c k", "f.u.c.k") are joined and checked again.
 *  - Native-script entries match anywhere in the text.
 *
 * Deliberately NOT listed: biology terms (sex, breast, penis, vagina...) and
 * short or everyday tokens that are also normal words (bc, mc, "chod do",
 * "munda", "chudi", "poor", "Sunni"), so NEET/JEE content is never rejected.
 * Tests: tests/unit/profanity.test.mjs
 */

export const PROFANITY_MESSAGE =
  "Please keep it respectful. Your message has words we don't allow, in any language. Remove them and try again.";

// Whole-word matches (romanized). Repeated letters are also forgiven: "fuuuck", "chuttiya".
const WORDS = [
  // English
  "fuck", "fucker", "fucking", "fuk", "fck", "fuq", "shit", "shity", "bulshit", "bitch", "biches",
  "bastard", "ashole", "ass", "asshole", "arse", "arsehole", "dick", "dickhead", "cunt", "whore", "slut",
  "pusy", "porn", "porno", "nigger", "niggers", "nigga", "niggas", "fagot", "fag", "retard", "wtf", "stfu", "motherfucker",
  "jackas", "dumbas", "wanker", "twat", "cocksucker", "boobs",
  // Hindi / Urdu (romanized)
  "madarchod", "madarchot", "maderchod", "behenchod", "bhenchod", "benchod", "behnchod", "chutiya",
  "chutia", "chutiye", "chut", "chodu", "lund", "lauda", "lavda", "lawda", "loda", "lodu",
  "gand", "gandu", "randi", "bhosdi", "bhosdike", "bhosda", "bhosdiwala", "bsdk", "harami",
  "haramzada", "haramkhor", "kamina", "kamine", "jhat", "jhatu", "chinal", "bhadwa", "bhadve",
  "bhadva", "tatte", "gandmasti",
  // Telugu (romanized)
  "dengu", "dengey", "dengei", "dengai", "dengutha", "denguta", "dengichuko", "dengulata", "dengina",
  "lanja", "lanjakoduka", "lanjakodaka", "lanjakodka", "lanjaa", "pukku", "puku",   "gudha", "sulli", "sulliga", "modda", "kojja", "kojjaa", "erripuku", "nakodaka",
  "bokkalo", "mundamopi", "dengudu",
  // Tamil (romanized)
  "thevidiya", "thevdiya", "thevidya", "otha", "ommala", "punda", "pundai", "koothi",
  "oombu", "thayoli",   // Kannada (romanized)
  "sule", "soole", "suley", "bolimaga", "tunne", "nin amman",
  // Malayalam (romanized)
  "myre", "myr", "myru", "pooru", "kunna", "thayoli", "pulayadi",
  // Bengali / Marathi (romanized)
  "bokachoda", "khanki", "chudir", "zavadya", "zhavadya", "bhikarchot",
  // Spanish
  "puta", "puto", "mierda", "pendejo", "cabron", "joder",
];

// Matched anywhere inside a word (long, distinctive roots only).
const ROOTS = [
  "fuck", "motherf", "madarchod", "maderchod", "behenchod", "bhenchod", "behnchod", "chutiy",
  "bhosd", "lanjakod", "dengich", "thevid", "bokachod", "bulshit", "cocksuck",
];

// Native-script entries (matched as substrings).
const NATIVE = [
  // Devanagari (Hindi/Marathi)
  "चूतिया", "चुतिया", "मादरचोद", "भेनचोद", "बहनचोद", "भोसड़ी", "भोसडी", "गांडू", "गाँड", "लौड़ा", "लौडा",
  "लंड", "रंडी", "हरामी", "हरामज़ादा", "कमीना", "चोद", "झाट",
  // Telugu
  "లంజ", "దెంగు", "దెంగ", "మొడ్డ", "పూకు", "గుద్ద", "సుల్లి", "కొజ్జా", "ముండ",
  // Tamil
  "தேவடியா", "புண்டை", "ஓத்தா", "சுன்னி", "கூதி", "ஓம்மால",
  // Kannada
  "ಸೂಳೆ", "ಬೋಳಿಮಗ", "ತುಣ್ಣೆ", "ತಿಕ",
  // Malayalam
  "മൈര്", "പൂറ്", "കുണ്ണ", "തായോളി",
  // Bengali
  "বোকাচোদা", "খানকি", "মাগী", "চুদি",
  // Urdu
  "مادرچود", "بہنچود", "چوتیا", "گانڈو", "حرامی", "رنڈی",
];

const LEET: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b",
  "@": "a", "$": "s", "!": "i", "|": "i", "+": "t",
};

/** Collapse runs of the same letter: "fuuuck" -> "fuck". */
function collapse(s: string): string {
  return s.replace(/(.)\1+/g, "$1");
}

// Collapsed forms that are ordinary words, so they only match when spelled exactly
// ("ass" is blocked but "as" is not; "soole" is blocked but "sole" is not; "Niger" is fine).
const SAFE_COLLAPSED = new Set([
  "as", "moda", "bobs", "pus", "gud", "niger", "kuna", "ombu", "sole", "tate", "tune", "suni",
]);

const RAW_SET = new Set(WORDS.filter((w) => !/\s/.test(w)));
const COLLAPSED_SET = new Set(
  [...RAW_SET].map(collapse).filter((w) => !SAFE_COLLAPSED.has(w)),
);
const MULTI_WORD = WORDS.filter((w) => /\s/.test(w)).map(collapse);
const ROOT_LIST = ROOTS.map(collapse);

function tokenBad(token: string): boolean {
  if (!token) return false;
  if (RAW_SET.has(token)) return true;
  const t = collapse(token);
  if (COLLAPSED_SET.has(t)) return true;
  return ROOT_LIST.some((r) => t.includes(r));
}

/** True when the text contains a word on the block list. */
export function containsProfanity(text: string | null | undefined): boolean {
  if (!text) return false;
  const raw = String(text);

  for (const w of NATIVE) {
    if (raw.includes(w)) return true;
  }

  // A "*" inside a word usually hides a vowel (f*ck, sh*t, b*tch): try each.
  const base = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[0-9@$!|+]/g, (ch) => LEET[ch] ?? ch);
  const variants = base.includes("*")
    ? ["u", "i", "a", "o", "e"].map((v) => base.replace(/([a-z])\*+([a-z])/g, `$1${v}$2`))
    : [base];

  for (const latin of variants) {
    const tokens = latin.split(/[^a-z]+/).filter(Boolean);
    if (tokens.some(tokenBad)) return true;

    // Spaced-out letters: "f u c k", "f.u.c.k", "f-u-c-k".
    let run = "";
    for (const tok of [...tokens, ""]) {
      if (tok.length === 1) {
        run += tok;
        continue;
      }
      if (run.length >= 3 && tokenBad(run)) return true;
      run = "";
    }

    if (MULTI_WORD.length) {
      const joined = ` ${collapse(tokens.join(" "))} `;
      if (MULTI_WORD.some((p) => joined.includes(` ${p} `))) return true;
    }
  }
  return false;
}

/** Returns the first field name (from the object's keys) whose value has a bad word, or null. */
export function findProfaneField<T extends Record<string, unknown>>(fields: T): keyof T | null {
  for (const key of Object.keys(fields) as (keyof T)[]) {
    const v = fields[key];
    if (typeof v === "string" && containsProfanity(v)) return key;
  }
  return null;
}
