const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

// ======================================================================
// FONTS
// Built-in PDFKit fonts (Helvetica) cannot draw arrows or Greek letters
// (→ α β ε ...), which is what grammar / math answers need.
// Put DejaVuSans.ttf, DejaVuSans-Bold.ttf and DejaVuSansMono.ttf in
// <project>/assets/fonts (or install them on the server) for full support.
// If no font is found we fall back to Helvetica + ASCII transliteration.
// ======================================================================

const FONT_DIRS = [
  path.join(__dirname, '../assets/fonts'),
  path.join(__dirname, '../fonts'),
  path.join(__dirname, 'fonts'),
  '/usr/share/fonts/truetype/dejavu',
  '/usr/share/fonts/dejavu',
  '/usr/share/fonts/TTF',
  'C:\\Windows\\Fonts',
];

const FONT_FAMILIES = [
  {
    regular: 'DejaVuSans.ttf',
    bold: 'DejaVuSans-Bold.ttf',
    mono: 'DejaVuSansMono.ttf',
  },
  {
    regular: 'NotoSans-Regular.ttf',
    bold: 'NotoSans-Bold.ttf',
    mono: 'NotoSansMono-Regular.ttf',
  },
];

const findFile = name => {
  for (const dir of FONT_DIRS) {
    const file = path.join(dir, name);
    if (fs.existsSync(file)) return file;
  }
  return null;
};

const resolveFonts = () => {
  for (const family of FONT_FAMILIES) {
    const regular = findFile(family.regular);
    const bold = findFile(family.bold);
    if (regular && bold) {
      return {
        unicode: true,
        files: { regular, bold, mono: findFile(family.mono) },
      };
    }
  }
  return { unicode: false, files: null };
};

// ======================================================================
// TEXT PREPARATION  (LaTeX -> unicode, markdown helpers)
// ======================================================================

const GREEK = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε',
  varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ',
  mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ',
  omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ',
  Sigma: 'Σ', Pi: 'Π', Phi: 'Φ', Omega: 'Ω',
};

const SYMBOLS = {
  rightarrow: '→', to: '→', Rightarrow: '⇒', implies: '⇒',
  leftarrow: '←', Leftarrow: '⇐', leftrightarrow: '↔',
  mid: '|', vert: '|', cdot: '·', times: '×', div: '÷', pm: '±',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠',
  approx: '≈', in: '∈', notin: '∉', cup: '∪', cap: '∩',
  subset: '⊂', subseteq: '⊆', emptyset: '∅', varnothing: '∅',
  infty: '∞', ldots: '…', dots: '…', cdots: '…', star: '*', ast: '*',
  forall: '∀', exists: '∃', land: '∧', lor: '∨', neg: '¬',
  langle: '⟨', rangle: '⟩', therefore: '∴',
  quad: ' ', qquad: ' ', left: '', right: '', big: '', Big: '',
};

const SUB = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅',
  '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋',
  '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ',
  i: 'ᵢ', j: 'ⱼ', n: 'ₙ',
};

const SUP = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵',
  '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻',
  '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ',
};

const ASCII_MAP = {
  '→': '->', '⇒': '=>', '←': '<-', '⇐': '<=', '↔': '<->',
  '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~', '∈': 'in', '∉': 'not in',
  '∪': 'U', '∩': '^', '∅': '{}', '∞': 'inf', '…': '...', '±': '+/-',
  '÷': '/', '⟨': '<', '⟩': '>', '⊂': 'subset', '⊆': 'subset',
  '∀': 'for all', '∃': 'exists', '∧': 'and', '∨': 'or', '¬': 'not',
  '∴': 'therefore', '√': 'sqrt',
};

Object.entries(GREEK).forEach(([name, ch]) => {
  if (!ASCII_MAP[ch]) ASCII_MAP[ch] = name.replace('var', '');
});
Object.entries(SUB).forEach(([plain, ch]) => (ASCII_MAP[ch] = plain));
Object.entries(SUP).forEach(([plain, ch]) => (ASCII_MAP[ch] = plain));

const mapScript = (content, table, marker) => {
  const chars = [...content];
  if (chars.every(c => table[c])) return chars.map(c => table[c]).join('');
  return `${marker}${content}`;
};

