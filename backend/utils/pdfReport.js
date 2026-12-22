const PAGE_WIDTH = 842;
const PAGE_HEIGHT = 595;
const MARGIN = 36;
const ROW_HEIGHT = 22;
const HEADER_HEIGHT = 26;
const TABLE_TOP = 154;
const TABLE_BOTTOM = 54;
const SYSTEM_NAME = 'Library Management System';

function createPdfReport({ title, columns, rows }) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const pages = buildPages({ title, columns, rows: safeRows });
  const objects = [];

  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  const pageRefs = pages.map((_, index) => `${3 + index * 2} 0 R`).join(' ');
  objects.push(`<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>`);

  pages.forEach((content, index) => {
    const pageObjectId = 3 + index * 2;
    const contentObjectId = pageObjectId + 1;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> /F2 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> >> >> /Contents ${contentObjectId} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(content, 'utf8')} >>\nstream\n${content}\nendstream`);
  });

  return Buffer.from(writePdf(objects), 'utf8');
}

function buildPages({ title, columns, rows }) {
  const tableStartY = PAGE_HEIGHT - TABLE_TOP;
  const rowsPerPage = Math.max(1, Math.floor((tableStartY - TABLE_BOTTOM - HEADER_HEIGHT) / ROW_HEIGHT));
  const totalPages = Math.max(1, Math.ceil(rows.length / rowsPerPage));
  const pages = [];

  for (let pageIndex = 0; pageIndex < totalPages; pageIndex += 1) {
    const pageRows = rows.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage);
    pages.push(buildPageContent({
      title,
      columns,
      rows: pageRows,
      pageNumber: pageIndex + 1,
      totalPages,
      totalRecords: rows.length,
    }));
  }

  return pages;
}

function buildPageContent({ title, columns, rows, pageNumber, totalPages, totalRecords }) {
  const commands = [];
  const generatedAt = new Date().toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  commands.push('q');
  commands.push('0.12 0.28 0.75 rg');
  commands.push(`0 ${PAGE_HEIGHT - 68} ${PAGE_WIDTH} 68 re f`);
  commands.push('Q');
  drawText(commands, SYSTEM_NAME, MARGIN, PAGE_HEIGHT - 38, 18, 'F2', '1 1 1');
  drawText(commands, title, MARGIN, PAGE_HEIGHT - 86, 18, 'F2', '0.07 0.10 0.17');
  drawText(commands, `Generated date: ${generatedAt}`, MARGIN, PAGE_HEIGHT - 108, 10, 'F1', '0.40 0.45 0.50');
  drawText(commands, `Total records: ${totalRecords}`, PAGE_WIDTH - 190, PAGE_HEIGHT - 108, 10, 'F2', '0.07 0.10 0.17');

  drawTable(commands, columns, rows);
  drawText(commands, `Page ${pageNumber} of ${totalPages}`, PAGE_WIDTH - 94, 30, 9, 'F1', '0.40 0.45 0.50');

  return commands.join('\n');
}

function drawTable(commands, columns, rows) {
  const tableWidth = PAGE_WIDTH - MARGIN * 2;
  const columnWidths = getColumnWidths(columns, tableWidth);
  let x = MARGIN;
  let y = PAGE_HEIGHT - TABLE_TOP;

  commands.push('q');
  commands.push('0.94 0.96 1 rg');
  commands.push(`${MARGIN} ${y - 4} ${tableWidth} ${HEADER_HEIGHT} re f`);
  commands.push('Q');

  columns.forEach((column, index) => {
    drawText(commands, column.label, x + 6, y + 5, 8.5, 'F2', '0.07 0.10 0.17');
    drawCellBorder(commands, x, y - 4, columnWidths[index], HEADER_HEIGHT);
    x += columnWidths[index];
  });

  y -= ROW_HEIGHT;
  rows.forEach((row, rowIndex) => {
    x = MARGIN;
    if (rowIndex % 2 === 1) {
      commands.push('q');
      commands.push('0.98 0.99 1 rg');
      commands.push(`${MARGIN} ${y - 4} ${tableWidth} ${ROW_HEIGHT} re f`);
      commands.push('Q');
    }

    columns.forEach((column, index) => {
      const width = columnWidths[index];
      drawText(commands, formatCell(row[column.key], column), x + 6, y + 4, 8, 'F1', '0.12 0.15 0.20', width - 12);
      drawCellBorder(commands, x, y - 4, width, ROW_HEIGHT);
      x += width;
    });
    y -= ROW_HEIGHT;
  });

  if (!rows.length) {
    drawText(commands, 'No records available', MARGIN + 8, y + 4, 10, 'F1', '0.40 0.45 0.50');
  }
}

function getColumnWidths(columns, tableWidth) {
  const totalWeight = columns.reduce((sum, column) => sum + (column.width || 1), 0);
  return columns.map(column => (tableWidth * (column.width || 1)) / totalWeight);
}

function drawCellBorder(commands, x, y, width, height) {
  commands.push('q');
  commands.push('0.82 0.86 0.92 RG');
  commands.push('0.5 w');
  commands.push(`${x} ${y} ${width} ${height} re S`);
  commands.push('Q');
}

function drawText(commands, text, x, y, size, font = 'F1', color = '0 0 0', maxWidth = null) {
  const printable = maxWidth ? truncateText(text, maxWidth, size) : String(text);
  commands.push('BT');
  commands.push(`/${font} ${size} Tf`);
  commands.push(`${color} rg`);
  commands.push(`${x} ${y} Td`);
  commands.push(`(${escapePdfText(printable)}) Tj`);
  commands.push('ET');
}

function truncateText(value, maxWidth, size) {
  const text = String(value ?? '');
  const maxChars = Math.max(4, Math.floor(maxWidth / (size * 0.5)));
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 3)}...`;
}

function formatCell(value, column = {}) {
  if (value === null || value === undefined) return '';
  if (isBarcodeColumn(column)) return formatBarcode(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const parsedDate = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? new Date(value) : null;
  if (parsedDate && !Number.isNaN(parsedDate.getTime())) return parsedDate.toLocaleDateString();
  return value;
}

function isBarcodeColumn(column = {}) {
  return String(`${column.key || ''} ${column.label || ''}`).toLowerCase().includes('barcode');
}

function formatBarcode(value = '') {
  return String(value).replace(/^(COPY|BOOK)-/i, '');
}

function escapePdfText(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r?\n/g, ' ');
}

function writePdf(objects) {
  let pdf = '%PDF-1.4\n';
  const offsets = [0];

  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  offsets.slice(1).forEach(offset => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return pdf;
}

module.exports = {
  createPdfReport,
};
