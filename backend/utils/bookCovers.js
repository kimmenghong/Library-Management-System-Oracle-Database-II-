const fs = require('node:fs');
const path = require('node:path');

const VERIFIED_BUNDLED_COVER_IDS = new Set([
  1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012,
  1013, 1014, 1015, 1016, 1017, 1018, 1019, 1020, 1021, 1022, 1023,
]);
const UNAVAILABLE_SEEDED_COVERS = new Map([
  [1006, 'https://covers.openlibrary.org/b/isbn/9780553418026-L.jpg'],
  [1010, 'https://covers.openlibrary.org/b/isbn/9780547928227-L.jpg'],
]);
const UPLOADS_DIRECTORY = path.join(__dirname, '..', 'uploads');

function addLocalCover(book) {
  const unavailableCover = UNAVAILABLE_SEEDED_COVERS.get(Number(book.BOOK_ID ?? book.book_id));
  if (book.IMAGE_URL && book.IMAGE_URL === unavailableCover) book.IMAGE_URL = null;

  const bookId = Number(book.BOOK_ID ?? book.book_id);
  if (VERIFIED_BUNDLED_COVER_IDS.has(bookId)) {
    const filename = `cover_${bookId}.jpg`;
    if (fs.existsSync(path.join(UPLOADS_DIRECTORY, filename))) {
      book.LOCAL_COVER_URL = `/uploads/${filename}`;
    }
  }

  return book;
}

function addLocalCovers(books) {
  return books.map(addLocalCover);
}

module.exports = { addLocalCover, addLocalCovers };
