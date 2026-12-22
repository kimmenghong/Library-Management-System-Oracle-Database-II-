const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const db = require('./db');
const catalog = require('./controllers/catalog.controller');

test('public cards prefer saved uploads and include title and author in missing-cover fallback', () => {
 const context = vm.createContext({ URL, URLSearchParams, window: { location: { origin: 'http://localhost:4000' } }, document: { addEventListener() {} } });
 vm.runInContext(fs.readFileSync(require.resolve('../frontend/js/public-catalog.js'), 'utf8'), context);
 const card = vm.runInContext(`publicBookCard({BOOK_ID:1004,TITLE:'A <Title>',AUTHOR_NAME:'An Author',IMAGE_URL:'/uploads/new-cover',local_cover_url:'/uploads/cover_1004.jpg'})`, context);
 assert.match(card, /src="\/uploads\/new-cover"/);
 const fallback = vm.runInContext(`publicBookCard({BOOK_ID:1,TITLE:'A <Title>',AUTHOR_NAME:'An Author'})`, context);
 assert.match(fallback, /A &lt;Title&gt;/);
 assert.match(fallback, /<span class="fallback-cover-author">An Author<\/span>/);
 assert.equal(vm.runInContext(`categoryIcon('Science Fiction')`, context), 'fa-rocket');
 assert.equal(vm.runInContext(`categoryIcon('Artificial Intelligence')`, context), 'fa-brain');
});

test('known seeded publisher placeholders fall back while newer uploads remain visible', async () => {
 const original = db.getConnection;
 let image = 'https://covers.openlibrary.org/b/isbn/9780553418026-L.jpg';
 db.getConnection = async () => ({execute:async()=>({rows:[{BOOK_ID:1006,IMAGE_URL:image}]}),close:async()=>{}});
 try {
  const response = {json(body){this.body=body;},status(){return this;}};
  await catalog.getPublicBookById({params:{id:'1006'}}, response);
  assert.equal(response.body.IMAGE_URL, null);
  assert.equal(response.body.LOCAL_COVER_URL, '/uploads/cover_1006.jpg');
  image = '/uploads/admin-updated-cover';
  await catalog.getPublicBookById({params:{id:'1006'}}, response);
  assert.equal(response.body.IMAGE_URL, image);
 } finally {db.getConnection=original;}
});

test('corrected book records resolve to their verified local cover files', async () => {
 const original = db.getConnection;
 const rows = new Map([
  [1006, { BOOK_ID: 1006, IMAGE_URL: '/uploads/cover_1006.jpg' }],
  [1010, { BOOK_ID: 1010, IMAGE_URL: '/uploads/cover_1010.jpg' }],
  [1022, { BOOK_ID: 1022, IMAGE_URL: '/uploads/cover_1022.jpg' }],
  [1023, { BOOK_ID: 1023, IMAGE_URL: '/uploads/cover_1023.jpg' }],
 ]);
 db.getConnection = async () => ({
  execute: async (_sql, binds) => ({ rows: [rows.get(binds.id)] }),
  close: async () => {},
 });
 try {
  for (const id of [1006, 1010, 1022, 1023]) {
   const response = { json(body) { this.body = body; }, status() { return this; } };
   await catalog.getPublicBookById({ params: { id: String(id) } }, response);
   assert.equal(response.body.IMAGE_URL, `/uploads/cover_${id}.jpg`);
   assert.equal(response.body.LOCAL_COVER_URL, `/uploads/cover_${id}.jpg`);
   assert.equal(fs.existsSync(require('node:path').join(__dirname, 'uploads', `cover_${id}.jpg`)), true);
  }
 } finally { db.getConnection = original; }
});
