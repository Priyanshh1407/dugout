// A deliberately tiny markdown reader for our own committed report (docs/backtest.md):
// headings, paragraphs, bullet lists, tables, one image, **bold** and `code`. Not for
// untrusted input, and no HTML is ever produced from strings: it returns plain blocks.
export type Inline = { t: "text" | "b" | "code"; v: string };
export type Block =
  | { k: "h"; level: 1 | 2; text: Inline[] }
  | { k: "p"; text: Inline[] }
  | { k: "ul"; items: Inline[][] }
  | { k: "table"; head: Inline[][]; rows: Inline[][][] }
  | { k: "img"; alt: string; src: string };

export function inline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*(.+?)\*\*|`(.+?)`/g;
  let last = 0, mt: RegExpExecArray | null;
  while ((mt = re.exec(s))) {
    if (mt.index > last) out.push({ t: "text", v: s.slice(last, mt.index) });
    out.push(mt[1] != null ? { t: "b", v: mt[1] } : { t: "code", v: mt[2] });
    last = re.lastIndex;
  }
  if (last < s.length) out.push({ t: "text", v: s.slice(last) });
  return out;
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));

export function parse(md: string): Block[] {
  const lines = md.replace(/\r/g, "").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) out.push({ k: "p", text: inline(para.join(" ")) }); para = []; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const h = l.match(/^(#{1,2}) (.*)/);
    const img = l.match(/^!\[(.*?)\]\((.*?)\)\s*$/);
    if (!l.trim()) { flush(); continue; }
    if (h) { flush(); out.push({ k: "h", level: h[1].length as 1 | 2, text: inline(h[2]) }); continue; }
    if (img) { flush(); out.push({ k: "img", alt: img[1], src: img[2] }); continue; }
    if (l.startsWith("|") && lines[i + 1]?.match(/^\|[-| ]+\|$/)) {
      flush();
      const head = cells(l), rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].startsWith("|")) rows.push(cells(lines[i++]));
      i--;
      out.push({ k: "table", head, rows });
      continue;
    }
    if (l.startsWith("- ")) {
      flush();
      const items: Inline[][] = [];
      while (i < lines.length && lines[i].startsWith("- ")) items.push(inline(lines[i++].slice(2)));
      i--;
      out.push({ k: "ul", items });
      continue;
    }
    para.push(l.trim());
  }
  flush();
  return out;
}
