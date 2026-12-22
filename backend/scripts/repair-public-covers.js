// Visually checked existing covers; excluded 1001 (different language), 1006/1010 (placeholders).
const verifiedIds = [1002,1003,1004,1005,1007,1008,1009,1011,1012,1013,1014,1015,1016,1017,1018,1019,1020,1021];
const db = require('../db');
const oracle = require('oracledb');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
 let c;
 try {
  await db.initialize(); c = await db.getConnection();
  for (const id of verifiedIds) {
   const cover = `/uploads/cover_${id}.jpg`;
   if (!fs.existsSync(path.join(__dirname, '../uploads', `cover_${id}.jpg`))) continue;
   const result = await c.execute(`select b.isbn, i.image_id, i.image_url from BOOKS b join BOOK_IMAGES i on i.book_id=b.book_id
    where b.book_id=:id and i.image_id=(select max(image_id) from BOOK_IMAGES where book_id=:id)`, {id}, {outFormat:oracle.OUT_FORMAT_OBJECT});
   const row = result.rows[0];
   if (!row || row.IMAGE_URL !== `https://covers.openlibrary.org/b/isbn/${row.ISBN.replace(/[-\s]/g,'')}-L.jpg`) continue;
   await c.execute('update BOOK_IMAGES set image_url=:cover where image_id=:imageId', {cover,imageId:row.IMAGE_ID});
   console.log(`Repaired book ${id}: ${cover}`);
  }
  await c.commit();
 } catch(e) { if(c) await c.rollback(); console.error(e.message); process.exitCode=1; }
 finally {if(c) await c.close();try{await oracle.getPool().close(0);}catch{}}
})();
