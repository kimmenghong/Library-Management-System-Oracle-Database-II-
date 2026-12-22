const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const sharp = require('sharp');
const db = require('./db');
const oracledb = require('oracledb');

function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    client.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return downloadFile(res.headers.location, destPath).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
        return reject(new Error('Status code: ' + res.statusCode));
      }
      const file = fs.createWriteStream(destPath);
      res.pipe(file);
      file.on('finish', () => {
        file.close(() => resolve(true));
      });
    }).on('error', (err) => {
      reject(err);
    });
  });
}

async function seedRealCovers() {
  let conn;
  try {
    conn = await db.getConnection();
    const result = await conn.execute(
      `select book_id, isbn, title from BOOKS order by book_id`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    const uploadsDir = path.join(__dirname, 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    for (const b of result.rows) {
      const cleanIsbn = String(b.ISBN || '').replace(/[^0-9X]/gi, '');
      if (!cleanIsbn) continue;

      const filename = `cover_${b.BOOK_ID}.jpg`;
      const thumbFilename = `thumb_cover_${b.BOOK_ID}.jpg`;
      const destPath = path.join(uploadsDir, filename);
      const thumbPath = path.join(uploadsDir, thumbFilename);

      const dbUrl = `/uploads/${filename}`;

      // Check if image is already seeded for this book
      const checkImg = await conn.execute(
        `select image_id from BOOK_IMAGES where book_id = :book_id and image_url = :image_url`,
        { book_id: b.BOOK_ID, image_url: dbUrl },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );

      if (!fs.existsSync(destPath) || !checkImg.rows.length) {
        const googleUrl = `https://books.google.com/books/content?vid=ISBN${cleanIsbn}&printsec=frontcover&img=1&zoom=1`;
        try {
          console.log(`Downloading cover for [Book #${b.BOOK_ID}] ${b.TITLE}...`);
          await downloadFile(googleUrl, destPath);
          await sharp(destPath).resize(200, 300, { fit: 'contain', background: '#f1f5f9' }).toFile(thumbPath);

          if (!checkImg.rows.length) {
            await conn.execute(
              `insert into BOOK_IMAGES(image_id, book_id, image_url) values(seq_book_images.nextval, :book_id, :image_url)`,
              { book_id: b.BOOK_ID, image_url: dbUrl }
            );
          }
          console.log(`Successfully saved local cover for Book #${b.BOOK_ID}: ${dbUrl}`);
        } catch (err) {
          console.error(`Failed to download cover for Book #${b.BOOK_ID}:`, err.message);
        }
      }
    }

    await conn.commit();
    console.log('Real book cover seeding check completed.');
  } catch (err) {
    console.error('Seeding covers failed:', err.message);
  } finally {
    if (conn) {
      try { await conn.close(); } catch (e) {}
    }
  }
}

if (require.main === module) {
  db.initialize().then(() => seedRealCovers()).then(() => process.exit(0)).catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { seedRealCovers };
