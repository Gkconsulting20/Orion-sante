/**
 * Génération PDF des rapports financiers (Cap, 11 déc. 2026), sans
 * dépendance : petit écrivain PDF maison (Helvetica, encodage WinAnsi),
 * en-tête au logo et au nom de la clinique, synthèse, tableaux paginés
 * avec en-tête répété, totaux et pied de page numéroté.
 *
 * Pourquoi maison plutôt qu'une bibliothèque : le dépôt ne peut pas
 * ajouter de dépendance ici (pnpm add échoue sur le lockfile), et les
 * rapports sont de simples tableaux — un générateur ciblé et testable
 * vaut mieux qu'un bundle opaque de 400 Ko.
 */

export type PdfTable = {
  title?: string;
  head: string[];
  rows: string[][];
  /** Ligne de total, en gras, séparée par un trait. */
  foot?: string[];
  align?: ("l" | "r" | "c")[];
  /** Largeurs relatives des colonnes (défaut : parts égales). */
  widths?: number[];
};

export type ReportPdfOptions = {
  filename: string;
  clinicName: string;
  address?: string;
  phone?: string;
  email?: string;
  /** Logo en data URL (PNG ou JPEG), tel que configuré dans les paramètres. */
  logo?: string;
  title: string;
  periodLabel: string;
  summary?: { label: string; value: string }[];
  tables: PdfTable[];
  note?: string;
  /** Paysage pour les tableaux détaillés à nombreuses colonnes. */
  landscape?: boolean;
};

// --- Encodage WinAnsi (CP1252) -------------------------------------------
const WINANSI_SPECIAL: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87,
  "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e,
  "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97,
  "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

function toWinAnsi(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 63;
    if (code >= 32 && code <= 126) out.push(code);
    else if (code >= 160 && code <= 255) out.push(code);
    else if (WINANSI_SPECIAL[ch] !== undefined) out.push(WINANSI_SPECIAL[ch]!);
    else if (ch === "\u202f" || ch === "\u00a0") out.push(32);
    else out.push(63); // « ? » pour tout caractère hors WinAnsi
  }
  return out;
}

/** Chaîne PDF littérale, échappée, octets > 127 en octal. */
function pdfString(text: string): string {
  let s = "(";
  for (const b of toWinAnsi(text)) {
    if (b === 40 || b === 41 || b === 92) s += "\\" + String.fromCharCode(b);
    else if (b > 126) s += "\\" + b.toString(8).padStart(3, "0");
    else s += String.fromCharCode(b);
  }
  return s + ")";
}

// Largeurs Helvetica / Helvetica-Bold (unités AFM, codes WinAnsi 32 à 255),
// extraites des fichiers AFM Adobe — servent à aligner les montants.
const W_HELVETICA = [278,278,355,556,556,889,667,222,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,222,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,278,556,278,222,556,333,1000,556,556,333,1000,667,333,1000,278,611,278,278,222,222,333,333,350,556,1000,333,1000,500,333,944,278,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const W_HELVETICA_BOLD = [278,333,474,556,556,889,722,278,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,278,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,278,556,278,278,556,500,1000,556,556,333,1000,667,333,1000,278,611,278,278,278,278,500,500,350,556,1000,333,1000,556,333,944,278,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];

function textWidth(text: string, size: number, bold: boolean): number {
  const table = bold ? W_HELVETICA_BOLD : W_HELVETICA;
  let units = 0;
  for (const b of toWinAnsi(text)) units += table[b - 32] ?? 556;
  return (units / 1000) * size;
}

/** Tronque avec « … » pour tenir dans la largeur donnée. */
function fit(text: string, maxWidth: number, size: number, bold: boolean): string {
  if (textWidth(text, size, bold) <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && textWidth(t + "…", size, bold) > maxWidth) t = t.slice(0, -1);
  return t + "…";
}

// --- Mise en page ---------------------------------------------------------
const MARGIN = 42;
const NAVY = "0.11 0.16 0.32";
const GOLD = "0.60 0.42 0.07";
const GREY = "0.40 0.40 0.40";
const LIGHT = "0.95 0.94 0.90";
const LINE = "0.87 0.87 0.87";

type LogoImage = { jpeg: Uint8Array; width: number; height: number };

/** Convertit le logo (PNG/JPEG) en JPEG aplati sur blanc, pour DCTDecode. */
async function logoToJpeg(dataUrl: string): Promise<LogoImage | null> {
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("logo illisible"));
      img.src = dataUrl;
    });
    const scale = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return null;
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: w, height: h };
  } catch {
    return null; // Un logo illisible ne doit jamais bloquer le rapport.
  }
}

