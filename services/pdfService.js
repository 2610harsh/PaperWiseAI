const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

// ======================================================================
// FONTS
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
        files: {
          regular,
          bold,
          mono: findFile(family.mono),
        },
      };
    }
  }

  return { unicode: false, files: null };
};

// ======================================================================
// TEXT PREPARATION
// ======================================================================

const GREEK = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  lambda: 'λ',
  mu: 'μ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  phi: 'φ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Sigma: 'Σ',
  Pi: 'Π',
  Phi: 'Φ',
  Omega: 'Ω',
};

const SYMBOLS = {
  rightarrow: '→',
  to: '→',
  Rightarrow: '⇒',
  implies: '⇒',
  leftarrow: '←',
  Leftarrow: '⇐',
  leftrightarrow: '↔',
  mid: '|',
  vert: '|',
  cdot: '·',
  times: '×',
  div: '÷',
  pm: '±',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  neq: '≠',
  ne: '≠',
  approx: '≈',
  in: '∈',
  notin: '∉',
  cup: '∪',
  cap: '∩',
  subset: '⊂',
  subseteq: '⊆',
  emptyset: '∅',
  varnothing: '∅',
  infty: '∞',
  ldots: '…',
  dots: '…',
  cdots: '…',
  star: '*',
  ast: '*',
  forall: '∀',
  exists: '∃',
  land: '∧',
  lor: '∨',
  neg: '¬',
  langle: '⟨',
  rangle: '⟩',
  therefore: '∴',
  quad: ' ',
  qquad: ' ',
  left: '',
  right: '',
  big: '',
  Big: '',
};

const SUB = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  o: 'ₒ',
  x: 'ₓ',
  i: 'ᵢ',
  j: 'ⱼ',
  n: 'ₙ',
};

const SUP = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
};

const ASCII_MAP = {
  '→': '->',
  '⇒': '=>',
  '←': '<-',
  '⇐': '<=',
  '↔': '<->',
  '≤': '<=',
  '≥': '>=',
  '≠': '!=',
  '≈': '~',
  '∈': 'in',
  '∉': 'not in',
  '∪': 'U',
  '∩': '^',
  '∅': '{}',
  '∞': 'inf',
  '…': '...',
  '±': '+/-',
  '÷': '/',
  '⟨': '<',
  '⟩': '>',
  '⊂': 'subset',
  '⊆': 'subset',
  '∀': 'for all',
  '∃': 'exists',
  '∧': 'and',
  '∨': 'or',
  '¬': 'not',
  '∴': 'therefore',
  '√': 'sqrt',
};

Object.entries(GREEK).forEach(([name, ch]) => {
  if (!ASCII_MAP[ch]) ASCII_MAP[ch] = name;
});

Object.entries(SUB).forEach(([plain, ch]) => {
  ASCII_MAP[ch] = plain;
});

Object.entries(SUP).forEach(([plain, ch]) => {
  ASCII_MAP[ch] = plain;
});

const mapScript = (content, table, marker) => {
  const chars = [...content];

  if (chars.every(char => table[char])) {
    return chars.map(char => table[char]).join('');
  }

  return `${marker}${content}`;
};

const latexToText = input => {
  let s = input;

  s = s.replace(
    /\\([{}%$&#_])/g,
    (_, char) => `\u0001${char.charCodeAt(0)}\u0002`,
  );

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
    if (Object.prototype.hasOwnProperty.call(SYMBOLS, name)) {
      return SYMBOLS[name];
    }
    return '';
  });

  s = s.replace(/_\{([^{}]*)\}/g, (_, content) =>
    mapScript(content, SUB, '_'),
  );

  s = s.replace(/_([A-Za-z0-9])/g, (_, char) =>
    mapScript(char, SUB, '_'),
  );

  s = s.replace(/\^\{([^{}]*)\}/g, (_, content) =>
    content === '*' ? '*' : mapScript(content, SUP, '^'),
  );

  s = s.replace(/\^([A-Za-z0-9+\-*])/g, (_, char) =>
    char === '*' ? '*' : mapScript(char, SUP, '^'),
  );

  s = s.replace(/[{}]/g, '');

  s = s.replace(/\u0001(\d+)\u0002/g, (_, code) =>
    String.fromCharCode(Number(code)),
  );

  return s.replace(/[ \t]{2,}/g, ' ').trim();
};

// ======================================================================
// UNIVERSITY NAME DETECTION
// This only displays a name if it already exists in the analysis object.
// It does not guess or invent a university name.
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

      if (
        !/^(not available|n\/a|none|unknown|null|-)$/i.test(cleaned)
      ) {
        return cleaned;
      }
    }
  }

  return '';
};