// Converts the inside of a $...$ block into readable unicode text.
const latexToText = input => {
  let s = input;

  s = s.replace(/\\([{}%$&#_])/g, (_, c) => `\u0001${c.charCodeAt(0)}\u0002`);

  s = s.replace(
    /\\(?:text|textbf|textit|mathrm|mathbf|mathit|mathsf|mbox|operatorname)\s*\{([^{}]*)\}/g,
    '$1',
  );
  s = s.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)');
  s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)');

  s = s.replace(/\\[,;:! ]/g, ' ');
  s = s.replace(/\\\\/g, ' ');

  s = s.replace(/\\([a-zA-Z]+)/g, (_, name) => {
    if (GREEK[name]) return GREEK[name];
    if (Object.prototype.hasOwnProperty.call(SYMBOLS, name)) return SYMBOLS[name];
    return '';
  });

  s = s.replace(/_\{([^{}]*)\}/g, (_, c) => mapScript(c, SUB, '_'));
  s = s.replace(/_([A-Za-z0-9])/g, (_, c) => mapScript(c, SUB, '_'));
  s = s.replace(/\^\{([^{}]*)\}/g, (_, c) => (c === '*' ? '*' : mapScript(c, SUP, '^')));
  s = s.replace(/\^([A-Za-z0-9+\-*])/g, (_, c) => (c === '*' ? '*' : mapScript(c, SUP, '^')));

  s = s.replace(/[{}]/g, '');
  s = s.replace(/\u0001(\d+)\u0002/g, (_, code) => String.fromCharCode(Number(code)));

  return s.replace(/[ \t]{2,}/g, ' ').trim();
};

// ======================================================================
// UNIVERSITY NAME DETECTION
// Only shows a name that already exists in the analysis object.
// It never guesses or invents a university name.
// ======================================================================

const getUniversityName = data => {
  if (!data || typeof data !== 'object') return '';

  const possibleFields = [
    data.universityName,
    data.university,
    data.institutionName,
    data.institution,
    data.collegeName,
    data.college,
    data.university_name,
    data.institution_name,
    data.college_name,
    data.examUniversity,
    data.examDetails?.universityName,
    data.examDetails?.university,
    data.metadata?.universityName,
    data.metadata?.university,
    data.metadata?.institutionName,
    data.metadata?.collegeName,
  ];

  for (const value of possibleFields) {
    if (typeof value === 'string' && value.trim()) {
      const cleaned = value.trim();

      if (!/^(not available|n\/a|none|unknown|null|-)$/i.test(cleaned)) {
        return cleaned;
      }
    }
  }

  return '';
};

// ======================================================================
// MAIN
// ======================================================================

const generateStudyPDF = analysis => {
  return new Promise((resolve, reject) => {
    try {
      const data = analysis || {};

      const outputDir = path.join(__dirname, '../generated');
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }

      const filename = `PaperWise-${Date.now()}.pdf`;
      const filePath = path.join(outputDir, filename);

      // ---------- page metrics ----------
      const PAGE_WIDTH = 595.28;
      const PAGE_HEIGHT = 841.89;

      const LEFT = 46;
      const RIGHT = 46;
      const CONTENT_WIDTH = PAGE_WIDTH - LEFT - RIGHT;

      const CONTENT_TOP = 56;
      const BOTTOM_MARGIN = 70;
      const CONTENT_BOTTOM = PAGE_HEIGHT - BOTTOM_MARGIN;
      const CONTENT_HEIGHT = CONTENT_BOTTOM - CONTENT_TOP;
      const FOOTER_Y = PAGE_HEIGHT - 48;

      const C = {
        purple: '#635BDB',
        purpleDark: '#29245F',
        purpleLight: '#F0EEFF',
        blue: '#3985E8',
        blueLight: '#EAF3FF',
        green: '#168B61',
        greenLight: '#E5F7EF',
        orange: '#AD741B',
        orangeLight: '#FFF3DD',
        dark: '#25243A',
        gray: '#707184',
        border: '#E7E8F0',
        background: '#F7F8FC',
        white: '#FFFFFF',
      };

      const doc = new PDFDocument({
        size: 'A4',
        margins: {
          top: CONTENT_TOP,
          bottom: BOTTOM_MARGIN,
          left: LEFT,
          right: RIGHT,
        },
        bufferPages: true,
        autoFirstPage: true,
        info: {
          Title: 'PaperWise AI Study Guide',
          Author: 'PaperWise AI',
        },
      });

      const stream = fs.createWriteStream(filePath);
      doc.pipe(stream);

      // ---------- fonts ----------
      const fontInfo = resolveFonts();
      const F = { regular: 'Helvetica', bold: 'Helvetica-Bold', mono: 'Courier' };

      if (fontInfo.unicode) {
        doc.registerFont('Body', fontInfo.files.regular);
        doc.registerFont('BodyBold', fontInfo.files.bold);
        F.regular = 'Body';
        F.bold = 'BodyBold';
        if (fontInfo.files.mono) {
          doc.registerFont('BodyMono', fontInfo.files.mono);
          F.mono = 'BodyMono';
        } else {
          F.mono = 'Body';
        }
      }

      // ==================================================================
      // TEXT HELPERS
      // ==================================================================

      const safeText = value => {
        if (value === null || value === undefined) return '';
        if (typeof value === 'string') return value;
        if (typeof value === 'number' || typeof value === 'boolean') return String(value);
        if (Array.isArray(value)) return value.map(safeText).join('\n');
        return JSON.stringify(value);
      };

      // Last step: make sure every character can be drawn by the active font.
      const sanitizeChars = text => {
        let out = text.replace(/[\u200B-\u200D\uFEFF]/g, '');

        if (fontInfo.unicode) return out;

        out = [...out]
          .map(ch => {
            if (ASCII_MAP[ch]) return ASCII_MAP[ch];
            const code = ch.codePointAt(0);
            if (code <= 0xff || '•–—‘’“”…€™'.includes(ch)) return ch;
            return '';
          })
          .join('');

        return out;
      };

      // Prepares raw (AI generated) text: normalises newlines, converts
      // LaTeX math to readable text and removes unsupported characters.
      const prepare = value => {
        let text = safeText(value).replace(/\r\n?/g, '\n');

        text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => latexToText(m));
        text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => latexToText(m));
        text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => latexToText(m));
        text = text.replace(/\$([^$\n]+?)\$/g, (_, m) => latexToText(m));

        // stray commands outside math, e.g. "\rightarrow"
        text = text.replace(/\\([a-zA-Z]+)/g, (full, name) => {
          if (GREEK[name]) return GREEK[name];
          if (Object.prototype.hasOwnProperty.call(SYMBOLS, name)) return SYMBOLS[name];
          return full;
        });

        // *italic* -> plain (keeps "E * E" and "(a|b)*" untouched)
        text = text.replace(
          /(^|[\s(])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?=[\s).,;:!?]|$)/g,
          '$1$2',
        );

        return sanitizeChars(text).trim();
      };

      // Inline markdown: **bold**, __bold__ and `code`.
      const parseInline = str => {
        const segs = [];
        const re = /(\*\*|__)(.+?)\1|`([^`\n]+)`/g;
        let last = 0;
        let m;

        while ((m = re.exec(str))) {
          if (m.index > last) segs.push({ t: str.slice(last, m.index) });
          if (m[3] !== undefined) segs.push({ t: m[3], code: true });
          else segs.push({ t: m[2], bold: true });
          last = re.lastIndex;
        }

        if (last < str.length) segs.push({ t: str.slice(last) });
        return segs.length ? segs : [{ t: str }];
      };

      const stripInline = str =>
        parseInline(str).map(s => s.t).join('').replace(/`/g, '');

      // One-line plain text (titles, metadata, ...)
      const plain = value => stripInline(prepare(value)).replace(/\s+/g, ' ').trim();

      const meaningful = value => {
        const t = plain(value);
        return t && !/^(not available|n\/a|none|unknown|-)$/i.test(t) ? t : '';
      };

      const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

      // ==================================================================
      // PAGE FLOW
      // ==================================================================

      const ensureSpace = height => {
        if (
          height <= CONTENT_HEIGHT &&
          doc.y + height > CONTENT_BOTTOM &&
          doc.y > CONTENT_TOP + 1
        ) {
          doc.addPage();
        }
      };

      const measure = (text, { font = F.regular, size = 10, width, lineGap = 3 }) => {
        doc.font(font).fontSize(size);
        return doc.heightOfString(text || ' ', { width, lineGap });
      };

      // Draws a line / paragraph that may contain **bold** and `code`.
      const writeRich = (
        text,
        x,
        y,
        { width, size = 10, color = C.dark, lineGap = 3, base = F.regular, align = 'left' },
      ) => {
        const segs = parseInline(text);

        segs.forEach((seg, i) => {
          let font = base;
          let segColor = color;
          let segSize = size;

          if (seg.code) {
            font = F.mono;
            segColor = C.purple;
            segSize = size - 0.5;
          } else if (seg.bold) {
            font = F.bold;
          }

          doc.font(font).fontSize(segSize).fillColor(segColor);

          const opts = { width, lineGap, align, continued: i < segs.length - 1 };
          if (i === 0) doc.text(seg.t, x, y, opts);
          else doc.text(seg.t, opts);
        });
      };

      // ==================================================================
      // BASIC BLOCKS
      // ==================================================================

      const addParagraph = (
        text,
        { indent = 0, size = 10, color = C.dark, gap = 6, lineGap = 3.5, base = F.regular } = {},
      ) => {
        if (!text) return;

        const width = CONTENT_WIDTH - indent;
        const h = measure(stripInline(text), { font: base, size, width, lineGap });

        ensureSpace(Math.min(h, size * 3 + lineGap * 2));
        writeRich(text, LEFT + indent, doc.y, { width, size, color, lineGap, base });
        doc.y += gap;
      };

      const addBullet = (
        text,
        { indent = 0, marker = '•', markerWidth = 12, size = 10, color = C.dark, gap = 4, lineGap = 3.5 } = {},
      ) => {
        const x = LEFT + indent;
        const width = CONTENT_WIDTH - indent - markerWidth;
        const h = measure(stripInline(text), { size, width, lineGap });

        ensureSpace(Math.min(h, size * 3 + lineGap * 2));

        const y = doc.y;
        doc.font(F.bold).fontSize(size).fillColor(C.purple)
          .text(marker, x, y, { lineBreak: false });

        writeRich(text, x + markerWidth, y, { width, size, color, lineGap });
        doc.y += gap;
      };

      const addRichHeading = text => {
        ensureSpace(52);
        doc.y += 5;

        const y = doc.y;

        doc.roundedRect(LEFT, y + 1, 3, 12, 1.5).fill(C.purple);

        doc.font(F.bold).fontSize(11).fillColor(C.purple)
          .text(stripInline(text), LEFT + 11, y, { width: CONTENT_WIDTH - 11, lineGap: 2 });

        doc.y += 6;
      };

      const addMonoBox = (lines, { tint = C.purpleLight, accent = C.purple, color = C.purpleDark } = {}) => {
        const CHUNK = 28;

        for (let i = 0; i < lines.length; i += CHUNK) {
          const text = lines.slice(i, i + CHUNK).join('\n');
          const width = CONTENT_WIDTH - 40;
          const h = measure(text, { font: F.mono, size: 9.5, width, lineGap: 4 }) + 20;

          ensureSpace(h + 6);

          const y = doc.y + 2;

          doc.roundedRect(LEFT + 8, y, CONTENT_WIDTH - 8, h, 6).fill(tint);
          doc.roundedRect(LEFT + 8, y, 3.5, h, 1.5).fill(accent);

          doc.font(F.mono).fontSize(9.5).fillColor(color)
            .text(text, LEFT + 24, y + 10, { width, lineGap: 4 });

          doc.y = y + h + 8;
        }
      };

      const addTable = rows => {
        if (!rows.length) return;

        const cols = Math.max(...rows.map(r => r.length));
        const pad = 6;

        const weights = Array.from({ length: cols }, (_, c) =>
          Math.min(
            34,
            Math.max(8, ...rows.map(r => stripInline(r[c] || '').length)),
          ),
        );

        const total = weights.reduce((a, b) => a + b, 0);
        const widths = weights.map(w => (w / total) * CONTENT_WIDTH);

        doc.lineWidth(0.5);

        rows.forEach((row, ri) => {
          const isHead = ri === 0;
          const font = isHead ? F.bold : F.regular;

          const heights = widths.map((w, c) =>
            measure(stripInline(row[c] || ''), { font, size: 9, width: w - pad * 2, lineGap: 2 }),
          );

          const rh = Math.max(...heights) + pad * 2;
          ensureSpace(rh + 2);

          const y = doc.y;
          let x = LEFT;

          widths.forEach((w, c) => {
            const fill = isHead ? C.purpleLight : ri % 2 ? C.white : C.background;

            doc.rect(x, y, w, rh).fillAndStroke(fill, C.border);

            doc.font(font).fontSize(9)
              .fillColor(isHead ? C.purple : C.dark)
              .text(stripInline(row[c] || ''), x + pad, y + pad, {
                width: w - pad * 2,
                lineGap: 2,
              });

            x += w;
          });

          doc.y = y + rh;
        });

        doc.y += 10;
      };

      // ==================================================================
      // RICH TEXT (markdown-like answers coming from the AI)
      // ==================================================================

      const parseBlocks = raw => {
        const lines = raw.split('\n');
        const blocks = [];
        let i = 0;

        const isTableLine = l => /^\s*\|.*\|\s*$/.test(l);
        const isListLine = l => /^\s*([-*+•]|\d+[.)])\s+/.test(l);
        const isFormula = l =>
          /[→⇒↔]|->|=>/.test(l) &&
          l.trim().length <= 110 &&
          !isListLine(l) &&
          !/^\s*#/.test(l) &&
          !/[a-z]{4,}\s+[a-z]{4,}\s+[a-z]{4,}\s+[a-z]{4,}/i.test(l);

        while (i < lines.length) {
          const line = lines[i];

          if (!line.trim()) { i++; continue; }

          // fenced code
          if (/^\s*```/.test(line)) {
            const code = [];
            i++;
            while (i < lines.length && !/^\s*```/.test(lines[i])) {
              code.push(lines[i]);
              i++;
            }
            i++;
            blocks.push({ type: 'code', lines: code });
            continue;
          }

          // headings
          const h = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
          if (h) {
            blocks.push({ type: 'heading', text: h[2] });
            i++;
            continue;
          }

          // horizontal rule
          if (/^\s*([-*_])\1{2,}\s*$/.test(line)) { i++; continue; }

          // table
          if (isTableLine(line)) {
            const rows = [];
            while (i < lines.length && isTableLine(lines[i])) {
              const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
              if (!cells.every(c => /^:?-{2,}:?$/.test(c) || c === '')) rows.push(cells);
              i++;
            }
            blocks.push({ type: 'table', rows });
            continue;
          }

          // bullets
          const b = line.match(/^(\s*)[-*+•]\s+(.*)$/);
          if (b) {
            blocks.push({ type: 'bullet', level: Math.min(2, Math.floor(b[1].length / 2)), text: b[2] });
            i++;
            continue;
          }

          // numbered list
          const n = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/);
          if (n) {
            blocks.push({ type: 'number', level: Math.min(2, Math.floor(n[1].length / 2)), n: n[2], text: n[3] });
            i++;
            continue;
          }

          // grammar / formula lines grouped in one box
          if (isFormula(line)) {
            const group = [];
            while (i < lines.length && lines[i].trim() && isFormula(lines[i])) {
              group.push(lines[i].trim());
              i++;
            }
            blocks.push({ type: 'formula', lines: group });
            continue;
          }

          // paragraph / quote
          blocks.push({ type: 'para', text: line.replace(/^\s*>\s?/, '').trim() });
          i++;
        }

        return blocks;
      };

      const addRichText = (value, { size = 10, color = C.dark } = {}) => {
        const text = prepare(value);
        if (!text) return;

        parseBlocks(text).forEach(block => {
          switch (block.type) {
            case 'heading':
              addRichHeading(block.text);
              break;

            case 'bullet':
              addBullet(block.text, {
                indent: 6 + block.level * 16,
                marker: block.level ? '–' : '•',
                size,
                color,
              });
              break;

            case 'number':
              addBullet(block.text, {
                indent: 6 + block.level * 16,
                marker: `${block.n}.`,
                markerWidth: 18,
                size,
                color,
              });
              break;

            case 'formula':
              addMonoBox(block.lines.map(stripInline));
              break;

            case 'code':
              addMonoBox(block.lines, { tint: C.background, accent: C.blue, color: C.dark });
              break;

            case 'table':
              addTable(block.rows);
              break;

            default:
              addParagraph(block.text, { size, color, gap: 6 });
          }
        });
      };

      // ==================================================================
      // DESIGN ELEMENTS
      // ==================================================================

      const importanceStyle = importance => {
        const level = plain(importance || 'Medium').toLowerCase();

        if (level.includes('very high')) {
          return { label: 'VERY HIGH', bg: C.greenLight, fg: C.green };
        }

        if (level.includes('high')) {
          return { label: 'HIGH', bg: C.greenLight, fg: C.green };
        }

        if (level.includes('low')) {
          return { label: 'LOW', bg: C.blueLight, fg: C.blue };
        }

        return { label: 'MEDIUM', bg: C.orangeLight, fg: C.orange };
      };

      const badgeWidthFor = style => (style.label === 'VERY HIGH' ? 74 : 62);

      const drawBadge = (x, y, style) => {
        const w = badgeWidthFor(style);

        doc.roundedRect(x, y, w, 16, 6).fill(style.bg);

        doc.font(F.bold).fontSize(7.2).fillColor(style.fg)
          .text(style.label, x, y + 4.7, { width: w, align: 'center', lineBreak: false });
      };

      const addSection = (title, color = C.purple, outline = true) => {
        ensureSpace(36 + 14 + 70);

        const y = doc.y;
        const label = plain(title).toUpperCase();

        doc.roundedRect(LEFT, y, CONTENT_WIDTH, 36, 9).fill(color);
        doc.roundedRect(LEFT, y, 6, 36, 3).fill(C.blue);

        doc.font(F.bold).fontSize(12).fillColor(C.white)
          .text(label, LEFT + 18, y + 12, {
            width: CONTENT_WIDTH - 32,
            height: 16,
            ellipsis: true,
          });

        if (outline && doc.outline) doc.outline.addItem(label);

        doc.y = y + 36 + 14;
      };

      const addSubheading = (title, color = C.purple) => {
        ensureSpace(60);

        const y = doc.y;
        const label = plain(title).toUpperCase();

        doc.font(F.bold).fontSize(9).fillColor(color)
          .text(label, LEFT, y, { characterSpacing: 1, lineBreak: false });

        doc.moveTo(LEFT, y + 15).lineTo(LEFT + CONTENT_WIDTH, y + 15)
          .lineWidth(0.8).strokeColor(C.border).stroke();

        doc.y = y + 24;
      };

      // Generic card: label row (+ importance badge), title, optional body and meta line.
      const addCard = ({
        label,
        title,
        importance,
        body,
        meta = [],
        titleSize = 11,
        keepWith = 0,
        tint = C.purpleLight,
        accent = C.blue,
      }) => {
        const padX = 16;
        const innerW = CONTENT_WIDTH - padX * 2 - 4;

        const titleText = plain(title);
        const bodyText = body ? stripInline(prepare(body)) : '';
        const metaText = meta.filter(Boolean).join('    •    ');

        const hTitle = measure(titleText, { font: F.bold, size: titleSize, width: innerW, lineGap: 3 });
        const hBody = bodyText ? measure(bodyText, { size: 9, width: innerW, lineGap: 3 }) : 0;
        const hMeta = metaText ? measure(metaText, { size: 8.5, width: innerW, lineGap: 2 }) : 0;

        const h =
          14 + 12 + 8 + hTitle +
          (hBody ? 6 + hBody : 0) +
          (hMeta ? 8 + hMeta : 0) +
          14;

        ensureSpace(Math.min(h + keepWith, CONTENT_HEIGHT));

        const y = doc.y;

        doc.roundedRect(LEFT, y, CONTENT_WIDTH, h, 10).fill(tint);
        doc.roundedRect(LEFT, y, 5, h, 2.5).fill(accent);

        doc.font(F.bold).fontSize(8.5).fillColor(C.purple)
          .text(label, LEFT + padX, y + 14, { lineBreak: false, characterSpacing: 0.5 });

        if (importance) {
          const badgeStyle = importanceStyle(importance);
          drawBadge(
            LEFT + CONTENT_WIDTH - padX - badgeWidthFor(badgeStyle) + 4,
            y + 11,
            badgeStyle,
          );
        }

        let ty = y + 14 + 12 + 8;

        doc.font(F.bold).fontSize(titleSize).fillColor(C.dark)
          .text(titleText, LEFT + padX, ty, { width: innerW, lineGap: 3 });
        ty += hTitle;

        if (bodyText) {
          ty += 6;
          doc.font(F.regular).fontSize(9).fillColor(C.gray)
            .text(bodyText, LEFT + padX, ty, { width: innerW, lineGap: 3 });
          ty += hBody;
        }

        if (metaText) {
          ty += 8;
          doc.font(F.regular).fontSize(8.5).fillColor(C.gray)
            .text(metaText, LEFT + padX, ty, { width: innerW, lineGap: 2 });
        }

        doc.y = y + h + 14;
      };

      const addFinalAnswer = value => {
        const answer = prepare(value);
        if (!answer) return;

        const text = stripInline(answer);
        const innerW = CONTENT_WIDTH - 36;
        const h = measure(text, { size: 10, width: innerW, lineGap: 4 });
        const boxH = h + 40;

        // very long answers flow like normal text
        if (boxH > 260) {
          addSubheading('Final Answer', C.blue);
          addRichText(answer);
          return;
        }

        ensureSpace(boxH + 6);

        const y = doc.y;

        doc.roundedRect(LEFT, y, CONTENT_WIDTH, boxH, 9).fill(C.blueLight);
        doc.roundedRect(LEFT, y, 5, boxH, 2.5).fill(C.blue);

        doc.font(F.bold).fontSize(8.5).fillColor(C.blue)
          .text('FINAL ANSWER', LEFT + 18, y + 12, { characterSpacing: 0.8, lineBreak: false });

        writeRich(answer, LEFT + 18, y + 28, {
          width: innerW,
          size: 10,
          color: C.dark,
          lineGap: 4,
        });

        doc.y = y + boxH + 12;
      };

      const addDivider = () => {
        ensureSpace(24);
        doc.moveTo(LEFT, doc.y).lineTo(LEFT + CONTENT_WIDTH, doc.y)
          .lineWidth(0.8).strokeColor(C.border).stroke();
        doc.y += 18;
      };

      // ==================================================================
      // QUESTIONS GROUPED BY UNIT (CHAPTER)
      // ==================================================================

      const unitKey = value =>
        plain(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

      const getUnitGroups = () => {
        const questions = Array.isArray(data.generatedQuestions)
          ? data.generatedQuestions
          : [];

        const unitAnalysis = Array.isArray(data.unitAnalysis)
          ? data.unitAnalysis
          : [];

        const groups = [];

        const createGroup = (name, topics, order) => {
          const group = {
            name,
            key: unitKey(name),
            topics: topics || [],
            questions: [],
            order,
          };

          groups.push(group);
          return group;
        };

        // Groups follow the syllabus order.
        unitAnalysis.forEach((unit, index) => {
          const name = meaningful(unit.unit) || `Unit ${index + 1}`;

          if (!groups.some(g => g.key === unitKey(name))) {
            createGroup(name, Array.isArray(unit.topics) ? unit.topics : [], index);
          }
        });

        const findGroup = name => {
          const key = unitKey(name);
          if (!key) return null;

          return (
            groups.find(g => g.key === key) ||
            groups.find(g => g.key && (g.key.includes(key) || key.includes(g.key))) ||
            null
          );
        };

        let extraOrder = 1000;

        questions.forEach((question, index) => {
          const unitName = meaningful(question.unit);

          let group = unitName ? findGroup(unitName) : null;

          if (!group) {
            const fallbackName = unitName || 'Other Questions';
            group =
              groups.find(g => g.key === unitKey(fallbackName)) ||
              createGroup(fallbackName, [], extraOrder++);
          }

          group.questions.push({ ...question, _index: index });
        });

        const importanceRank = { 'very high': 0, high: 1, medium: 2, low: 3 };

        const marksOf = q =>
          typeof q.marks === 'number' && Number.isFinite(q.marks)
            ? q.marks
            : Number.MAX_SAFE_INTEGER;

        return groups
          .filter(g => g.questions.length > 0)
          .sort((a, b) => a.order - b.order)
          .map(g => {
            g.questions.sort((a, b) => {
              if (marksOf(a) !== marksOf(b)) return marksOf(a) - marksOf(b);

              const ia = importanceRank[plain(a.importance).toLowerCase()] ?? 4;
              const ib = importanceRank[plain(b.importance).toLowerCase()] ?? 4;
              if (ia !== ib) return ia - ib;

              const fa = Number(a.frequency) || 0;
              const fb = Number(b.frequency) || 0;
              if (fa !== fb) return fb - fa;

              return a._index - b._index;
            });

            return g;
          });
      };

      // ==================================================================
      // CHAPTER DIVIDER PAGE
      // Creates exactly one full-page divider and then ONE fresh content
      // page. Nothing here may trigger an automatic extra page, so the
      // bottom margin of the divider page is lifted before drawing.
      // ==================================================================

      const addChapterDivider = (unit, index, totalUnits) => {
        doc.addPage();
        doc.page.margins = { ...doc.page.margins, bottom: 0 };

        // background
        doc.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT).fill(C.background);
        doc.rect(0, 0, PAGE_WIDTH, 14).fill(C.purple);
        doc.rect(0, 14, PAGE_WIDTH, 5).fill(C.blue);

        doc.circle(505, 190, 145).fill('#EEECFF');
        doc.circle(505, 190, 105).fill('#E2E8FF');
        doc.circle(505, 190, 65).fill('#D7DEFF');
        doc.circle(70, 735, 95).fill('#EAF3FF');

        // chapter label
        doc.roundedRect(LEFT, 150, 150, 32, 10).fill(C.purpleLight);

        doc.font(F.bold).fontSize(10).fillColor(C.purple)
          .text(`CHAPTER ${String(index + 1).padStart(2, '0')}`, LEFT + 14, 161, {
            lineBreak: false,
          });

        doc.font(F.regular).fontSize(9).fillColor(C.gray)
          .text(`${index + 1} OF ${totalUnits}`, LEFT + 160, 162, { lineBreak: false });

        // unit title
        const titleWidth = CONTENT_WIDTH - 25;
        const titleTop = 215;

        const titleHeight = Math.min(
          150,
          measure(unit.name, { font: F.bold, size: 30, width: titleWidth, lineGap: 5 }),
        );

        doc.font(F.bold).fontSize(30).fillColor(C.purpleDark)
          .text(unit.name, LEFT, titleTop, {
            width: titleWidth,
            height: 150,
            ellipsis: true,
            lineGap: 5,
          });

        const lineY = titleTop + titleHeight + 20;

        doc.roundedRect(LEFT, lineY, 75, 6, 3).fill(C.blue);

        doc.font(F.regular).fontSize(11).fillColor(C.gray)
          .text('UNIT-WISE EXAM PREPARATION', LEFT, lineY + 24, {
            characterSpacing: 1.2,
            lineBreak: false,
          });

        // topics (stop before the summary card)
        const topics = (unit.topics || []).map(plain).filter(Boolean);
        const TOPICS_LIMIT_Y = 650;

        if (topics.length) {
          const headY = lineY + 80;

          doc.font(F.bold).fontSize(11).fillColor(C.purpleDark)
            .text('TOPICS COVERED', LEFT, headY, {
              characterSpacing: 0.8,
              lineBreak: false,
            });

          let topicY = headY + 28;
          let shown = 0;

          for (const topic of topics) {
            const h = measure(topic, { size: 10, width: CONTENT_WIDTH - 30, lineGap: 3 });

            if (topicY + h > TOPICS_LIMIT_Y - 18) break;

            doc.circle(LEFT + 5, topicY + 6, 3).fill(C.blue);

            doc.font(F.regular).fontSize(10).fillColor(C.dark)
              .text(topic, LEFT + 18, topicY, { width: CONTENT_WIDTH - 30, lineGap: 3 });

            topicY += h + 10;
            shown++;
          }

          if (shown < topics.length) {
            doc.font(F.regular).fontSize(9).fillColor(C.gray)
              .text(`+ ${topics.length - shown} more topics in this unit`, LEFT + 18, topicY, {
                lineBreak: false,
              });
          }
        }

        // summary card
        const questionCount = unit.questions.length;

        const withMarks = unit.questions.filter(
          q => typeof q.marks === 'number' && Number.isFinite(q.marks),
        ).length;

        const cardY = 675;

        doc.roundedRect(LEFT, cardY, CONTENT_WIDTH, 76, 12).fill(C.white);
        doc.roundedRect(LEFT, cardY, 5, 76, 2.5).fill(C.blue);

        doc.font(F.bold).fontSize(22).fillColor(C.purple)
          .text(String(questionCount), LEFT + 22, cardY + 14, { lineBreak: false });

        doc.font(F.regular).fontSize(8.5).fillColor(C.gray)
          .text('QUESTIONS IN THIS UNIT', LEFT + 22, cardY + 46, { lineBreak: false });

        doc.font(F.bold).fontSize(22).fillColor(C.blue)
          .text(String(withMarks), LEFT + 260, cardY + 14, { lineBreak: false });

        doc.font(F.regular).fontSize(8.5).fillColor(C.gray)
          .text('QUESTIONS WITH MARKS', LEFT + 260, cardY + 46, { lineBreak: false });

        // The common footer (page number) is added to every page at the end.

        // fresh page for the chapter content
        doc.addPage();
      };

      // ==================================================================
      // COVER PAGE
      // ==================================================================

      // Cover text sits inside the bottom margin, so lift the margin for this
      // page only (otherwise PDFKit adds a blank page).
      doc.page.margins = { ...doc.page.margins, bottom: 0 };

      doc.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT).fill(C.purpleDark);
      doc.rect(0, 0, PAGE_WIDTH, 13).fill(C.blue);

      doc.circle(505, 165, 125).fill('#38327F');
      doc.circle(505, 165, 88).fill('#49429A');
      doc.circle(505, 165, 48).fill('#6158B5');

      doc.roundedRect(55, 75, 165, 34, 10).fill('#49429A');
      doc.font(F.bold).fontSize(12).fillColor(C.white)
        .text('PAPERWISE AI', 70, 87, { lineBreak: false });

      doc.font(F.bold).fontSize(10).fillColor('#CFCBFF')
        .text('SMART EXAM PREPARATION', 55, 270, { lineBreak: false });

      doc.font(F.bold).fontSize(38).fillColor(C.white)
        .text('STUDY GUIDE', 55, 305, { lineBreak: false });

      doc.font(F.regular).fontSize(17).fillColor('#DAD7FF')
        .text('Important Questions & Solutions', 55, 365, { width: 440, lineBreak: false });

      doc.roundedRect(55, 465, 485, 160, 16).fill('#403982');
      doc.roundedRect(55, 465, 7, 160, 3).fill(C.blue);

      doc.font(F.bold).fontSize(10).fillColor('#CFCBFF')
        .text('AI GENERATED STUDY MATERIAL', 80, 490, { lineBreak: false });

      const coverTitle = meaningful(data.subject || data.title) || 'Your Exam Preparation Guide';

      doc.font(F.bold).fontSize(18).fillColor(C.white)
        .text(coverTitle, 80, 520, { width: 440, height: 55, ellipsis: true });

      // University name appears only when it exists in the analysis data.
      const universityName = getUniversityName(data);

      if (universityName) {
        doc.font(F.bold).fontSize(9).fillColor('#CFCBFF')
          .text('UNIVERSITY', 80, 582, { lineBreak: false });

        doc.font(F.regular).fontSize(11).fillColor(C.white)
          .text(universityName, 80, 598, { width: 425, height: 24, ellipsis: true });
      }

      doc.font(F.regular).fontSize(10).fillColor('#DAD7FF')
        .text('Prepared with PaperWise AI', 55, 755, { lineBreak: false });

      // ==================================================================
      // CONTENT
      // ==================================================================

      doc.addPage();

      // ---------- EXAM OVERVIEW ----------
      addSection('Exam Overview');

      addSubheading('Analysis Summary');
      addRichText(data.summary || 'No summary available.', { size: 10, color: C.gray });
      doc.y += 6;

      const stats = [
        { label: 'PAPERS ANALYZED', value: String(data.totalPapers ?? 0), bg: C.purpleLight, fg: C.purple },
        { label: 'SYLLABUS AVAILABLE', value: data.syllabusAvailable ? 'YES' : 'NO', bg: C.blueLight, fg: C.blue },
        { label: 'QUESTIONS SOLVED', value: String(data.generatedQuestions?.length || 0), bg: C.greenLight, fg: C.green },
        { label: 'REPEATED QUESTIONS', value: String(data.repeatedQuestions?.length || 0), bg: C.orangeLight, fg: C.orange },
      ];

      ensureSpace(80);

      const statGap = 10;
      const statW = (CONTENT_WIDTH - statGap * (stats.length - 1)) / stats.length;
      const statY = doc.y;

      stats.forEach((s, i) => {
        const x = LEFT + i * (statW + statGap);

        doc.roundedRect(x, statY, statW, 62, 9).fill(s.bg);

        doc.font(F.bold).fontSize(7.5).fillColor(s.fg)
          .text(s.label, x + 12, statY + 12, { width: statW - 20, lineBreak: false });

        doc.font(F.bold).fontSize(20).fillColor(C.dark)
          .text(s.value, x + 12, statY + 30, { width: statW - 20, lineBreak: false });
      });

      doc.y = statY + 62 + 22;

      // ---------- UNIT-WISE ANALYSIS ----------
      if (data.unitAnalysis?.length) {
        addSection('Unit-wise Analysis', C.blue);

        data.unitAnalysis.forEach((unit, index) => {
          const title = plain(unit.unit || `Unit ${index + 1}`);
          const topics = (unit.topics || []).map(plain).filter(Boolean);

          const bandH = Math.max(
            28,
            measure(title, { font: F.bold, size: 10.5, width: CONTENT_WIDTH - 28 }) + 16,
          );

          ensureSpace(bandH + 50);

          const y = doc.y;

          doc.roundedRect(LEFT, y, CONTENT_WIDTH, bandH, 8).fill(C.purpleLight);
          doc.roundedRect(LEFT, y, 4, bandH, 2).fill(C.purple);

          doc.font(F.bold).fontSize(10.5).fillColor(C.purple)
            .text(title, LEFT + 16, y + 8, { width: CONTENT_WIDTH - 28 });

          doc.y = y + bandH + 10;

          // topics in two columns
          const colGap = 18;
          const colW = (CONTENT_WIDTH - colGap - 12) / 2;
          const half = Math.ceil(topics.length / 2);
          const left = topics.slice(0, half);
          const right = topics.slice(half);

          left.forEach((topic, r) => {
            const hL = measure(topic, { size: 9, width: colW - 10, lineGap: 2 });
            const hR = right[r] ? measure(right[r], { size: 9, width: colW - 10, lineGap: 2 }) : 0;
            const rowH = Math.max(hL, hR);

            ensureSpace(rowH + 4);

            const ry = doc.y;
            const drawItem = (t, x) => {
              doc.font(F.bold).fontSize(9).fillColor(C.purple)
                .text('•', x, ry, { lineBreak: false });
              doc.font(F.regular).fontSize(9).fillColor(C.gray)
                .text(t, x + 10, ry, { width: colW - 10, lineGap: 2 });
            };

            drawItem(topic, LEFT + 12);
            if (right[r]) drawItem(right[r], LEFT + 12 + colW + colGap);

            doc.y = ry + rowH + 5;
          });

          doc.y += 10;
        });
      }

      // ---------- IMPORTANT TOPICS ----------
      if (data.importantTopics?.length) {
        addSection('Important Topics');

        data.importantTopics.forEach((topic, index) => {
          const unit = meaningful(topic.unit);

          addCard({
            label: `TOPIC ${index + 1}`,
            title: topic.topic || 'Important Topic',
            importance: topic.importance,
            body: topic.reason || '',
            meta: [unit && `Unit: ${unit}`],
            tint: C.background,
            accent: C.purple,
          });
        });
      }

      // ---------- REPEATED QUESTIONS ----------
      if (data.repeatedQuestions?.length) {
        addSection('Repeated Questions', C.blue);

        data.repeatedQuestions.forEach((item, index) => {
          const freq = Number(item.frequency) || 0;
          const topic = meaningful(item.topic);
          const unit = meaningful(item.unit);

          addCard({
            label: `Q${index + 1}`,
            title: item.question || 'Question not available',
            importance: item.importance,
            meta: [
              freq > 0 && `Asked ${plural(freq, 'time')}`,
              topic && `Topic: ${topic}`,
              unit && `Unit: ${unit}`,
            ],
            titleSize: 10.5,
            tint: C.background,
            accent: C.blue,
          });
        });
      }

      // ---------- IMPORTANT QUESTIONS & SOLUTIONS (one chapter per unit) ----------
      const unitGroups = getUnitGroups();

      if (unitGroups.length) {
        addSection('Important Questions & Solutions');

        unitGroups.forEach((unit, index) => {
          addBullet(
            `Chapter ${index + 1}: ${unit.name} (${plural(unit.questions.length, 'question')})`,
            { size: 9.5, color: C.gray, gap: 5 },
          );
        });

        let questionNumber = 0;

        unitGroups.forEach((unit, unitIndex) => {
          // divider page + one fresh page (no blank pages before or after)
          addChapterDivider(unit, unitIndex, unitGroups.length);

          if (doc.outline) {
            doc.outline.addItem(`Chapter ${unitIndex + 1}: ${unit.name}`.slice(0, 80));
          }

          addSection(unit.name, C.blue, false);

          let currentMarksGroup = null;

          unit.questions.forEach((item, index) => {
            questionNumber++;

            const freq = Number(item.frequency) || 0;
            const topic = meaningful(item.topic);
            const type = meaningful(item.type);

            const marks =
              typeof item.marks === 'number' && Number.isFinite(item.marks)
                ? item.marks
                : null;

            const marksGroup = marks === null ? 'Marks Not Available' : `${marks} Marks Questions`;

            if (marksGroup !== currentMarksGroup) {
              currentMarksGroup = marksGroup;

              // keep the marks heading together with the first question card
              ensureSpace(24 + 190);
              addSubheading(marksGroup, C.purple);
            }

            addCard({
              label: `QUESTION ${questionNumber}`,
              title: item.question || 'Question not available.',
              importance: item.importance,
              meta: [
                marks !== null && `${marks} Marks`,
                type && `Type: ${type}`,
                topic && `Topic: ${topic}`,
                freq > 0 && `Asked ${plural(freq, 'time')}`,
              ],
              titleSize: 12,
              keepWith: 110,
              tint: C.purpleLight,
              accent: C.blue,
            });

            addSubheading('Solution', C.purple);
            addRichText(item.solution || 'Solution not available.');

            doc.y += 4;
            addFinalAnswer(item.finalAnswer);

            doc.y += 4;
            if (index < unit.questions.length - 1) addDivider();
          });
        });
      }

      // ---------- STUDY SUGGESTIONS ----------
      if (data.studySuggestions?.length) {
        addSection('Study Suggestions', C.blue);

        data.studySuggestions.forEach((suggestion, index) => {
          const text = prepare(suggestion);
          const width = CONTENT_WIDTH - 30;
          const h = measure(stripInline(text), { size: 10, width, lineGap: 4 });

          ensureSpace(Math.max(h, 18) + 10);

          const y = doc.y;

          doc.circle(LEFT + 9, y + 8, 9).fill(C.purple);
          doc.font(F.bold).fontSize(8).fillColor(C.white)
            .text(String(index + 1), LEFT, y + 5, { width: 18, align: 'center', lineBreak: false });

          writeRich(text, LEFT + 28, y, { width, size: 10, lineGap: 4 });

          doc.y = Math.max(doc.y, y + 18) + 8;
        });
      }

      // ==================================================================
      // FOOTER + PAGE NUMBERS (cover excluded)
      // The footer lives inside the bottom margin. Writing there with a
      // normal margin makes PDFKit append a new page for every footer
      // line, which doubled the page count. Margin is lifted per page.
      // ==================================================================

      const range = doc.bufferedPageRange();
      const totalContentPages = range.count - 1;

      for (let i = range.start + 1; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        doc.page.margins = { ...doc.page.margins, bottom: 0 };

        doc.moveTo(LEFT, FOOTER_Y).lineTo(LEFT + CONTENT_WIDTH, FOOTER_Y)
          .lineWidth(0.8).strokeColor(C.border).stroke();

        doc.font(F.bold).fontSize(8).fillColor(C.purple)
          .text('PAPERWISE AI', LEFT, FOOTER_Y + 11, { lineBreak: false });

        doc.font(F.regular).fontSize(8).fillColor(C.gray)
          .text('SMARTER EXAM PREPARATION', LEFT + 85, FOOTER_Y + 11, { lineBreak: false });

        doc.font(F.bold).fontSize(8).fillColor(C.purple)
          .text(
            `PAGE ${i - range.start} OF ${totalContentPages}`,
            LEFT + CONTENT_WIDTH - 120,
            FOOTER_Y + 11,
            { width: 120, align: 'right', lineBreak: false },
          );
      }

      // ==================================================================
      // FINISH
      // ==================================================================

      stream.on('finish', () => {
        resolve({ filename, filePath, pages: range.count });
      });

      stream.on('error', reject);

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

module.exports = { generateStudyPDF };