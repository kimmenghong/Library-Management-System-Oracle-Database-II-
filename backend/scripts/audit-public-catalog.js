// Read-only audit: never guesses or replaces bibliographic information.
const db = require('../db');
const oracle = require('oracledb');
const fs = require('node:fs');
const path = require('node:path');
const { addLocalCover } = require('../utils/bookCovers');
const KNOWN_ISBN_RECORDS = new Map([
  [1006, { isbn: '9780553418026', title: 'The Martian', author: 'Andy Weir' }],
  [1010, { isbn: '9780547928227', title: 'The Hobbit', author: 'J.R.R. Tolkien' }],
  [1022, { isbn: '9781681739687', title: 'Deep Learning Systems: Algorithms, Compilers, and Processors for Large-Scale Production', author: 'Andres Rodriguez' }],
  [1023, { isbn: '9780262039246', title: 'Reinforcement Learning: An Introduction', author: 'Richard S. Sutton and Andrew G. Barto' }],
  [1025, { isbn: '9780134685991', title: 'Effective Java, Third Edition', author: 'Joshua Bloch' }],
]);
const KNOWN_COVER_MISMATCHES = new Map([
  [1001, 'An unused local image is Russian-language; the Admin API currently selects an external ISBN cover for this record. Verify the active external cover before relying on it.'],
]);
function validIsbn(value) {
  const isbn = String(value || '').replace(/[-\s]/g, '');
  if (/^\d{13}$/.test(isbn)) return [...isbn].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  if (/^\d{9}[\dX]$/i.test(isbn)) return [...isbn].reduce((sum, digit, i) => sum + (digit.toUpperCase() === 'X' ? 10 : Number(digit)) * (10 - i), 0) % 11 === 0;
  return false;
}
(async () => {
  let connection;
  try {
    await db.initialize();
    connection = await db.getConnection();
    const result = await connection.execute(`select b.book_id, b.title, b.isbn, a.author_name, c.category_name,
      (select max(image_url) keep (dense_rank last order by image_id) from BOOK_IMAGES i where i.book_id=b.book_id) image_url
      from BOOKS b left join AUTHORS a on a.author_id=b.author_id left join CATEGORIES c on c.category_id=b.category_id order by b.book_id`, [], { outFormat: oracle.OUT_FORMAT_OBJECT });
    const unassigned = await connection.execute(`select a.author_id, a.author_name
      from AUTHORS a left join BOOKS b on b.author_id=a.author_id
      group by a.author_id, a.author_name having count(b.book_id)=0 order by a.author_id`, [], { outFormat: oracle.OUT_FORMAT_OBJECT });
    const flags = result.rows.flatMap(book => {
      const issues = [];
      if (!validIsbn(book.ISBN)) issues.push('ISBN format/checksum requires correction');
      if (!book.AUTHOR_NAME) issues.push('Author assignment missing');
      if (!book.CATEGORY_NAME) issues.push('Category assignment missing');
      if (/database|engineering|cloud/i.test(book.TITLE) && /fantasy/i.test(book.CATEGORY_NAME)) issues.push('Technical title assigned to Fantasy; verify author, category, and ISBN against publisher records');
      const known = KNOWN_ISBN_RECORDS.get(Number(book.BOOK_ID));
      if (known && (String(book.ISBN).replace(/[-\s]/g, '') !== known.isbn
          || book.TITLE !== known.title || book.AUTHOR_NAME !== known.author)) {
        issues.push(`Catalog fields differ from ISBN-verified edition: ${known.title} by ${known.author} (ISBN ${known.isbn}); administrator review required`);
      }
      const coverMismatch = KNOWN_COVER_MISMATCHES.get(Number(book.BOOK_ID));
      if (coverMismatch) issues.push(coverMismatch);
      const servedBundledCover = Boolean(addLocalCover({ BOOK_ID: book.BOOK_ID }).LOCAL_COVER_URL);
      if (book.IMAGE_URL && book.IMAGE_URL.startsWith('/uploads/')) {
        const name = book.IMAGE_URL.slice('/uploads/'.length);
        if (path.basename(name) !== name || !fs.existsSync(path.join(__dirname, '../uploads', name))) issues.push('Uploaded cover path missing or invalid');
      } else if (book.IMAGE_URL && !servedBundledCover) {
        issues.push('External cover: verify image identity and availability');
      } else if (!book.IMAGE_URL && !servedBundledCover) {
        issues.push('Cover missing; title/author fallback will display');
      }
      return issues.length ? [{ book_id: book.BOOK_ID, title: book.TITLE, author: book.AUTHOR_NAME, category: book.CATEGORY_NAME, issues }] : [];
    });
    const report = {
      generated_at: new Date().toISOString(),
      connected_schema: 'ADVANCED_LIBRARY_MANAGEMENT',
      total_titles: result.rows.length,
      unassigned_authors: unassigned.rows,
      flagged_records: flags,
      manual_review: 'No catalog rows were changed. Review flagged records in Admin before making edits or deletions.',
    };
    const output = JSON.stringify(report, null, 2);
    if (process.argv.includes('--write-report')) {
      fs.writeFileSync(path.join(__dirname, '../../PUBLIC_CATALOG_AUDIT.txt'), `${output}\n`);
    }
    console.log(output);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
  finally { if (connection) await connection.close(); try { await oracle.getPool().close(0); } catch {} }
})();
