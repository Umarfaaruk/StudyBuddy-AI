import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

/**
 * One markdown renderer for every AI answer in the app (tutor, doubts,
 * summaries, chat). Callers keep their own `prose` wrapper for spacing and
 * colour; this component fixes the things the models get wrong everywhere:
 *
 *  - `<br>` inside table cells. GFM tables cannot hold newlines, so models
 *    write `<br>` instead. Raw HTML is not rendered (on purpose: the text is
 *    model output), so it used to show up as literal "<br>" text. The
 *    remarkBreaks plugin below turns exactly that tag into a real line break
 *    and leaves every other HTML tag untouched.
 *  - Inline code. The old styles put a dark slate box behind dark text and
 *    the typography plugin added literal backticks around it. Chips now use a
 *    light tint and inherit the surrounding text colour, so they read on
 *    light and dark backgrounds alike.
 *  - Wide tables scroll inside the bubble instead of overflowing it.
 *  - Math. gpt-oss writes LaTeX as \( F = ma \) and \[ ... \], which used to
 *    show as raw text. normalizeMath rewrites those to $$ delimiters (outside
 *    code) and KaTeX typesets them. A single $ is NOT math, so prices like
 *    "$5 to $10" stay plain text.
 */

const CODE_SPLIT = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g;
const DISPLAY_MATH = /\\\[([\s\S]+?)\\\]/g;
const INLINE_MATH = /\\\(([\s\S]+?)\\\)/g;

export function normalizeMath(md: string): string {
  return md
    .split(CODE_SPLIT)
    .map((part, i) => {
      if (i % 2 === 1) return part; // code: leave untouched
      return part
        .replace(DISPLAY_MATH, (_, m: string) => "\n$$\n" + m.trim() + "\n$$\n")
        .replace(INLINE_MATH, (_, m: string) => "$$" + m.trim() + "$$");
    })
    .join("");
}

type MdNode = { type: string; value?: string; children?: MdNode[] };

const BR_TAG = /^<br\s*\/?>$/i;
const BR_SPLIT = /(<br\s*\/?>)/gi;
const INLINE_TAG = /^<\/?(b|i|u|em|strong|sup|sub|small|span|mark)(\s[^>]*)?>$/i;

function replaceBreaks(node: MdNode) {
  if (!node.children) return;
  const next: MdNode[] = [];
  for (const child of node.children) {
    if (child.type === "html" && child.value && BR_TAG.test(child.value.trim())) {
      next.push({ type: "break" });
      continue;
    }
    // Simple formatting tags (<b>, </i>, <sup> ...) would otherwise print as
    // literal text. Drop the tag and keep the words between them.
    if (child.type === "html" && child.value && INLINE_TAG.test(child.value.trim())) {
      continue;
    }
    // `<br>` that ended up inside plain text (e.g. escaped by the model)
    if (child.type === "text" && child.value && BR_SPLIT.test(child.value)) {
      BR_SPLIT.lastIndex = 0;
      for (const part of child.value.split(BR_SPLIT)) {
        if (!part) continue;
        next.push(BR_TAG.test(part) ? { type: "break" } : { type: "text", value: part });
      }
      continue;
    }
    BR_SPLIT.lastIndex = 0;
    replaceBreaks(child);
    next.push(child);
  }
  node.children = next;
}

export function remarkBreaks() {
  return (tree: MdNode) => replaceBreaks(tree);
}

const baseComponents: Components = {
  code: ({ className, children }) => {
    // Fenced blocks carry a language class or span several lines; they are
    // styled by `pre` below and must not get the inline chip look.
    const isBlock = /language-/.test(className ?? "") || String(children).includes("\n");
    if (isBlock) return <code className={className}>{children}</code>;
    return (
      <code className="rounded-md border border-black/10 bg-black/[0.05] px-1.5 py-0.5 font-mono text-[0.85em] font-medium text-[inherit] before:content-none after:content-none dark:border-white/15 dark:bg-white/10">
        {children}
      </code>
    );
  },
  // Block code keeps a dark panel with light text in both themes.
  pre: ({ children }) => (
    <pre className="my-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-[0.85em] leading-relaxed text-slate-100 [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-slate-100 [&_code]:before:content-none [&_code]:after:content-none">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto">
      <table className="my-0 w-full">{children}</table>
    </div>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
};

export function AIMarkdown({
  children,
  components,
}: {
  children: string;
  components?: Components;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }], remarkBreaks]}
      rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
      components={{ ...baseComponents, ...components }}
    >
      {normalizeMath(children)}
    </ReactMarkdown>
  );
}

export default AIMarkdown;
