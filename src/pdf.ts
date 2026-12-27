// Writes a plain, clean PDF with the fonts every PDF reader has built in. No dependency.
// The text stays real text, so application systems and screen readers can read it.
const REGULAR = widths([
  '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722',
  '667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222',
  '222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 350 556 350 222 556 333 1000 556 556 333 1000 667 333 1000 350 611',
  '350 350 222 222 333 333 350 556 1000 333 1000 500 333 944 350 500 667 278 333 556 556 556 556 260 556 333 737 370 556 584 333 737 333 400 584 333 333',
  '333 556 537 278 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778',
  '722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500',
  '556 500',
].join(' '));
const BOLD = widths([
  '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722',
  '667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278',
  '278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 350 556 350 278 556 500 1000 556 556 333 1000 667 333 1000 350 611',
  '350 350 278 278 500 500 350 556 1000 333 1000 556 333 944 350 500 667 278 333 556 556 556 556 280 556 333 737 370 556 584 333 737 333 400 584 333 333',
  '333 611 556 278 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778',
  '722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556',
  '611 556',
].join(' '));

const PAGE = { width: 595.28, height: 841.89, margin: 52 };

// The characters 128 to 159 of the Windows alphabet, which the built-in fonts use.
const HIGH: Record<string, number> = {
  '\u20ac': 128, '\u201a': 130, '\u0192': 131, '\u201e': 132, '\u2026': 133, '\u2020': 134, '\u2021': 135, '\u02c6': 136,
  '\u2030': 137, '\u0160': 138, '\u2039': 139, '\u0152': 140, '\u017d': 142, '\u2018': 145, '\u2019': 146, '\u201c': 147,
  '\u201d': 148, '\u2022': 149, '\u2013': 150, '\u2014': 151, '\u02dc': 152, '\u2122': 153, '\u0161': 154, '\u203a': 155,
  '\u0153': 156, '\u017e': 158, '\u0178': 159,
};
const PLAIN: Record<string, string> = {
  '\u0141': 'L', '\u0142': 'l', '\u0110': 'D', '\u0111': 'd', '\u0131': 'i', '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2015': '-', '\u2212': '-',
  '\u2192': '->', '\u25cf': '\u2022', '\u25aa': '\u2022', '\u2032': "'", '\u2033': '"', '\u2044': '/', '\u2265': '>=', '\u2264': '<=',
};

function widths(list: string): number[] {
  return list.split(' ').map(Number);
}

function codeOf(ch: string): number | null {
  const n = ch.codePointAt(0) as number;
  if ((n >= 32 && n <= 126) || (n >= 160 && n <= 255)) return n;
  return HIGH[ch] ?? null;
}

// Letters the built-in fonts cannot draw. A name in another alphabet must be said out loud, never dropped.
export function unwritable(text: string): string[] {
  const missing = new Set<string>();
  for (const ch of tidy(text)) if (ch !== '\n' && codeOf(ch) === null) missing.add(ch);
  return Array.from(missing);
}

// Keeps what the font has, and takes the accent off letters it does not have (such as the g in Erdogan).
function tidy(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC').replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '').replace(/[\t\u2000-\u200a\u202f\u205f\u3000]/g, ' ')) {
    if (ch === '\n' || codeOf(ch) !== null) {
      out += ch;
      continue;
    }
    const bare = PLAIN[ch] ?? ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    out += bare && Array.from(bare).every((c) => codeOf(c) !== null) ? bare : ch;
  }
  return out;
}

export function textWidth(text: string, size: number, bold = false): number {
  const table = bold ? BOLD : REGULAR;
  let sum = 0;
  for (const ch of tidy(text)) sum += table[(codeOf(ch) ?? 63) - 32];
  return (sum * size) / 1000;
}

