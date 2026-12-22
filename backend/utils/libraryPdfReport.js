const PAGE_WIDTH = 842;
const PAGE_HEIGHT = 595;
const MARGIN = 30;
const TABLE_HEADER_HEIGHT = 22;
const FONT_SIZE = 6.2;
const LINE_HEIGHT = 8.2;
const FOOTER_Y = 25;

function createLibraryPdfReport({ libraryName, title, columns, rows, summary = {} }) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const widths = getColumnWidths(columns, PAGE_WIDTH - MARGIN * 2);
  const laidOut = safeRows.map(row => layoutRow(row, columns, widths));
  const pages = paginate(laidOut);
  const contents = pages.map((pageRows, index) => buildPage({
    libraryName: libraryName || 'Advanced University Library', title, columns, widths,
    rows: pageRows, summary, pageNumber: index + 1, totalPages: pages.length, totalRows: safeRows.length,
  }));
  return buildPdf(contents);
}

function paginate(rows) {
  const firstY = 405;
  const nextY = 405;
  const bottom = FOOTER_Y + 12;
  const pages = [[]];
  let y = firstY;
  for (const row of rows) {
    if (y - row.height < bottom) {
      pages.push([]);
      y = nextY;
    }
    pages[pages.length - 1].push(row);
    y -= row.height;
  }
  return pages;
}

function buildPage({ libraryName, title, columns, widths, rows, summary, pageNumber, totalPages, totalRows }) {
  const commands = [];
  commands.push('q'); commands.push('0.07 0.16 0.29 rg'); commands.push(`0 ${PAGE_HEIGHT - 60} ${PAGE_WIDTH} 60 re f`); commands.push('Q');
  text(commands, libraryName, MARGIN, PAGE_HEIGHT - 28, 15, 'F2', '1 1 1', 460);
  text(commands, 'LIBRARY REPORT', PAGE_WIDTH - 138, PAGE_HEIGHT - 28, 8, 'F2', '0.72 0.83 0.96');
  text(commands, title, MARGIN, PAGE_HEIGHT - 88, 16, 'F2', '0.07 0.16 0.29', PAGE_WIDTH - 2 * MARGIN);
  const generatedAt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Phnom_Penh', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date());
  text(commands, `Generated: ${generatedAt} (Cambodia time)`, MARGIN, PAGE_HEIGHT - 107, 8, 'F1', '0.37 0.42 0.49');
  text(commands, `Records: ${totalRows}`, PAGE_WIDTH - 110, PAGE_HEIGHT - 107, 8, 'F2', '0.07 0.16 0.29');

  const summaryItems = Object.entries(summary);
  const cardGap = 7;
  const cardWidth = (PAGE_WIDTH - MARGIN * 2 - cardGap * Math.max(0, summaryItems.length - 1)) / Math.max(summaryItems.length, 1);
  summaryItems.forEach(([label, value], index) => {
    const x = MARGIN + index * (cardWidth + cardGap);
    commands.push('q'); commands.push('0.94 0.96 0.99 rg'); commands.push(`${x} 438 ${cardWidth} 30 re f`); commands.push('Q');
    text(commands, label, x + 6, 457, 6.2, 'F1', '0.37 0.42 0.49', cardWidth - 12);
    text(commands, String(value ?? 0), x + 6, 445, 9, 'F2', '0.07 0.16 0.29', cardWidth - 12);
  });

  const tableTop = 425;
  drawTableHeader(commands, columns, widths, tableTop);
  let y = tableTop - TABLE_HEADER_HEIGHT;
  rows.forEach((row, rowIndex) => {
    const rowHeight = row.height;
    if (rowIndex % 2 === 1) {
      commands.push('q'); commands.push('0.97 0.98 1 rg'); commands.push(`${MARGIN} ${y - rowHeight + 3} ${PAGE_WIDTH - MARGIN * 2} ${rowHeight} re f`); commands.push('Q');
    }
    let x = MARGIN;
    columns.forEach((column, index) => {
      const cellLines = row.cells[index];
      cellLines.forEach((line, lineIndex) => text(commands, line, x + 4, y - 8 - lineIndex * LINE_HEIGHT, FONT_SIZE, 'F1', '0.12 0.16 0.22', widths[index] - 8));
      border(commands, x, y - rowHeight + 3, widths[index], rowHeight);
      x += widths[index];
    });
    y -= rowHeight;
  });
  if (!rows.length) text(commands, 'No records are currently registered.', MARGIN + 8, tableTop - 38, 9, 'F1', '0.37 0.42 0.49');
  commands.push('q'); commands.push('0.82 0.86 0.92 RG'); commands.push('0.5 w'); commands.push(`${MARGIN} ${FOOTER_Y + 12} ${PAGE_WIDTH - MARGIN * 2} 0 m ${PAGE_WIDTH - MARGIN} ${FOOTER_Y + 12} l S`); commands.push('Q');
  text(commands, 'Advanced University Library · Official administrative report', MARGIN, FOOTER_Y, 7, 'F1', '0.42 0.47 0.54');
  text(commands, `Page ${pageNumber} of ${totalPages}`, PAGE_WIDTH - 95, FOOTER_Y, 7, 'F1', '0.42 0.47 0.54');
  return commands.join('\n');
}