// ======================================================================
// MAIN PDF GENERATOR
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

      // --------------------------------------------------
      // PAGE SETTINGS
      // --------------------------------------------------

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

      // --------------------------------------------------
      // COLORS
      // --------------------------------------------------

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

      // --------------------------------------------------
      // FONT REGISTRATION
      // --------------------------------------------------

      const fontInfo = resolveFonts();

      const F = {
        regular: 'Helvetica',
        bold: 'Helvetica-Bold',
        mono: 'Courier',
      };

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

      // --------------------------------------------------
      // TEXT HELPERS
      // --------------------------------------------------

      const safeText = value => {
        if (value === null || value === undefined) return '';

        if (
          typeof value === 'string' ||
          typeof value === 'number' ||
          typeof value === 'boolean'
        ) {
          return String(value);
        }

        if (Array.isArray(value)) {
          return value.map(safeText).join('\n');
        }

        return JSON.stringify(value);
      };

      const sanitizeChars = text => {
        let out = text.replace(/[\u200B-\u200D\uFEFF]/g, '');

        if (fontInfo.unicode) return out;

        out = [...out]
          .map(char => {
            if (ASCII_MAP[char]) return ASCII_MAP[char];

            const code = char.codePointAt(0);

            if (code <= 0xff || '•–—‘’“”…€™'.includes(char)) {
              return char;
            }

            return '';
          })
          .join('');

        return out;
      };

      const prepare = value => {
        let text = safeText(value).replace(/\r\n?/g, '\n');

        text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, match) =>
          latexToText(match),
        );

        text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, match) =>
          latexToText(match),
        );

        text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, match) =>
          latexToText(match),
        );

        text = text.replace(/\$([^$\n]+?)\$/g, (_, match) =>
          latexToText(match),
        );

        text = text.replace(/\\([a-zA-Z]+)/g, (full, name) => {
          if (GREEK[name]) return GREEK[name];

          if (Object.prototype.hasOwnProperty.call(SYMBOLS, name)) {
            return SYMBOLS[name];
          }

          return full;
        });

        text = text.replace(
          /(^|[\s(])\*([^\\s*](?:[^*\n]*?[^\\s*])?)\*(?=[\s).,;:!?]|$)/g,
          '$1$2',
        );

        return sanitizeChars(text).trim();
      };

      const parseInline = str => {
        const segments = [];
        const regex = /(\*\*|__)(.+?)\1|`([^`\n]+)`/g;

        let last = 0;
        let match;

        while ((match = regex.exec(str))) {
          if (match.index > last) {
            segments.push({ t: str.slice(last, match.index) });
          }

          if (match[3] !== undefined) {
            segments.push({ t: match[3], code: true });
          } else {
            segments.push({ t: match[2], bold: true });
          }

          last = regex.lastIndex;
        }

        if (last < str.length) {
          segments.push({ t: str.slice(last) });
        }

        return segments.length ? segments : [{ t: str }];
      };

      const stripInline = str =>
        parseInline(str).map(segment => segment.t).join('').replace(/`/g, '');

      const plain = value =>
        stripInline(prepare(value)).replace(/\s+/g, ' ').trim();

      const meaningful = value => {
        const text = plain(value);

        return text && !/^(not available|n\/a|none|unknown|-)$/i.test(text)
          ? text
          : '';
      };

      const plural = (number, word) =>
        `${number} ${word}${number === 1 ? '' : 's'}`;

      // --------------------------------------------------
      // PAGE FLOW
      // --------------------------------------------------

      const ensureSpace = height => {
        if (
          height <= CONTENT_HEIGHT &&
          doc.y + height > CONTENT_BOTTOM &&
          doc.y > CONTENT_TOP + 1
        ) {
          doc.addPage();
        }
      };

      const measure = (
        text,
        {
          font = F.regular,
          size = 10,
          width,
          lineGap = 3,
        },
      ) => {
        doc.font(font).fontSize(size);

        return doc.heightOfString(text || ' ', {
          width,
          lineGap,
        });
      };

      const writeRich = (
        text,
        x,
        y,
        {
          width,
          size = 10,
          color = C.dark,
          lineGap = 3,
          base = F.regular,
          align = 'left',
        },
      ) => {
        const segments = parseInline(text);

        segments.forEach((segment, index) => {
          let font = base;
          let segmentColor = color;
          let segmentSize = size;

          if (segment.code) {
            font = F.mono;
            segmentColor = C.purple;
            segmentSize = size - 0.5;
          } else if (segment.bold) {
            font = F.bold;
          }

          doc.font(font).fontSize(segmentSize).fillColor(segmentColor);

          const options = {
            width,
            lineGap,
            align,
            continued: index < segments.length - 1,
          };

          if (index === 0) {
            doc.text(segment.t, x, y, options);
          } else {
            doc.text(segment.t, options);
          }
        });
      };

      // --------------------------------------------------
      // BASIC CONTENT BLOCKS
      // --------------------------------------------------

      const addParagraph = (
        text,
        {
          indent = 0,
          size = 10,
          color = C.dark,
          gap = 6,
          lineGap = 3.5,
          base = F.regular,
        } = {},
      ) => {
        if (!text) return;

        const width = CONTENT_WIDTH - indent;

        const height = measure(stripInline(text), {
          font: base,
          size,
          width,
          lineGap,
        });

        ensureSpace(Math.min(height, size * 3 + lineGap * 2));

        writeRich(text, LEFT + indent, doc.y, {
          width,
          size,
          color,
          lineGap,
          base,
        });

        doc.y += gap;
      };

      const addBullet = (
        text,
        {
          indent = 0,
          marker = '•',
          markerWidth = 12,
          size = 10,
          color = C.dark,
          gap = 4,
          lineGap = 3.5,
        } = {},
      ) => {
        const x = LEFT + indent;
        const width = CONTENT_WIDTH - indent - markerWidth;

        const height = measure(stripInline(text), {
          size,
          width,
          lineGap,
        });

        ensureSpace(Math.min(height, size * 3 + lineGap * 2));

        const y = doc.y;

        doc.font(F.bold)
          .fontSize(size)
          .fillColor(C.purple)
          .text(marker, x, y, { lineBreak: false });

        writeRich(text, x + markerWidth, y, {
          width,
          size,
          color,
          lineGap,
        });

        doc.y += gap;
      };

      const addRichHeading = text => {
        ensureSpace(52);

        doc.y += 5;

        const y = doc.y;

        doc.roundedRect(LEFT, y + 1, 3, 12, 1.5).fill(C.purple);

        doc.font(F.bold)
          .fontSize(11)
          .fillColor(C.purple)
          .text(stripInline(text), LEFT + 11, y, {
            width: CONTENT_WIDTH - 11,
            lineGap: 2,
          });

        doc.y += 6;
      };

      const addMonoBox = (
        lines,
        {
          tint = C.purpleLight,
          accent = C.purple,
          color = C.purpleDark,
        } = {},
      ) => {
        const CHUNK = 28;

        for (let i = 0; i < lines.length; i += CHUNK) {
          const text = lines.slice(i, i + CHUNK).join('\n');
          const width = CONTENT_WIDTH - 40;

          const height =
            measure(text, {
              font: F.mono,
              size: 9.5,
              width,
              lineGap: 4,
            }) + 20;

          ensureSpace(height + 6);

          const y = doc.y + 2;

          doc.roundedRect(
            LEFT + 8,
            y,
            CONTENT_WIDTH - 8,
            height,
            6,
          ).fill(tint);

          doc.roundedRect(
            LEFT + 8,
            y,
            3.5,
            height,
            1.5,
          ).fill(accent);

          doc.font(F.mono)
            .fontSize(9.5)
            .fillColor(color)
            .text(text, LEFT + 24, y + 10, {
              width,
              lineGap: 4,
            });

          doc.y = y + height + 8;
        }
      };

      const addTable = rows => {
        if (!rows.length) return;

        const cols = Math.max(...rows.map(row => row.length));
        const pad = 6;

        const weights = Array.from({ length: cols }, (_, column) =>
          Math.min(
            34,
            Math.max(
              8,
              ...rows.map(row =>
                stripInline(row[column] || '').length,
              ),
            ),
          ),
        );

        const total = weights.reduce((a, b) => a + b, 0);

        const widths = weights.map(
          weight => (weight / total) * CONTENT_WIDTH,
        );

        doc.lineWidth(0.5);

        rows.forEach((row, rowIndex) => {
          const isHeader = rowIndex === 0;
          const font = isHeader ? F.bold : F.regular;

          const heights = widths.map((width, column) =>
            measure(stripInline(row[column] || ''), {
              font,
              size: 9,
              width: width - pad * 2,
              lineGap: 2,
            }),
          );

          const rowHeight = Math.max(...heights) + pad * 2;

          ensureSpace(rowHeight + 2);

          const y = doc.y;
          let x = LEFT;

          widths.forEach((width, column) => {
            const fill = isHeader
              ? C.purpleLight
              : rowIndex % 2
                ? C.white
                : C.background;

            doc.rect(x, y, width, rowHeight)
              .fillAndStroke(fill, C.border);

            doc.font(font)
              .fontSize(9)
              .fillColor(isHeader ? C.purple : C.dark)
              .text(stripInline(row[column] || ''), x + pad, y + pad, {
                width: width - pad * 2,
                lineGap: 2,
              });

            x += width;
          });

          doc.y = y + rowHeight;
        });

        doc.y += 10;
      };

      // --------------------------------------------------
      // MARKDOWN BLOCK PARSER
      // --------------------------------------------------

      const parseBlocks = raw => {
        const lines = raw.split('\n');
        const blocks = [];

        let i = 0;

        const isTableLine = line => /^\s*\|.*\|\s*$/.test(line);

        const isListLine = line =>
          /^\s*([-*+•]|\d+[.)])\s+/.test(line);

        const isFormula = line =>
          /[→⇒↔]|->|=>/.test(line) &&
          line.trim().length <= 110 &&
          !isListLine(line) &&
          !/^\s*#/.test(line) &&
          !/[a-z]{4,}\s+[a-z]{4,}\s+[a-z]{4,}\s+[a-z]{4,}/i.test(line);

        while (i < lines.length) {
          const line = lines[i];

          if (!line.trim()) {
            i++;
            continue;
          }

          // Code blocks
          if (/^\s*```/.test(line)) {
            const code = [];

            i++;

            while (i < lines.length && !/^\s*```/.test(lines[i])) {
              code.push(lines[i]);
              i++;
            }

            i++;

            blocks.push({
              type: 'code',
              lines: code,
            });

            continue;
          }

          // Markdown headings
          const heading = line.match(
            /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/,
          );

          if (heading) {
            blocks.push({
              type: 'heading',
              text: heading[2],
            });

            i++;
            continue;
          }

          // Horizontal rule
          if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
            i++;
            continue;
          }

          // Markdown tables
          if (isTableLine(line)) {
            const rows = [];

            while (i < lines.length && isTableLine(lines[i])) {
              const cells = lines[i]
                .trim()
                .replace(/^\||\|$/g, '')
                .split('|')
                .map(cell => cell.trim());

              if (
                !cells.every(cell =>
                  /^:?-{2,}:?$/.test(cell) || cell === '',
                )
              ) {
                rows.push(cells);
              }

              i++;
            }

            blocks.push({
              type: 'table',
              rows,
            });

            continue;
          }

          // Bullets
          const bullet = line.match(/^(\s*)[-*+•]\s+(.*)$/);

          if (bullet) {
            blocks.push({
              type: 'bullet',
              level: Math.min(2, Math.floor(bullet[1].length / 2)),
              text: bullet[2],
            });

            i++;
            continue;
          }

          // Numbered lists
          const numbered = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/);

          if (numbered) {
            blocks.push({
              type: 'number',
              level: Math.min(2, Math.floor(numbered[1].length / 2)),
              n: numbered[2],
              text: numbered[3],
            });

            i++;
            continue;
          }

          // Formula lines
          if (isFormula(line)) {
            const group = [];

            while (
              i < lines.length &&
              lines[i].trim() &&
              isFormula(lines[i])
            ) {
              group.push(lines[i].trim());
              i++;
            }

            blocks.push({
              type: 'formula',
              lines: group,
            });

            continue;
          }

          blocks.push({
            type: 'para',
            text: line.replace(/^\s*>\s?/, '').trim(),
          });

          i++;
        }

        return blocks;
      };

      const addRichText = (
        value,
        {
          size = 10,
          color = C.dark,
        } = {},
      ) => {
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
              addMonoBox(block.lines, {
                tint: C.background,
                accent: C.blue,
                color: C.dark,
              });
              break;

            case 'table':
              addTable(block.rows);
              break;

            default:
              addParagraph(block.text, {
                size,
                color,
                gap: 6,
              });
          }
        });
      };

      // --------------------------------------------------
      // DESIGN HELPERS
      // --------------------------------------------------

      const importanceStyle = importance => {
        const level = plain(importance || 'Medium').toLowerCase();

        if (level.includes('very high') || level.includes('high')) {
          return {
            label: level.includes('very high') ? 'VERY HIGH' : 'HIGH',
            bg: C.greenLight,
            fg: C.green,
          };
        }

        if (level.includes('low')) {
          return {
            label: 'LOW',
            bg: C.blueLight,
            fg: C.blue,
          };
        }

        return {
          label: 'MEDIUM',
          bg: C.orangeLight,
          fg: C.orange,
        };
      };

      const drawBadge = (x, y, style) => {
        const width = style.label === 'VERY HIGH' ? 72 : 62;

        doc.roundedRect(x, y, width, 16, 6).fill(style.bg);

        doc.font(F.bold)
          .fontSize(7.2)
          .fillColor(style.fg)
          .text(style.label, x, y + 4.5, {
            width,
            align: 'center',
            lineBreak: false,
          });
      };

      const addSection = (title, color = C.purple) => {
        ensureSpace(36 + 14 + 70);

        const y = doc.y;
        const label = plain(title).toUpperCase();

        doc.roundedRect(LEFT, y, CONTENT_WIDTH, 36, 9).fill(color);
        doc.roundedRect(LEFT, y, 6, 36, 3).fill(C.blue);

        doc.font(F.bold)
          .fontSize(12)
          .fillColor(C.white)
          .text(label, LEFT + 18, y + 12, {
            width: CONTENT_WIDTH - 32,
            lineBreak: false,
          });

        if (doc.outline) {
          doc.outline.addItem(label);
        }

        doc.y = y + 36 + 14;
      };

      const addSubheading = (title, color = C.purple) => {
        ensureSpace(60);

        const y = doc.y;
        const label = plain(title).toUpperCase();

        doc.font(F.bold)
          .fontSize(9)
          .fillColor(color)
          .text(label, LEFT, y, {
            characterSpacing: 1,
            lineBreak: false,
          });

        doc.moveTo(LEFT, y + 15)
          .lineTo(LEFT + CONTENT_WIDTH, y + 15)
          .lineWidth(0.8)
          .strokeColor(C.border)
          .stroke();

        doc.y = y + 24;
      };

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

        const hTitle = measure(titleText, {
          font: F.bold,
          size: titleSize,
          width: innerW,
          lineGap: 3,
        });

        const hBody = bodyText
          ? measure(bodyText, {
              size: 9,
              width: innerW,
              lineGap: 3,
            })
          : 0;

        const hMeta = metaText
          ? measure(metaText, {
              size: 8.5,
              width: innerW,
              lineGap: 2,
            })
          : 0;

        const badgeWidth =
          importance && plain(importance).toLowerCase().includes('very high')
            ? 72
            : 62;

        const h =
          14 +
          12 +
          8 +
          hTitle +
          (hBody ? 6 + hBody : 0) +
          (hMeta ? 8 + hMeta : 0) +
          14;

        ensureSpace(Math.min(h + keepWith, CONTENT_HEIGHT));

        const y = doc.y;

        doc.roundedRect(LEFT, y, CONTENT_WIDTH, h, 10).fill(tint);
        doc.roundedRect(LEFT, y, 5, h, 2.5).fill(accent);

        doc.font(F.bold)
          .fontSize(8.5)
          .fillColor(C.purple)
          .text(label, LEFT + padX, y + 14, {
            lineBreak: false,
            characterSpacing: 0.5,
          });

        if (importance) {
          drawBadge(
            LEFT + CONTENT_WIDTH - padX - badgeWidth + 4,
            y + 11,
            importanceStyle(importance),
          );
        }

        let ty = y + 14 + 12 + 8;

        doc.font(F.bold)
          .fontSize(titleSize)
          .fillColor(C.dark)
          .text(titleText, LEFT + padX, ty, {
            width: innerW,
            lineGap: 3,
          });

        ty += hTitle;

        if (bodyText) {
          ty += 6;

          doc.font(F.regular)
            .fontSize(9)
            .fillColor(C.gray)
            .text(bodyText, LEFT + padX, ty, {
              width: innerW,
              lineGap: 3,
            });

          ty += hBody;
        }

        if (metaText) {
          ty += 8;

          doc.font(F.regular)
            .fontSize(8.5)
            .fillColor(C.gray)
            .text(metaText, LEFT + padX, ty, {
              width: innerW,
              lineGap: 2,
            });
        }

        doc.y = y + h + 14;
      };

      const addFinalAnswer = value => {
        const answer = prepare(value);

        if (!answer) return;

        const text = stripInline(answer);
        const innerW = CONTENT_WIDTH - 36;

        const height = measure(text, {
          size: 10,
          width: innerW,
          lineGap: 4,
        });

        const boxHeight = height + 40;

        if (boxHeight > 260) {
          addSubheading('Final Answer', C.blue);
          addRichText(answer);
          return;
        }

        ensureSpace(boxHeight + 6);

        const y = doc.y;

        doc.roundedRect(
          LEFT,
          y,
          CONTENT_WIDTH,
          boxHeight,
          9,
        ).fill(C.blueLight);

        doc.roundedRect(
          LEFT,
          y,
          5,
          boxHeight,
          2.5,
        ).fill(C.blue);

        doc.font(F.bold)
          .fontSize(8.5)
          .fillColor(C.blue)
          .text('FINAL ANSWER', LEFT + 18, y + 12, {
            characterSpacing: 0.8,
            lineBreak: false,
          });

        writeRich(answer, LEFT + 18, y + 28, {
          width: innerW,
          size: 10,
          color: C.dark,
          lineGap: 4,
        });

        doc.y = y + boxHeight + 12;
      };

      const addDivider = () => {
        ensureSpace(24);

        doc.moveTo(LEFT, doc.y)
          .lineTo(LEFT + CONTENT_WIDTH, doc.y)
          .lineWidth(0.8)
          .strokeColor(C.border)
          .stroke();

        doc.y += 18;
      };

      // ==================================================================
      // UNIT QUESTION GROUPING
      // ==================================================================

      const getUnitName = question =>
        meaningful(question.unit) || 'Other Questions';

      const getUnitGroups = () => {
        const questions = Array.isArray(data.generatedQuestions)
          ? data.generatedQuestions
          : [];

        const unitAnalysis = Array.isArray(data.unitAnalysis)
          ? data.unitAnalysis
          : [];

        const groups = new Map();

        // First create groups in syllabus order.
        unitAnalysis.forEach((unit, index) => {
          const name = meaningful(unit.unit) || `Unit ${index + 1}`;

          if (!groups.has(name)) {
            groups.set(name, {
              name,
              topics: Array.isArray(unit.topics) ? unit.topics : [],
              questions: [],
              order: index,
            });
          }
        });

        // Add questions to the matching unit.
        questions.forEach((question, index) => {
          const unitName = getUnitName(question);

          if (!groups.has(unitName)) {
            groups.set(unitName, {
              name: unitName,
              topics: [],
              questions: [],
              order: Number.MAX_SAFE_INTEGER,
            });
          }

          groups.get(unitName).questions.push({
            ...question,
            _originalIndex: index,
          });
        });

        const importanceOrder = {
          'Very High': 0,
          High: 1,
          Medium: 2,
          Low: 3,
        };

        return Array.from(groups.values())
          .filter(group => group.questions.length > 0)
          .sort((a, b) => {
            if (a.order !== b.order) return a.order - b.order;
            return a.name.localeCompare(b.name);
          })
          .map(group => {
            group.questions.sort((a, b) => {
              const marksA =
                typeof a.marks === 'number' && Number.isFinite(a.marks)
                  ? a.marks
                  : Number.MAX_SAFE_INTEGER;

              const marksB =
                typeof b.marks === 'number' && Number.isFinite(b.marks)
                  ? b.marks
                  : Number.MAX_SAFE_INTEGER;

              if (marksA !== marksB) return marksA - marksB;

              const importanceA =
                importanceOrder[a.importance] ?? 4;

              const importanceB =
                importanceOrder[b.importance] ?? 4;

              if (importanceA !== importanceB) {
                return importanceA - importanceB;
              }

              const frequencyA = Number(a.frequency) || 0;
              const frequencyB = Number(b.frequency) || 0;

              if (frequencyA !== frequencyB) {
                return frequencyB - frequencyA;
              }

              return a._originalIndex - b._originalIndex;
            });

            return group;
          });
      };

      // ==================================================================
      // CHAPTER STARTER PAGE
      // One full-page divider for each unit containing questions.
      // ==================================================================

      const addChapterDivider = (unit, index, totalUnits) => {
        doc.addPage();

        // Full-page background.
        doc.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT).fill(C.background);

        // Top gradient-style bands.
        doc.rect(0, 0, PAGE_WIDTH, 14).fill(C.purple);
        doc.rect(0, 14, PAGE_WIDTH, 5).fill(C.blue);

        // Decorative shapes.
        doc.circle(500, 180, 145).fill('#EEECFF');
        doc.circle(500, 180, 105).fill('#E2E8FF');
        doc.circle(500, 180, 65).fill('#D7DEFF');

        doc.circle(80, 710, 95).fill('#EAF3FF');

        // Chapter label.
        doc.roundedRect(LEFT, 150, 150, 32, 10).fill(C.purpleLight);

        doc.font(F.bold)
          .fontSize(10)
          .fillColor(C.purple)
          .text(
            `CHAPTER ${String(index + 1).padStart(2, '0')}`,
            LEFT + 14,
            161,
            { lineBreak: false },
          );

        // Main unit title.
        doc.font(F.bold)
          .fontSize(31)
          .fillColor(C.purpleDark)
          .text(unit.name, LEFT, 220, {
            width: CONTENT_WIDTH - 25,
            height: 150,
            ellipsis: true,
            lineGap: 5,
          });

        // Accent line.
        doc.roundedRect(LEFT, 385, 75, 6, 3).fill(C.blue);

        doc.font(F.regular)
          .fontSize(12)
          .fillColor(C.gray)
          .text('UNIT-WISE EXAM PREPARATION', LEFT, 415, {
            characterSpacing: 1.2,
            lineBreak: false,
          });

        // Topics section.
        const topics = (unit.topics || [])
          .map(plain)
          .filter(Boolean);

        if (topics.length) {
          doc.font(F.bold)
            .fontSize(11)
            .fillColor(C.purpleDark)
            .text('TOPICS COVERED', LEFT, 485, {
              characterSpacing: 0.8,
              lineBreak: false,
            });

          let topicY = 515;

          topics.slice(0, 8).forEach(topic => {
            const topicHeight = measure(topic, {
              size: 10,
              width: CONTENT_WIDTH - 30,
              lineGap: 3,
            });

            doc.circle(LEFT + 5, topicY + 6, 3).fill(C.blue);

            doc.font(F.regular)
              .fontSize(10)
              .fillColor(C.dark)
              .text(topic, LEFT + 18, topicY, {
                width: CONTENT_WIDTH - 30,
                lineGap: 3,
              });

            topicY += topicHeight + 10;
          });

          if (topics.length > 8) {
            doc.font(F.regular)
              .fontSize(9)
              .fillColor(C.gray)
              .text(
                `+ ${topics.length - 8} more topics covered in this unit`,
                LEFT + 18,
                topicY,
                { lineBreak: false },
              );
          }
        }

        // Question count card.
        const questionCount = unit.questions.length;

        const marksAvailable = unit.questions.filter(
          question =>
            typeof question.marks === 'number' &&
            Number.isFinite(question.marks),
        ).length;

        const cardY = 680;

        doc.roundedRect(
          LEFT,
          cardY,
          CONTENT_WIDTH,
          76,
          12,
        ).fill(C.white);

        doc.roundedRect(
          LEFT,
          cardY,
          5,
          76,
          2.5,
        ).fill(C.blue);

        doc.font(F.bold)
          .fontSize(22)
          .fillColor(C.purple)
          .text(String(questionCount), LEFT + 22, cardY + 15, {
            lineBreak: false,
          });

        doc.font(F.regular)
          .fontSize(9)
          .fillColor(C.gray)
          .text('QUESTIONS IN THIS UNIT', LEFT + 22, cardY + 45, {
            lineBreak: false,
          });

        doc.font(F.bold)
          .fontSize(22)
          .fillColor(C.blue)
          .text(String(marksAvailable), LEFT + 260, cardY + 15, {
            lineBreak: false,
          });

        doc.font(F.regular)
          .fontSize(9)
          .fillColor(C.gray)
          .text('QUESTIONS WITH MARKS', LEFT + 260, cardY + 45, {
            lineBreak: false,
          });

        // Chapter footer.
        doc.moveTo(LEFT, 790)
          .lineTo(LEFT + CONTENT_WIDTH, 790)
          .lineWidth(0.8)
          .strokeColor(C.border)
          .stroke();

        doc.font(F.bold)
          .fontSize(8)
          .fillColor(C.purple)
          .text('PAPERWISE AI', LEFT, 805, {
            lineBreak: false,
          });

        doc.font(F.regular)
          .fontSize(8)
          .fillColor(C.gray)
          .text(
            `CHAPTER ${index + 1} OF ${totalUnits}`,
            LEFT + CONTENT_WIDTH - 130,
            805,
            {
              width: 130,
              align: 'right',
              lineBreak: false,
            },
          );

        // Next content page starts with the default page margins.
        doc.addPage();
      };

      // ==================================================================
      // COVER PAGE
      // ==================================================================

      // Cover page uses its own full-page layout.
      doc.page.margins = {
        ...doc.page.margins,
        bottom: 0,
      };

      doc.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT).fill(C.purpleDark);
      doc.rect(0, 0, PAGE_WIDTH, 13).fill(C.blue);

      doc.circle(505, 165, 125).fill('#38327F');
      doc.circle(505, 165, 88).fill('#49429A');
      doc.circle(505, 165, 48).fill('#6158B5');

      doc.roundedRect(55, 75, 165, 34, 10).fill('#49429A');

      doc.font(F.bold)
        .fontSize(12)
        .fillColor(C.white)
        .text('PAPERWISE AI', 70, 87, {
          lineBreak: false,
        });

      doc.font(F.bold)
        .fontSize(10)
        .fillColor('#CFCBFF')
        .text('SMART EXAM PREPARATION', 55, 270, {
          lineBreak: false,
        });

      doc.font(F.bold)
        .fontSize(38)
        .fillColor(C.white)
        .text('STUDY GUIDE', 55, 305, {
          lineBreak: false,
        });

      doc.font(F.regular)
        .fontSize(17)
        .fillColor('#DAD7FF')
        .text('Important Questions & Solutions', 55, 365, {
          width: 440,
          lineBreak: false,
        });

      // Subject card.
      doc.roundedRect(55, 465, 485, 160, 16).fill('#403982');
      doc.roundedRect(55, 465, 7, 160, 3).fill(C.blue);

      doc.font(F.bold)
        .fontSize(10)
        .fillColor('#CFCBFF')
        .text('AI GENERATED STUDY MATERIAL', 80, 490, {
          lineBreak: false,
        });

      const coverTitle =
        meaningful(data.subject || data.title) ||
        'Your Exam Preparation Guide';

      doc.font(F.bold)
        .fontSize(18)
        .fillColor(C.white)
        .text(coverTitle, 80, 520, {
          width: 440,
          height: 55,
          ellipsis: true,
        });

      // University name appears only if available.
      const universityName = getUniversityName(data);

      if (universityName) {
        doc.font(F.bold)
          .fontSize(9)
          .fillColor('#CFCBFF')
          .text('UNIVERSITY', 80, 582, {
            lineBreak: false,
          });

        doc.font(F.regular)
          .fontSize(11)
          .fillColor(C.white)
          .text(universityName, 80, 598, {
            width: 425,
            height: 25,
            ellipsis: true,
          });
      }

      doc.font(F.regular)
        .fontSize(10)
        .fillColor('#DAD7FF')
        .text('Prepared with PaperWise AI', 55, 755, {
          lineBreak: false,
        });

      // ==================================================================
      // MAIN CONTENT
      // ==================================================================

      doc.addPage();

      // --------------------------------------------------
      // EXAM OVERVIEW
      // --------------------------------------------------

      addSection('Exam Overview');

      addSubheading('Analysis Summary');

      addRichText(data.summary || 'No summary available.', {
        size: 10,
        color: C.gray,
      });

      doc.y += 6;

      const stats = [
        {
          label: 'PAPERS ANALYZED',
          value: String(data.totalPapers ?? 0),
          bg: C.purpleLight,
          fg: C.purple,
        },
        {
          label: 'SYLLABUS AVAILABLE',
          value: data.syllabusAvailable ? 'YES' : 'NO',
          bg: C.blueLight,
          fg: C.blue,
        },
        {
          label: 'QUESTIONS SOLVED',
          value: String(data.generatedQuestions?.length || 0),
          bg: C.greenLight,
          fg: C.green,
        },
        {
          label: 'REPEATED QUESTIONS',
          value: String(data.repeatedQuestions?.length || 0),
          bg: C.orangeLight,
          fg: C.orange,
        },
      ];

      ensureSpace(80);

      const statGap = 10;
      const statW =
        (CONTENT_WIDTH - statGap * (stats.length - 1)) / stats.length;

      const statY = doc.y;

      stats.forEach((stat, index) => {
        const x = LEFT + index * (statW + statGap);

        doc.roundedRect(x, statY, statW, 62, 9).fill(stat.bg);

        doc.font(F.bold)
          .fontSize(7.5)
          .fillColor(stat.fg)
          .text(stat.label, x + 12, statY + 12, {
            width: statW - 20,
            lineBreak: false,
          });

        doc.font(F.bold)
          .fontSize(20)
          .fillColor(C.dark)
          .text(stat.value, x + 12, statY + 30, {
            width: statW - 20,
            lineBreak: false,
          });
      });

      doc.y = statY + 62 + 22;

      // --------------------------------------------------
      // UNIT-WISE ANALYSIS
      // --------------------------------------------------

      if (data.unitAnalysis?.length) {
        addSection('Unit-wise Analysis', C.blue);

        data.unitAnalysis.forEach((unit, index) => {
          const title = plain(unit.unit || `Unit ${index + 1}`);

          const topics = (unit.topics || [])
            .map(plain)
            .filter(Boolean);

          const bandH = Math.max(
            28,
            measure(title, {
              font: F.bold,
              size: 10.5,
              width: CONTENT_WIDTH - 28,
            }) + 16,
          );

          ensureSpace(bandH + 50);

          const y = doc.y;

          doc.roundedRect(
            LEFT,
            y,
            CONTENT_WIDTH,
            bandH,
            8,
          ).fill(C.purpleLight);

          doc.roundedRect(
            LEFT,
            y,
            4,
            bandH,
            2,
          ).fill(C.purple);

          doc.font(F.bold)
            .fontSize(10.5)
            .fillColor(C.purple)
            .text(title, LEFT + 16, y + 8, {
              width: CONTENT_WIDTH - 28,
            });

          doc.y = y + bandH + 10;

          const colGap = 18;
          const colW = (CONTENT_WIDTH - colGap - 12) / 2;

          const half = Math.ceil(topics.length / 2);

          const leftTopics = topics.slice(0, half);
          const rightTopics = topics.slice(half);

          leftTopics.forEach((topic, row) => {
            const hL = measure(topic, {
              size: 9,
              width: colW - 10,
              lineGap: 2,
            });

            const hR = rightTopics[row]
              ? measure(rightTopics[row], {
                  size: 9,
                  width: colW - 10,
                  lineGap: 2,
                })
              : 0;

            const rowH = Math.max(hL, hR);

            ensureSpace(rowH + 4);

            const ry = doc.y;

            const drawItem = (text, x) => {
              doc.font(F.bold)
                .fontSize(9)
                .fillColor(C.purple)
                .text('•', x, ry, {
                  lineBreak: false,
                });

              doc.font(F.regular)
                .fontSize(9)
                .fillColor(C.gray)
                .text(text, x + 10, ry, {
                  width: colW - 10,
                  lineGap: 2,
                });
            };

            drawItem(topic, LEFT + 12);

            if (rightTopics[row]) {
              drawItem(
                rightTopics[row],
                LEFT + 12 + colW + colGap,
              );
            }

            doc.y = ry + rowH + 5;
          });

          doc.y += 10;
        });
      }

      // --------------------------------------------------
      // IMPORTANT TOPICS
      // --------------------------------------------------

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

      // --------------------------------------------------
      // REPEATED QUESTIONS
      // --------------------------------------------------

      if (data.repeatedQuestions?.length) {
        addSection('Repeated Questions', C.blue);

        data.repeatedQuestions.forEach((item, index) => {
          const frequency = Number(item.frequency) || 0;
          const topic = meaningful(item.topic);
          const unit = meaningful(item.unit);

          addCard({
            label: `Q${index + 1}`,
            title: item.question || 'Question not available',
            importance: item.importance,
            meta: [
              frequency > 0 &&
                `Asked ${plural(frequency, 'time')}`,
              topic && `Topic: ${topic}`,
              unit && `Unit: ${unit}`,
            ],
            titleSize: 10.5,
            tint: C.background,
            accent: C.blue,
          });
        });
      }

      // --------------------------------------------------
      // QUESTIONS GROUPED BY UNIT
      // Each unit starts with its own full-page chapter divider.
      // --------------------------------------------------

      const unitGroups = getUnitGroups();

      if (unitGroups.length) {
        addSection('Important Questions & Solutions');

        // Keep the chapter list in the document.
        unitGroups.forEach((unit, index) => {
          addBullet(`${unit.name} (${unit.questions.length} questions)`, {
            size: 9,
            color: C.gray,
            gap: 5,
          });
        });

        doc.addPage();

        unitGroups.forEach((unit, unitIndex) => {
          // Add a dedicated chapter starter page.
          addChapterDivider(
            unit,
            unitIndex,
            unitGroups.length,
          );

          // Add unit questions after the divider.
          addSection(unit.name, C.blue);

          // Marks heading changes when marks change.
          let currentMarksGroup = null;

          unit.questions.forEach((item, index) => {
            const number = item.number || index + 1;

            const frequency = Number(item.frequency) || 0;
            const topic = meaningful(item.topic);
            const type = meaningful(item.type);

            const marks =
              typeof item.marks === 'number' &&
              Number.isFinite(item.marks)
                ? item.marks
                : null;

            const marksGroup =
              marks === null ? 'Marks not available' : `${marks} Marks`;

            if (marksGroup !== currentMarksGroup) {
              currentMarksGroup = marksGroup;

              addSubheading(
                marksGroup === 'Marks not available'
                  ? 'Marks Not Available'
                  : `${marksGroup} Questions`,
                C.purple,
              );
            }

            addCard({
              label: `QUESTION ${number}`,
              title: item.question || 'Question not available.',
              importance: item.importance,
              meta: [
                marks !== null && `${marks} Marks`,
                type && `Type: ${type}`,
                topic && `Topic: ${topic}`,
                frequency > 0 &&
                  `Asked ${plural(frequency, 'time')}`,
              ],
              titleSize: 12,
              keepWith: 110,
              tint: C.purpleLight,
              accent: C.blue,
            });

            addSubheading('Solution', C.purple);

            addRichText(
              item.solution || 'Solution not available.',
            );

            doc.y += 4;

            addFinalAnswer(item.finalAnswer);

            doc.y += 4;

            if (index < unit.questions.length - 1) {
              addDivider();
            }
          });
        });
      }

      // --------------------------------------------------
      // STUDY SUGGESTIONS
      // --------------------------------------------------

      if (data.studySuggestions?.length) {
        addSection('Study Suggestions', C.blue);

        data.studySuggestions.forEach((suggestion, index) => {
          const text = prepare(suggestion);
          const width = CONTENT_WIDTH - 30;

          const height = measure(stripInline(text), {
            size: 10,
            width,
            lineGap: 4,
          });

          ensureSpace(Math.max(height, 18) + 10);

          const y = doc.y;

          doc.circle(LEFT + 9, y + 8, 9).fill(C.purple);

          doc.font(F.bold)
            .fontSize(8)
            .fillColor(C.white)
            .text(String(index + 1), LEFT, y + 5, {
              width: 18,
              align: 'center',
              lineBreak: false,
            });

          writeRich(text, LEFT + 28, y, {
            width,
            size: 10,
            lineGap: 4,
          });

          doc.y = Math.max(doc.y, y + 18) + 8;
        });
      }

      // ==================================================================
      // FOOTER AND PAGE NUMBERS
      // Cover page is excluded from page numbering.
      // Chapter divider pages are included.
      // ==================================================================

      const range = doc.bufferedPageRange();

      const totalContentPages = range.count - 1;

      for (
        let i = range.start + 1;
        i < range.start + range.count;
        i++
      ) {
        doc.switchToPage(i);

        // Keep footer inside the page without adding another page.
        doc.page.margins = {
          ...doc.page.margins,
          bottom: 0,
        };

        doc.moveTo(LEFT, FOOTER_Y)
          .lineTo(LEFT + CONTENT_WIDTH, FOOTER_Y)
          .lineWidth(0.8)
          .strokeColor(C.border)
          .stroke();

        doc.font(F.bold)
          .fontSize(8)
          .fillColor(C.purple)
          .text('PAPERWISE AI', LEFT, FOOTER_Y + 11, {
            lineBreak: false,
          });

        doc.font(F.regular)
          .fontSize(8)
          .fillColor(C.gray)
          .text(
            'SMARTER EXAM PREPARATION',
            LEFT + 85,
            FOOTER_Y + 11,
            {
              lineBreak: false,
            },
          );

        doc.font(F.bold)
          .fontSize(8)
          .fillColor(C.purple)
          .text(
            `PAGE ${i - range.start} OF ${totalContentPages}`,
            LEFT + CONTENT_WIDTH - 120,
            FOOTER_Y + 11,
            {
              width: 120,
              align: 'right',
              lineBreak: false,
            },
          );
      }

      // ==================================================================
      // FINISH
      // ==================================================================

      stream.on('finish', () => {
        resolve({
          filename,
          filePath,
          pages: range.count,
        });
      });

      stream.on('error', reject);

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

module.exports = {
  generateStudyPDF,
};