const assert = require('node:assert/strict');
const test = require('node:test');
const { createPdfReport } = require('./utils/pdfReport');

test('PDF report output contains a valid header and paginates long result sets', () => {
  const rows = Array.from({ length: 17 }, (_, index) => ({
    BOOK_ID: index + 1,
    TITLE: `Title ${index + 1}`,
  }));
  const pdf = createPdfReport({
    title: 'Book Stock Report',
    columns: [
      { key: 'BOOK_ID', label: 'ID' },
      { key: 'TITLE', label: 'Book Title' },
    ],
    rows,
  });
  const output = pdf.toString('utf8');

  assert.ok(output.startsWith('%PDF-1.4'));
  assert.match(output, /\/Count 2/);
  assert.match(output, /Page 1 of 2/);
  assert.match(output, /Page 2 of 2/);
  assert.match(output, /Title 17/);
});
