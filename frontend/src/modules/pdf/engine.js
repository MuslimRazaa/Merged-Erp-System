import { today } from '../core/storage.jsx';
import { dlBlob } from '../core/export.js';

/* ================================================================
   BUILT-IN PDF ENGINE — generates real .pdf files offline (no libs)
   Helvetica core fonts, multi-page, tables, JPEG photo embedding.
   ================================================================ */
/* Set by the inspection code: IR_PDF_AFTER takes the finished bytes of a
   report being joined to its documents; ttObjects writes the certificates' font. */
export let IR_PDF_AFTER = null;
export let ttObjects = null;
export function set_IR_PDF_AFTER(v) {
  return (IR_PDF_AFTER = v);
}
export function set_ttObjects(v) {
  return (ttObjects = v);
}
export const PDF_W_N = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778,
  722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222,
  500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
export const PDF_W_B = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778,
  722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278,
  556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
export const PDF_MARK = {
  '\u2013': '\\226',
  '\u2014': '\\227',
  '\u00D8': '\\330',
  '\u00B7': '\\267',
  '\u00B0': '\\260',
  '\u2018': '\\221',
  '\u2019': '\\222',
  '\u201C': '\\223',
  '\u201D': '\\224',
  '\u2026': '\\205',
  '\u00AE': '\\256',
  '\u2122': '\\231',
  '\u00A9': '\\251',
  '\u00B1': '\\261',
  '\u00D7': '\\327',
  '\u20AC': '\\200',
  '\u00A3': '\\243',
};
export const PDF_MARK_W = {
  '\u2013': [556, 556],
  '\u2014': [1000, 1000],
  '\u00D8': [778, 778],
  '\u00B7': [278, 278],
  '\u00B0': [400, 400],
  '\u2018': [222, 278],
  '\u2019': [222, 278],
  '\u201C': [333, 500],
  '\u201D': [333, 500],
  '\u2026': [1000, 1000],
  '\u00AE': [737, 737],
  '\u2122': [1000, 1000],
  '\u00A9': [737, 737],
  '\u00B1': [584, 584],
  '\u00D7': [584, 584],
  '\u20AC': [556, 556],
  '\u00A3': [556, 556],
};
/* A mark WinAnsi has no code for is still written out in words. */
export const PDF_SPELL = { '\u2264': '<=', '\u2265': '>=' };
export function PdfDoc(opts) {
  opts = opts || {};
  this.land = !!opts.landscape;
  this.w = opts.w || (this.land ? 842 : 595);
  this.h = opts.h || (this.land ? 595 : 842); // A4 pt unless overridden
  this.mL = 40;
  this.mR = 40;
  this.mT = 46;
  this.mB = 46;
  this.pages = [];
  this.imgs = [];
  this.newPage();
}
PdfDoc.prototype = {
  newPage() {
    this.cur = { ops: [], imgs: [] };
    this.pages.push(this.cur);
    this.y = this.h - this.mT;
  },
  esc(s) {
    return String(s == null ? '' : s)
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)')
      .replace(/[^\x20-\x7E]/g, (c) => PDF_MARK[c] || PDF_SPELL[c] || '');
  },
  tw(s, size) {
    return String(s == null ? '' : s).length * size * 0.5;
  },
  // Real Helvetica / Helvetica-Bold advance widths (per 1000 units, ASCII
  // 32-126). tw() above assumes every glyph is half an em, which badly
  // under-measures capitals — "OIL & GAS DEVELOPMENT COMPANY LIMITED" is ~30%
  // wider than tw() claims, which is how text escaped its box. Anything that
  // has to stay inside a ruled cell measures with twx().
  twx(s, size, bold) {
    s = String(s == null ? '' : s);
    const B = !!bold && bold !== 'i'; // 'i' = Helvetica-Oblique: same widths as regular
    const w = B ? PDF_W_B : PDF_W_N;
    let t = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      // a mark we can print has a width of its own; anything we
      // cannot print at all is dropped and takes no room
      if (c >= 32 && c <= 126) {
        t += w[c - 32];
        continue;
      }
      const m = PDF_MARK_W[s[i]];
      if (m) {
        t += m[B ? 1 : 0];
        continue;
      }
      const sp = PDF_SPELL[s[i]];
      if (sp) for (let k = 0; k < sp.length; k++) t += w[sp.charCodeAt(k) - 32];
    }
    return (t * size) / 1000;
  },
  // bold: truthy = Helvetica-Bold, 'i' = Helvetica-Oblique, 't' / 'tb' = Times / Times-Bold (twx() does not know these two)
  text(x, y, s, size, bold, color) {
    size = size || 9;
    if (bold === 't' || bold === 'tb') this.serif = true;
    this.cur.ops.push(
      'BT /' +
        (bold === 'i' ? 'F3' : bold === 'tb' ? 'F5' : bold === 't' ? 'F4' : bold ? 'F2' : 'F1') +
        ' ' +
        size +
        ' Tf ' +
        (color || '0 0 0') +
        ' rg ' +
        x.toFixed(1) +
        ' ' +
        y.toFixed(1) +
        ' Td (' +
        this.esc(s) +
        ') Tj ET',
    );
  },
  // Some certified sheets set a narrow column's heading on its side, reading
  // bottom to top. The text matrix turns the glyphs; (x,y) is where the
  // baseline starts, at the foot of the heading.
  textRot(x, y, s, size, bold, color) {
    size = size || 9;
    this.cur.ops.push(
      'BT /' +
        (bold ? 'F2' : 'F1') +
        ' ' +
        size +
        ' Tf ' +
        (color || '0 0 0') +
        ' rg 0 1 -1 0 ' +
        x.toFixed(1) +
        ' ' +
        y.toFixed(1) +
        ' Tm (' +
        this.esc(s) +
        ') Tj ET',
    );
  },
  rect(x, y, w2, h2, fill) {
    this.cur.ops.push(
      (fill || '0.93 0.94 0.96') +
        ' rg ' +
        x.toFixed(1) +
        ' ' +
        y.toFixed(1) +
        ' ' +
        w2.toFixed(1) +
        ' ' +
        h2.toFixed(1) +
        ' re f',
    );
  },
  line(x1, y1, x2, y2) {
    this.cur.ops.push(
      '0.6 0.6 0.65 RG 0.5 w ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' m ' + x2.toFixed(1) + ' ' + y2.toFixed(1) + ' l S',
    );
  },
  // Ruled-form primitives: a stroked (not filled) rectangle and a line whose
  // weight/colour the caller sets — line() above is the soft grey divider used
  // by the generic reports, these draw the hard black rules of a company form.
  rule(x1, y1, x2, y2, lw, col) {
    this.cur.ops.push(
      (col || '0 0 0') +
        ' RG ' +
        (lw || 0.9) +
        ' w ' +
        x1.toFixed(1) +
        ' ' +
        y1.toFixed(1) +
        ' m ' +
        x2.toFixed(1) +
        ' ' +
        y2.toFixed(1) +
        ' l S',
    );
  },
  box(x, y, w2, h2, lw, col) {
    this.cur.ops.push(
      (col || '0 0 0') +
        ' RG ' +
        (lw || 0.9) +
        ' w ' +
        x.toFixed(1) +
        ' ' +
        y.toFixed(1) +
        ' ' +
        w2.toFixed(1) +
        ' ' +
        h2.toFixed(1) +
        ' re S',
    );
  },
  textC(cx, y, s, size, bold, color) {
    this.text(cx - this.twx(s, size, bold) / 2, y, s, size, bold, color);
  },
  textR(xr, y, s, size, bold, color) {
    this.text(xr - this.twx(s, size, bold), y, s, size, bold, color);
  },
  uText(x, y, s, size, bold, color) {
    this.text(x, y, s, size, bold, color);
    this.rule(x, y - 2.5, x + this.twx(s, size, bold), y - 2.5, 0.8, color || '0 0 0');
  },
  need(hpt) {
    if (this.y - hpt < this.mB) {
      this.newPage();
      return true;
    }
    return false;
  },
  header(title, sub) {
    this.rect(this.mL, this.y - 6, this.w - this.mL - this.mR, 3, '0.10 0.16 0.30');
    this.y -= 24;
    this.text(this.mL, this.y, 'PREMIER TUBULAR INSPECTION SERVICES (PVT.) LTD', 9, true, '0.10 0.16 0.30');
    this.text(this.w - this.mR - this.tw(today(), 8), this.y, today(), 8);
    this.y -= 20;
    this.text(this.mL, this.y, title, 15, true);
    if (sub) {
      this.y -= 13;
      this.text(this.mL, this.y, sub, 9, false, '0.35 0.38 0.45');
    }
    this.y -= 16;
  },
  kv(pairs) {
    // two-column key/value block
    const colw = (this.w - this.mL - this.mR) / 2;
    for (let i = 0; i < pairs.length; i += 2) {
      this.need(14);
      for (let j = 0; j < 2; j++) {
        const p = pairs[i + j];
        if (!p) continue;
        const x = this.mL + j * colw;
        this.text(x, this.y, p[0] + ':', 8, true, '0.35 0.38 0.45');
        this.text(x + this.tw(p[0] + ': ', 8) + 4, this.y, String(p[1] == null ? '' : p[1]).slice(0, 60), 8);
      }
      this.y -= 13;
    }
    this.y -= 4;
  },
  table(heads, rows, widths) {
    const avail = this.w - this.mL - this.mR;
    let ws = widths;
    let fs = 8; // the font size this call ends up using — shrinks below 8 only when there are too many columns for even their widest single word to fit at 8pt (see below); an explicit `widths` array never shrinks it.
    if (!ws) {
      // auto width by content
      // A header sizes its column by its WIDEST WORD, not the whole phrase —
      // since the header now wraps at word boundaries (see drawHead below),
      // a long multi-word header like "Salary Divisor (Selected Days)" only
      // needs room for its longest single word, wrapping onto more lines
      // instead of forcing its column (and therefore every data row's cell
      // in it) wide enough for the full phrase on one line. Data cells still
      // need their own full single-line width, since those are never
      // wrapped — a report with many columns (e.g. payroll) would otherwise
      // starve short numeric columns of the width their own values need,
      // just to make room for header phrases that no longer require it.
      // Both measured with twx() (real glyph widths), not tw()'s crude
      // per-char guess, and at whatever font size this table ends up using —
      // widths scale exactly linearly with size, so natural widths computed
      // at a smaller size are just the 8pt ones scaled down, nothing is
      // re-measured from scratch.
      const naturalWidths = (size) => {
        const maxWordW = (h) =>
          Math.max(
            ...String(h)
              .split(/\s+/)
              .filter(Boolean)
              .map((w) => this.twx(w, size, true)),
            0,
          );
        // +6 matches the cell padding fit()/the header loop below actually
        // render with (ws[i]-6) — sizing off the bare content width alone
        // would then immediately truncate/overwrap content that's exactly as
        // wide as its own column.
        return heads.map(
          (h, i) => Math.max(maxWordW(h), ...rows.slice(0, 80).map((r) => this.twx(r[i], size, false)), (20 * size) / 8) + 6,
        );
      };
      let max = naturalWidths(fs);
      let tot = max.reduce((a, b) => a + b, 0);
      if (tot > avail) {
        // Too many columns for their own content to fit side by side at
        // 8pt, even generously wrapping every header — shrink the font
        // instead of just squeezing every column name/value down to
        // whatever's left (which is what used to truncate both headers and
        // data on a wide report like payroll). Floored at 5.5pt: below that
        // nothing printed is legible regardless of how it's laid out, so
        // further shrinking would not actually make more content fit.
        fs = Math.max(5.5, (fs * avail) / tot);
        max = naturalWidths(fs);
        tot = max.reduce((a, b) => a + b, 0);
      }
      ws = max;
      if (tot < avail) {
        // room to spare (e.g. the 5.5pt floor left slack) — stretch columns to use all of it, same as before
        ws = ws.map((x) => (x * avail) / tot);
      } // else: already at the hard floor and still tight — leave as computed, nothing more to gain
    }
    // Row pitch vs. divider-line placement: the line is drawn a fixed 4pt below
    // each row's own text BASELINE (clears an 8pt font's descenders) with the
    // next row starting a further 9pt below that (clears its ascenders/caps) —
    // previously the line was placed relative to the post-decrement cursor,
    // which put it only ~3pt above the NEXT row's text and cut through the
    // bottom of those glyphs instead of sitting cleanly between rows. Both
    // pitches scale with fs so a shrunk-font table doesn't waste the vertical
    // room it no longer needs horizontally.
    const lineH = fs * 1.125,
      rowPitch = fs * 1.625;
    const headLines = heads.map((h, i) => this.wrap(h, ws[i] - 6, fs, true));
    const headLineCount = Math.max(1, ...headLines.map((l) => l.length));
    const headBoxH = fs * 0.75 + headLineCount * lineH; // = 15 at fs=8, 1 line — identical to the old fixed height
    const drawHead = () => {
      this.need(headBoxH + 5);
      this.rect(this.mL, this.y - 4, avail, headBoxH, '0.92 0.93 0.95');
      let x = this.mL + 3;
      const rowY = this.y;
      heads.forEach((h2, i) => {
        headLines[i].forEach((ln, li) => this.text(x, rowY - li * lineH, ln, fs, true));
        x += ws[i];
      });
      this.line(this.mL, rowY - (headBoxH - (10 * fs) / 8), this.mL + avail, rowY - (headBoxH - (10 * fs) / 8));
      this.y = rowY - (headBoxH + 1);
    };
    drawHead();
    rows.forEach((r) => {
      if (this.need(rowPitch)) drawHead();
      let x = this.mL + 3;
      const rowY = this.y;
      r.forEach((c, i) => {
        this.text(x, rowY, this.fit(c, ws[i] - 6, fs), fs);
        x += ws[i];
      });
      this.line(this.mL, rowY - (4 * fs) / 8, this.mL + avail, rowY - (4 * fs) / 8);
      this.y = rowY - rowPitch;
    });
    this.y -= 8;
  },
  // Real glyph widths (twx), not the crude size*0.5-per-char guess tw() uses
  // \u2014 that guess is wrong in both directions (under for capitals, over for
  // narrow glyphs like digits/'i'/'l'), so a numeric cell could get truncated
  // well before it actually needed to be.
  fit(s, wpt, size, bold) {
    s = String(s == null ? '' : s);
    if (this.twx(s, size, bold) <= wpt) return s;
    let lo = 0,
      hi = s.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (this.twx(s.slice(0, mid) + '\u2026', size, bold) <= wpt) lo = mid;
      else hi = mid - 1;
    }
    return lo > 0 ? s.slice(0, lo) + '\u2026' : '\u2026';
  },
  // Word-wrap into as many lines as the text needs (fit() truncates instead) \u2014
  // used by the printed work-order form, where a long scope line must carry
  // over rather than lose its tail to an ellipsis.
  wrap(s, wpt, size, bold) {
    s = String(s == null ? '' : s);
    if (!s) return [];
    const out = [];
    s.split(/\n/).forEach((para) => {
      let cur = '';
      para
        .split(/\s+/)
        .filter((w) => w !== '')
        .forEach((w) => {
          const test = cur ? cur + ' ' + w : w;
          if (this.twx(test, size, bold) <= wpt) {
            cur = test;
            return;
          }
          if (cur) {
            out.push(cur);
            cur = '';
          }
          let long = w;
          while (this.twx(long, size, bold) > wpt) {
            // single word wider than the column
            let n = 1;
            while (n < long.length && this.twx(long.slice(0, n + 1), size, bold) <= wpt) n++;
            out.push(long.slice(0, n));
            long = long.slice(n);
          }
          cur = long;
        });
      out.push(cur);
    });
    return out;
  },
  parseJpegDims(bin) {
    let iw = 0,
      ih = 0;
    for (let i = 2; i < bin.length - 9;) {
      if (bin.charCodeAt(i) !== 0xff) {
        i++;
        continue;
      }
      const m2 = bin.charCodeAt(i + 1);
      if (m2 >= 0xc0 && m2 <= 0xcf && m2 !== 0xc4 && m2 !== 0xc8 && m2 !== 0xcc) {
        ih = (bin.charCodeAt(i + 5) << 8) | bin.charCodeAt(i + 6);
        iw = (bin.charCodeAt(i + 7) << 8) | bin.charCodeAt(i + 8);
        break;
      }
      i += 2 + ((bin.charCodeAt(i + 2) << 8) | bin.charCodeAt(i + 3));
    }
    return [iw, ih];
  },
  jpeg(dataUrl, maxW, maxH, caption) {
    try {
      const b64 = dataUrl.split(',')[1];
      const bin = atob(b64);
      const [iw, ih] = this.parseJpegDims(bin);
      if (!iw || !ih) return;
      const sc = Math.min(maxW / iw, maxH / ih, 1);
      const dw = iw * sc,
        dh = ih * sc;
      this.need(dh + 22);
      const idx = this.imgs.length;
      this.imgs.push({ bin, iw, ih });
      this.cur.ops.push(
        'q ' +
          dw.toFixed(1) +
          ' 0 0 ' +
          dh.toFixed(1) +
          ' ' +
          this.mL +
          ' ' +
          (this.y - dh).toFixed(1) +
          ' cm /Im' +
          idx +
          ' Do Q',
      );
      this.cur.imgs.push(idx);
      this.y -= dh + 4;
      if (caption) {
        this.text(this.mL, this.y, caption, 8, false, '0.35 0.38 0.45');
        this.y -= 14;
      }
    } catch (e) {}
  },
  // Full-bleed background image (e.g. a scanned/rendered certified form template) —
  // stretched to cover the entire current page regardless of iw/ih, drawn first so
  // subsequent text() overlay calls appear on top of it. Used by schema-specific
  // "pixel-exact template" PDF builders (see irPdfDrillPipeTally()).
  bgImage(dataUrl) {
    try {
      const b64 = dataUrl.split(',')[1];
      const bin = atob(b64);
      const [iw, ih] = this.parseJpegDims(bin);
      if (!iw || !ih) return;
      const idx = this.imgs.length;
      this.imgs.push({ bin, iw, ih });
      this.cur.ops.push('q ' + this.w.toFixed(1) + ' 0 0 ' + this.h.toFixed(1) + ' 0 0 cm /Im' + idx + ' Do Q');
      this.cur.imgs.push(idx);
    } catch (e) {}
  },
  // Place an image at an exact (x,y,w,h) in PDF point-space (y = distance from the
  // BOTTOM of the page, matching raw PDF/text() convention — not the ty-from-top
  // convention atText/atCheck use). Used for small crisp logo/photo assets placed at
  // their exact measured position, as opposed to bgImage()'s full-page stretch.
  imageAt(dataUrl, x, y, w, h) {
    try {
      const b64 = dataUrl.split(',')[1];
      const bin = atob(b64);
      const [iw, ih] = this.parseJpegDims(bin);
      if (!iw || !ih) return;
      const idx = this.imgs.length;
      this.imgs.push({ bin, iw, ih });
      this.cur.ops.push(
        'q ' + w.toFixed(1) + ' 0 0 ' + h.toFixed(1) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ' cm /Im' + idx + ' Do Q',
      );
      this.cur.imgs.push(idx);
    } catch (e) {}
  },
  // Absolute-position text/checkbox helpers for template overlays: `ty` is the
  // distance in points from the TOP of the page (matches how the template was
  // measured), converted here to the PDF's bottom-left-origin y.
  atText(x, ty, s, size, bold, color) {
    if (s == null || s === '') return;
    this.text(x, this.h - ty, String(s), size, bold, color);
  },
  // Certified forms show a real checkbox — an empty square against every
  // option, ticked on the one that applies (the FM-IR-07 original uses a
  // Wingdings box glyph; the core fonts have none, so we stroke it).
  // x = centre of the box, ty = its TOP edge measured from the top of the page.
  atBox(x, ty, sz) {
    sz = sz || 8;
    this.box(x - sz / 2, this.h - ty - sz, sz, sz, 0.8, '0 0 0');
  },
  atCheck(x, ty, sz) {
    sz = sz || 8;
    this.atBox(x, ty, sz);
    const y = this.h - ty - sz,
      l = x - sz / 2;
    this.rule(l + 1.5, y + sz * 0.55, l + sz * 0.42, y + 1.8, 1, '0 0 0');
    this.rule(l + sz * 0.42, y + 1.8, l + sz - 1.3, y + sz - 1.3, 1, '0 0 0');
  },
  // Center `s` inside a cell of width `w` centered on `cx` (ty = distance from top,
  // same convention as atText), auto-shrinking the font down to `minSize` if the text
  // would otherwise overflow the cell — used for every dynamic value printed onto a
  // template so long real-world text never spills into a neighbouring cell.
  atFit(cx, ty, w, s, sizeMax, minSize, bold, color) {
    if (s == null || s === '') return;
    s = String(s);
    sizeMax = sizeMax || 9;
    minSize = minSize || 5.5;
    let size = sizeMax;
    /* Four points of margin is right in a cell an inch wide and most of a
      cell ten points wide - which is what a tick box is, and "NA" came out
      of one as "N...". So the margin is a quarter of a narrow cell. */
    const avail = w - Math.min(4, w * 0.25);
    /* Down to minSize and no further. The step is half a point, so the
      old test let the last step land half a point below the floor -
      a date in a 25pt cell came out at 3.6, which is not reading
      matter. Below the floor the value is cut instead, which is at
      least visible as a fault. */
    while (this.twx(s, size, bold) > avail && size - 0.5 >= minSize) size -= 0.5;
    /* Cut by measuring rather than by counting letters: fit() allows half an
      em a character, which is far too mean for lower case and threw away
      words that would have fitted. A point of tolerance, because the margin
      above is already generous and half a point over it is not something
      anybody can see - a calibration date was being cut for exactly that. */
    if (this.twx(s, size, bold) > avail + 1) {
      while (s.length > 1 && this.twx(s + '…', size, bold) > avail) s = s.slice(0, -1);
      s += '…';
    }
    const x = cx - this.twx(s, size, bold) / 2;
    this.atText(x, ty, s, size, bold, color);
  },
  // Builds the actual PDF bytes without triggering a download — used both by
  // out() below and by anything that wants an inline preview (a Blob URL in
  // an <iframe>/<embed>) before committing to a download.
  bytes() {
    const enc = (s) => unescape(encodeURIComponent(s));
    const objs = [];
    const add = (o) => {
      objs.push(o);
      return objs.length;
    };
    /* WinAnsi, not the default. A Type1 font with no /Encoding falls back to
      Adobe's StandardEncoding, where code 39 is a right single quote and 96 a
      left one - so every apostrophe we printed came out curly, and "Box
      C'Bore Dia." could not be found by searching the finished PDF. Across
      the codes esc() lets through, 32 to 126, the two encodings differ only
      at those two places. */
    const fontN = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const fontB = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    /* Inter, for a page that wrote in it (the calibration certificates -
     see calTtObjects). Nothing else ever does, so every other report's
     bytes are exactly what they were. */
    const ttIds = {};
    Object.keys(this.ttUsed || {}).forEach((k) => {
      ttIds[k] = ttObjects(add, k, this.ttUsed[k]);
    });
    const ttRes = Object.keys(ttIds)
      .map((k) => ' /T' + k + ' ' + ttIds[k] + ' 0 R')
      .join('');
    const fontI = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
    const serif = this.serif
      ? ['Times-Roman', 'Times-Bold']
          .map(
            (f, i) =>
              ' /F' +
              (4 + i) +
              ' ' +
              add('<< /Type /Font /Subtype /Type1 /BaseFont /' + f + ' /Encoding /WinAnsiEncoding >>') +
              ' 0 R',
          )
          .join('')
      : '';
    const imgIds = this.imgs.map((im) =>
      add({
        stream: im.bin,
        dict:
          '<< /Type /XObject /Subtype /Image /Width ' +
          im.iw +
          ' /Height ' +
          im.ih +
          ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
          im.bin.length +
          ' >>',
      }),
    );
    const pageIds = [];
    const contentIds = [];
    this.pages.forEach((p, pi) => {
      const foot = this.noFooter
        ? ''
        : 'BT /F1 7 Tf 0.5 0.5 0.55 rg ' +
          (this.w / 2 - 30).toFixed(1) +
          ' ' +
          (this.mB - 18) +
          ' Td (Page ' +
          (pi + 1) +
          ' of ' +
          this.pages.length +
          ' - Premier ERP) Tj ET';
      const cs = p.ops.join('\n') + (foot ? '\n' + foot : '');
      contentIds.push(add({ stream: enc(cs), dict: '<< /Length ' + enc(cs).length + ' >>' }));
    });
    const pagesId = objs.length + this.pages.length + 1;
    this.pages.forEach((p, pi) => {
      let xo = p.imgs.map((ii) => '/Im' + ii + ' ' + imgIds[ii] + ' 0 R').join(' ');
      pageIds.push(
        add(
          '<< /Type /Page /Parent ' +
            pagesId +
            ' 0 R /MediaBox [0 0 ' +
            this.w +
            ' ' +
            this.h +
            '] /Contents ' +
            contentIds[pi] +
            ' 0 R /Resources << /Font << /F1 ' +
            fontN +
            ' 0 R /F2 ' +
            fontB +
            ' 0 R /F3 ' +
            fontI +
            ' 0 R' +
            serif +
            ttRes +
            ' >>' +
            (xo ? ' /XObject << ' + xo + ' >>' : '') +
            ' >> >>',
        ),
      );
    });
    const pid = add('<< /Type /Pages /Kids [' + pageIds.map((i) => i + ' 0 R').join(' ') + '] /Count ' + pageIds.length + ' >>');
    const cat = add('<< /Type /Catalog /Pages ' + pid + ' 0 R >>');
    let body = '%PDF-1.4\n';
    const offs = [0];
    objs.forEach((o, i) => {
      offs.push(body.length);
      body += i + 1 + ' 0 obj\n' + (typeof o === 'string' ? o : o.dict + '\nstream\n' + o.stream + '\nendstream') + '\nendobj\n';
    });
    const xref = body.length;
    body +=
      'xref\n0 ' +
      (objs.length + 1) +
      '\n0000000000 65535 f \n' +
      offs
        .slice(1)
        .map((o) => String(o).padStart(10, '0') + ' 00000 n \n')
        .join('');
    body += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + cat + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    const bytes = new Uint8Array(body.length);
    for (let i = 0; i < body.length; i++) bytes[i] = body.charCodeAt(i) & 0xff;
    return bytes;
  },
  out(fname) {
    const bytes = this.bytes();
    /* An inspection report may have a document filed with it. While one is
      being printed IR_PDF_AFTER is set, and it takes the finished bytes so
      the report and its document leave as a single file. Everything else
      downloads as it always did. */
    if (typeof IR_PDF_AFTER === 'function' && IR_PDF_AFTER(bytes, fname + '.pdf')) return;
    dlBlob(bytes, 'application/pdf', fname + '.pdf');
  },
};