class ReportBuilder {
  pages: string[] = [];
  private ops: string[] = [];
  private y = 0;
  private pageW: number;
  private pageH: number;
  private contentW: number;
  constructor(private opts: ReportPdfOptions, private logo: LogoImage | null) {
    this.pageW = opts.landscape ? 841.89 : 595.28; // A4
    this.pageH = opts.landscape ? 595.28 : 841.89;
    this.contentW = this.pageW - MARGIN * 2;
  }

  private text(x: number, y: number, str: string, size: number, bold = false, color = "0 0 0") {
    this.ops.push(`${color} rg BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td ${pdfString(str)} Tj ET`);
  }
  private textRight(rightX: number, y: number, str: string, size: number, bold = false, color = "0 0 0") {
    this.text(rightX - textWidth(str, size, bold), y, str, size, bold, color);
  }
  private line(x1: number, y: number, x2: number, color = LINE, width = 0.7) {
    this.ops.push(`${color} RG ${width} w ${x1.toFixed(1)} ${y.toFixed(1)} m ${x2.toFixed(1)} ${y.toFixed(1)} l S`);
  }
  private rect(x: number, y: number, w: number, h: number, color: string) {
    this.ops.push(`${color} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  }

  /** Ouvre la première page, avec l'en-tête au logo de la clinique. */
  start() { this.newPage(true); }

  private newPage(first = false) {
    if (!first) this.pages.push(this.ops.join("\n"));
    this.ops = [];
    this.y = this.pageH - MARGIN;
    if (first) this.header();
  }

  private header() {
    const o = this.opts;
    let textX = MARGIN;
    if (this.logo) {
      const maxH = 52;
      const scale = Math.min(maxH / this.logo.height, 120 / this.logo.width);
      const w = this.logo.width * scale;
      const h = this.logo.height * scale;
      this.ops.push(`q ${w.toFixed(1)} 0 0 ${h.toFixed(1)} ${MARGIN} ${(this.y - h).toFixed(1)} cm /Im1 Do Q`);
      textX = MARGIN + w + 14;
    }
    this.text(textX, this.y - 16, fit(o.clinicName, this.pageW - MARGIN - textX - 150, 17, true), 17, true, NAVY);
    let ly = this.y - 30;
    if (o.address) { this.text(textX, ly, o.address, 9.5, false, GREY); ly -= 12; }
    const contact = [o.phone, o.email].filter(Boolean).join(" · ");
    if (contact) { this.text(textX, ly, contact, 9.5, false, GREY); ly -= 12; }
    this.textRight(this.pageW - MARGIN, this.y - 12, "RAPPORT FINANCIER", 9, true, GOLD);
    this.textRight(this.pageW - MARGIN, this.y - 27, o.title, 12.5, true, NAVY);
    this.textRight(this.pageW - MARGIN, this.y - 41, o.periodLabel, 9.5, false, GREY);
    this.y -= 62;
    this.line(MARGIN, this.y, this.pageW - MARGIN, NAVY, 1.6);
    this.y -= 22;
  }

  private ensure(space: number) {
    if (this.y - space < MARGIN + 26) this.newPage();
  }

  summary(items: { label: string; value: string }[]) {
    for (const item of items) {
      this.ensure(18);
      this.text(MARGIN, this.y, item.label, 10.5);
      this.textRight(this.pageW - MARGIN, this.y, item.value, 10.5, true);
      this.y -= 8;
      this.line(MARGIN, this.y, this.pageW - MARGIN);
      this.y -= 13;
    }
    this.y -= 6;
  }

  table(t: PdfTable) {
    const cols = t.head.length;
    const weights = t.widths && t.widths.length === cols ? t.widths : Array(cols).fill(1);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const colW = weights.map((w) => (w / totalWeight) * this.contentW);
    const colX: number[] = [];
    let x = MARGIN;
    for (const w of colW) { colX.push(x); x += w; }
    const align = t.align ?? t.head.map(() => "l" as const);
    const rowH = 16;

    const drawRow = (cells: string[], bold: boolean, header = false) => {
      if (header) this.rect(MARGIN, this.y - 4, this.contentW, rowH, LIGHT);
      cells.forEach((cell, i) => {
        const maxW = colW[i]! - 10;
        const str = fit(cell ?? "", maxW, 9.5, bold);
        if (align[i] === "r") this.textRight(colX[i]! + colW[i]! - 5, this.y, str, 9.5, bold);
        else if (align[i] === "c") this.text(colX[i]! + (colW[i]! - textWidth(str, 9.5, bold)) / 2, this.y, str, 9.5, bold);
        else this.text(colX[i]! + 5, this.y, str, 9.5, bold);
      });
      this.y -= 5;
      this.line(MARGIN, this.y, this.pageW - MARGIN, header ? NAVY : LINE, header ? 1 : 0.6);
      this.y -= rowH - 5;
    };

    if (t.title) {
      this.ensure(44);
      this.text(MARGIN, this.y, t.title, 12, true, NAVY);
      this.y -= 18;
    }
    this.ensure(rowH * 2);
    drawRow(t.head, true, true);
    if (t.rows.length === 0) {
      this.text(MARGIN + 5, this.y, "Aucune donnée sur la période.", 9.5, false, GREY);
      this.y -= rowH;
    }
    for (const row of t.rows) {
      if (this.y - rowH < MARGIN + 26) {
        this.newPage();
        drawRow(t.head, true, true);
      }
      drawRow(row, false);
    }
    if (t.foot) {
      this.ensure(rowH);
      drawRow(t.foot, true);
    }
    this.y -= 12;
  }

  note(text: string) {
    // Découpe simple en lignes tenant dans la largeur du contenu.
    const words = text.split(/\s+/);
    let line = "";
    const lines: string[] = [];
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, 8.5, false) > this.contentW && line) { lines.push(line); line = word; }
      else line = candidate;
    }
    if (line) lines.push(line);
    for (const l of lines) {
      this.ensure(13);
      this.text(MARGIN, this.y, l, 8.5, false, GREY);
      this.y -= 12;
    }
  }

  build(): Uint8Array {
    this.pages.push(this.ops.join("\n"));
    const total = this.pages.length;
    const withFooters = this.pages.map((content, i) => {
      const footer =
        `${GREY} rg BT /F1 8 Tf ${MARGIN} 30 Td ${pdfString("Orion Santé · ORIONEXA — montants en francs CFA (FCFA)")} Tj ET\n` +
        `${GREY} rg BT /F1 8 Tf ${(this.pageW - MARGIN - textWidth(`Page ${i + 1} / ${total}`, 8, false)).toFixed(1)} 30 Td ${pdfString(`Page ${i + 1} / ${total}`)} Tj ET`;
      return `${content}\n${footer}`;
    });
    return assemblePdf(withFooters, this.logo, this.pageW, this.pageH);
  }
}

function assemblePdf(pageContents: string[], logo: LogoImage | null, pageW: number, pageH: number): Uint8Array {
  const enc = new TextEncoder();
  const objects: (string | Uint8Array)[] = [];
  // 1 catalogue, 2 pages, 3 police normale, 4 police grasse, 5 logo (si présent)
  const logoObj = logo ? 5 : 0;
  const firstPageObj = logo ? 6 : 5;
  const pageObj = (i: number) => firstPageObj + i * 2;
  const contentObj = (i: number) => firstPageObj + i * 2 + 1;
  const resources = `<< /Font << /F1 3 0 R /F2 4 0 R >>${logo ? ` /XObject << /Im1 ${logoObj} 0 R >>` : ""} >>`;

  objects[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objects[2] = `<< /Type /Pages /Kids [${pageContents.map((_, i) => `${pageObj(i)} 0 R`).join(" ")}] /Count ${pageContents.length} >>`;
  objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objects[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;
  if (logo) {
    const head = enc.encode(
      `<< /Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.jpeg.length} >>\nstream\n`,
    );
    const tail = enc.encode("\nendstream");
    const body = new Uint8Array(head.length + logo.jpeg.length + tail.length);
    body.set(head, 0);
    body.set(logo.jpeg, head.length);
    body.set(tail, head.length + logo.jpeg.length);
    objects[logoObj] = body;
  }
  pageContents.forEach((content, i) => {
    objects[pageObj(i)] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
      `/Resources ${resources} /Contents ${contentObj(i)} 0 R >>`;
    objects[contentObj(i)] = `<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`;
  });

  const chunks: Uint8Array[] = [];
  let length = 0;
  const push = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === "string" ? enc.encode(chunk) : chunk;
    chunks.push(bytes);
    length += bytes.length;
  };
  push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const offsets: number[] = [];
  for (let n = 1; n < objects.length; n++) {
    if (!objects[n]) continue;
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    push(objects[n]!);
    push("\nendobj\n");
  }
  const xrefAt = length;
  const count = objects.length;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) {
    xref += `${String(offsets[n] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  push(xref);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let pos = 0;
  for (const chunk of chunks) { out.set(chunk, pos); pos += chunk.length; }
  return out;
}

/** Génère le rapport PDF et déclenche son téléchargement. */
export async function downloadReportPdf(opts: ReportPdfOptions): Promise<void> {
  const logo = opts.logo ? await logoToJpeg(opts.logo) : null;
  const builder = new ReportBuilder(opts, logo);
  builder.start();
  if (opts.summary?.length) builder.summary(opts.summary);
  for (const t of opts.tables) builder.table(t);
  if (opts.note) builder.note(opts.note);
  const bytes = builder.build();
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = opts.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