function wrap(text: string, size: number, bold: boolean, room: number): string[] {
  const lines: string[] = [];
  for (const part of tidy(text).split('\n')) {
    let line = '';
    for (let word of part.split(/ +/).filter(Boolean)) {
      // One word wider than the page, such as a long link, is cut instead of running off it.
      while (textWidth(word, size, bold) > room) {
        let cut = word.length - 1;
        while (cut > 1 && textWidth(word.slice(0, cut), size, bold) > room) cut--;
        if (line) lines.push(line);
        line = '';
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(next, size, bold) > room) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
  }
  return lines;
}

// A PDF string in hex, so no bracket or backslash in the text can ever end it early.
function hex(text: string): string {
  let out = '';
  for (const ch of tidy(text)) out += (codeOf(ch) ?? 63).toString(16).padStart(2, '0');
  return `<${out}>`;
}

export interface TextOptions {
  size?: number;
  bold?: boolean;
  gray?: boolean;
  center?: boolean;
  // Space under the text.
  after?: number;
  // Keeps the text together with this much room below it, so a heading never ends a page.
  keep?: number;
  // Shown on the right side of the first line, such as dates.
  right?: string;
  bullet?: boolean;
}

export class PdfPage {
  private readonly pages: string[][] = [[]];
  private y = PAGE.height - PAGE.margin;

  get pageCount(): number {
    return this.pages.length;
  }

  private put(op: string): void {
    this.pages[this.pages.length - 1].push(op);
  }

  private room(needed: number): void {
    if (this.y - needed >= PAGE.margin) return;
    this.pages.push([]);
    this.y = PAGE.height - PAGE.margin;
  }

  private draw(text: string, x: number, size: number, bold: boolean, gray: boolean): void {
    this.put(`BT ${gray ? '0.35 g' : '0.1 g'} /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${this.y.toFixed(2)} Td ${hex(text)} Tj ET`);
  }

  text(text: string, options: TextOptions = {}): void {
    const { size = 10, bold = false, gray = false, center = false, after = 0, keep = 0, right = '', bullet = false } = options;
    const height = size * 1.35;
    const left = PAGE.margin + (bullet ? 12 : 0);
    const full = PAGE.width - PAGE.margin - left;
    const rightWidth = right ? textWidth(right, 9) + 12 : 0;
    const lines = wrap(text, size, bold, full - rightWidth);
    this.room(height + keep);
    lines.forEach((line, i) => {
      this.room(height);
      this.y -= size;
      if (bullet && i === 0) this.draw('\u2022', PAGE.margin + 2, size, false, false);
      this.draw(line, center ? (PAGE.width - textWidth(line, size, bold)) / 2 : left, size, bold, gray);
      if (right && i === 0) this.draw(right, PAGE.width - PAGE.margin - textWidth(right, 9), 9, false, true);
      this.y -= height - size;
    });
    this.y -= after;
  }

  heading(text: string): void {
    this.room(60);
    this.y -= 8;
    this.text(text.toUpperCase(), { size: 9.5, bold: true });
    this.y -= 1;
    this.put(`0.75 G 0.6 w ${PAGE.margin} ${this.y.toFixed(2)} m ${(PAGE.width - PAGE.margin).toFixed(2)} ${this.y.toFixed(2)} l S`);
    this.y -= 6;
  }

  toBuffer(title: string, author: string): Buffer {
    const count = this.pages.length;
    const objects: string[] = [
      '<< /Type /Catalog /Pages 2 0 R /Lang (en) >>',
      `<< /Type /Pages /Count ${count} /Kids [${this.pages.map((_p, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Title ${hex(title)} /Author ${hex(author)} >>`,
    ];
    this.pages.forEach((ops, i) => {
      const stream = ops.join('\n');
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      );
    });
    // Everything in the file is plain ASCII, so characters and bytes are the same count.
    let out = '%PDF-1.4\n';
    const starts: number[] = [];
    objects.forEach((body, i) => {
      starts.push(out.length);
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const table = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${table}\n%%EOF\n`;
    return Buffer.from(out, 'ascii');
  }
}
