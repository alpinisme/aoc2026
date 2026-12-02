// Render a puzzle page as Markdown. AoC pages use a small set of tags
// (h2, p, em, code, pre, a, span, ul/li), so a targeted converter is enough.
//
//   <em>…</em>              → **…**   (AoC's highlighted text)
//   <code><em>x</em></code> → **`x`** (usually an answer)
//   <pre><code>…</code></pre> → fenced code block
//   <span title="…">        → footnote with the hover text
//   "Your puzzle answer was …" paragraphs are kept; the rest of the page is dropped.

import { decodeHtml } from "./puzzle.ts";

export function puzzleToMarkdown(html: string, url: string): string {
  const main = /<main>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? html;
  // Articles, and the "Your puzzle answer was" paragraphs that follow each solved part, in page order.
  const pieces = [...main.matchAll(/<article class="day-desc">([\s\S]*?)<\/article>|<p>(Your puzzle answer was[\s\S]*?)<\/p>/g)].map((m) =>
    m[1] !== undefined ? m[1] : `<p>${m[2]}</p>`,
  );
  const footnotes: string[] = [];
  const body = pieces.map((p) => convert(p, url, footnotes)).join("\n\n");
  const notes = footnotes.map((t, i) => `[^${i + 1}]: ${t}`).join("\n");
  return `${body.trim()}\n\n<${url}>\n${notes ? `\n${notes}\n` : ""}`;
}

function convert(html: string, url: string, footnotes: string[]): string {
  // Finished markdown is parked behind placeholders so later steps (escaping, tag stripping) leave it alone.
  const held: string[] = [];
  const hold = (md: string) => `\u0000${held.push(md) - 1}\u0000`;
  const text = (s: string) => decodeHtml(s).replace(/([\\*_`[\]])/g, "\\$1");
  const code = (s: string) => {
    const t = decodeHtml(s);
    return t.includes("`") ? `\`\` ${t} \`\`` : `\`${t}\``;
  };

  let s = html;
  s = s.replace(/<pre><code>([\s\S]*?)<\/code><\/pre>/g, (_, c: string) => `\n\n${hold(`\`\`\`\n${decodeHtml(c).replace(/\n$/, "")}\n\`\`\``)}\n\n`);
  s = s.replace(/<code><em>([\s\S]*?)<\/em><\/code>|<em><code>([\s\S]*?)<\/code><\/em>/g, (_, a?: string, b?: string) => hold(`**${code(a ?? b!)}**`));
  s = s.replace(/<code>([\s\S]*?)<\/code>/g, (_, c: string) => hold(code(c)));
  s = s.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/g, (_, h: string) => `\n\n${hold(`## ${decodeHtml(h).trim()}`)}\n\n`);
  s = s.replace(/<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href: string, t: string) => hold(`[${text(t)}](${new URL(decodeHtml(href), url).href})`));
  s = s.replace(/<span title="([^"]*)">([\s\S]*?)<\/span>/g, (_, title: string, t: string) => {
    footnotes.push(decodeHtml(title));
    return `${t}${hold(`[^${footnotes.length}]`)}`;
  });
  s = s.replace(/<em[^>]*>([\s\S]*?)<\/em>/g, (_, t: string) => hold(`**${text(t).trim()}**`));
  s = s.replace(/<li>/g, `\n${hold("- ")}`).replace(/<\/?(ul|ol)>/g, "\n");
  s = s.replace(/<\/?p[^>]*>/g, "\n\n");

  // Whatever is left is plain text (plus stray tags such as <span>, which are dropped).
  s = s
    .split(/(\u0000\d+\u0000)/)
    .map((part) => (/^\u0000\d+\u0000$/.test(part) ? part : text(part.replace(/<[^>]+>/g, ""))))
    .join("");
  // Tidy the prose's whitespace while code blocks are still parked, so their indentation survives.
  s = s
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  // Placeholders can nest (an <em> inside a link), so substitute until none remain.
  while (/\u0000\d+\u0000/.test(s)) s = s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => held[Number(i)]!);
  return s;
}