function drawTableHeader(commands, columns, widths, top) {
  let x = MARGIN;
  commands.push('q'); commands.push('0.07 0.16 0.29 rg'); commands.push(`${MARGIN} ${top - TABLE_HEADER_HEIGHT + 3} ${PAGE_WIDTH - MARGIN * 2} ${TABLE_HEADER_HEIGHT} re f`); commands.push('Q');
  columns.forEach((column, index) => {
    text(commands, column.label, x + 4, top - 13, 6.3, 'F2', '1 1 1', widths[index] - 8);
    border(commands, x, top - TABLE_HEADER_HEIGHT + 3, widths[index], TABLE_HEADER_HEIGHT);
    x += widths[index];
  });
}

function layoutRow(row, columns, widths) {
  const cells = columns.map((column, index) => wrap(String(row[column.key] ?? ''), Math.max(5, Math.floor((widths[index] - 8) / (FONT_SIZE * 0.51)))));
  const lineCount = Math.max(1, ...cells.map(cell => cell.length));
  return { cells, height: Math.max(19, lineCount * LINE_HEIGHT + 8) };
}

function wrap(value, maxChars) {
  const clean = printable(value);
  const words = clean.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (word.length > maxChars) {
      if (line) { lines.push(line); line = ''; }
      for (let offset = 0; offset < word.length; offset += maxChars) lines.push(word.slice(offset, offset + maxChars));
      continue;
    }
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars) { lines.push(line); line = word; } else line = next;
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

function getColumnWidths(columns, tableWidth) {
  const total = columns.reduce((sum, column) => sum + (column.width || 1), 0);
  return columns.map(column => tableWidth * (column.width || 1) / total);
}

function drawLogo(commands, x, y) {
  commands.push('q'); commands.push('0.16 0.38 0.68 rg'); commands.push(`${x} ${y - 3} 27 27 re f`); commands.push('Q');
  commands.push('q'); commands.push('1 1 1 rg');
  commands.push(`${x + 5} ${y + 4} m ${x + 12} ${y + 7} l ${x + 13.5} ${y + 4} l ${x + 13.5} ${y - 8} l ${x + 5} ${y - 6} l h f`);
  commands.push(`${x + 14.5} ${y + 4} m ${x + 21} ${y + 7} l ${x + 22} ${y + 4} l ${x + 22} ${y - 6} l ${x + 14.5} ${y - 8} l h f`);
  commands.push('Q');
}

function border(commands, x, y, width, height) {
  commands.push('q'); commands.push('0.84 0.88 0.93 RG'); commands.push('0.4 w'); commands.push(`${x} ${y} ${width} ${height} re S`); commands.push('Q');
}

function text(commands, value, x, y, size, font, color, maxWidth) {
  const clean = printable(value);
  const maxChars = maxWidth ? Math.max(1, Math.floor(maxWidth / (size * 0.51))) : clean.length;
  const display = clean.length > maxChars ? clean.slice(0, maxChars) : clean;
  commands.push(`BT /${font} ${size} Tf ${color} rg ${x} ${y} Td (${escapePdf(display)}) Tj ET`);
}

function printable(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f-\uffff]/g, ch => {
    const code = ch.charCodeAt(0);
    return code >= 160 && code <= 255 ? ch : '?';
  });
}

function escapePdf(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/\r?\n/g, ' ');
}

function buildPdf(contents) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
  const refs = contents.map((_, index) => `${3 + index * 2} 0 R`).join(' ');
  objects.push(`<< /Type /Pages /Kids [${refs}] /Count ${contents.length} >>`);
  contents.forEach((content, index) => {
    const page = 3 + index * 2;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> /F2 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> >> >> /Contents ${page + 1} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(content, 'utf8')} >>\nstream\n${content}\nendstream`);
  });
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(pdf, 'utf8')); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

module.exports = { createLibraryPdfReport };
