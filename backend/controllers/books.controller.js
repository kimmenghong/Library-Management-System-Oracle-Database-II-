const db = require('../db');
const oracledb = require('oracledb');
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');
const { logActivity } = require('../utils/activityLogger');
const { addLocalCover, addLocalCovers } = require('../utils/bookCovers');

function normalizeBarcodeValue(value = '') {
  return String(value || '').trim().toUpperCase().replace(/^(COPY|BOOK)-/, '');
}

exports.getBooks = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const search = String(req.query.search || '').trim().toLowerCase();
    const categoryId = Number(req.query.category_id) || null;
    const authorId = Number(req.query.author_id) || null;
    const status = String(req.query.status || 'ALL').trim();
    const condition = String(req.query.condition || 'ALL').trim();
    const page = parseInt(req.query.page, 10);
    const limit = parseInt(req.query.limit, 10);

    const whereClauses = [];
    const binds = {};

    if (search) {
      whereClauses.push(
        `(lower(v.title) like :search or lower(v.isbn) like :search or lower(v.barcode) like :search or lower(v.author_name) like :search or lower(v.category_name) like :search or exists (select 1 from BOOK_ITEMS bi where bi.book_id = v.book_id and lower(bi.item_barcode) like :search))`
      );
      binds.search = `%${search}%`;
    }

    if (categoryId) {
      whereClauses.push(`v.category_id = :categoryId`);
      binds.categoryId = categoryId;
    }

    if (authorId) {
      whereClauses.push(`v.author_id = :authorId`);
      binds.authorId = authorId;
    }

    if (status && status !== 'ALL') {
      if (status === 'Available') {
        whereClauses.push(`v.status = 'Available' and v.available_qty > 0`);
      } else if (status === 'Unavailable') {
        whereClauses.push(`(v.status = 'Unavailable' or v.available_qty <= 0)`);
      } else {
        whereClauses.push(`v.status = :status`);
        binds.status = status;
      }
    }

    if (condition && condition !== 'ALL') {
      whereClauses.push(
        `exists (select 1 from BOOK_ITEMS bi where bi.book_id = v.book_id and bi.book_condition = :condition)`
      );
      binds.condition = condition;
    }

    const whereSql = whereClauses.length ? `where ${whereClauses.join(' and ')}` : '';

    if (page && limit) {
      const offset = (Math.max(1, page) - 1) * limit;
      const countRes = await connection.execute(
        `select count(*) as total_count from VW_BOOK_LIST v ${whereSql}`,
        binds,
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      const total = Number(countRes.rows[0]?.TOTAL_COUNT || 0);

      const dataBinds = { ...binds, offset, limit };
      const dataRes = await connection.execute(
        `select v.*,
                (select image_url
                 from (select image_url from BOOK_IMAGES bi where bi.book_id = v.book_id order by bi.image_id desc)
                 where rownum = 1) as image_url
         from VW_BOOK_LIST v
         join BOOKS b on b.book_id = v.book_id
         ${whereSql}
         order by case when v.status = 'Archived' then 1 else 0 end,
                  b.created_at desc, v.book_id desc
         offset :offset rows fetch next :limit rows only`,
        dataBinds,
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );

      return res.json({
        data: addLocalCovers(dataRes.rows),
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit) || 1,
        },
      });
    }

    // Default unpaginated query (for backward compatibility)
    const result = await connection.execute(
      `select v.*,
              (select image_url
               from (select image_url from BOOK_IMAGES bi where bi.book_id = v.book_id order by bi.image_id desc)
               where rownum = 1) as image_url
       from VW_BOOK_LIST v
       join BOOKS b on b.book_id = v.book_id
       ${whereSql}
       order by case when v.status = 'Archived' then 1 else 0 end,
                b.created_at desc, v.book_id desc`,
      binds,
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(addLocalCovers(result.rows));
  } catch (err) {
    console.error('Error in getBooks:', err);
    res.status(500).json({ message: 'Failed to load books', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getBookById = async (req, res) => {
  const id = Number(req.params.id);
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select v.*,
              (select image_url
               from (select image_url from BOOK_IMAGES bi where bi.book_id = v.book_id order by bi.image_id desc)
               where rownum = 1) as image_url
       from VW_BOOK_LIST v
       where book_id = :id`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!result.rows.length) return res.status(404).json({ message: 'Book not found' });
    res.json(addLocalCover(result.rows[0]));
  } catch (err) {
    res.status(500).json({ message: 'Failed to get book' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.createBook = async (req, res) => {
  const { isbn, title, author_id, category_id, publisher, publish_year, price, total_qty, shelf_location, description } = req.body;
  const cleanIsbn = String(isbn || '').trim();
  const cleanTitle = String(title || '').trim();
  const positiveInteger = value => Number.isInteger(Number(value)) && Number(value) > 0;
  const optionalNumberIsValid = value => value == null || value === '' || Number.isFinite(Number(value));

  if (!cleanIsbn || cleanIsbn.length > 20) return res.status(400).json({ message: 'ISBN is required and must be 20 characters or fewer.' });
  if (!cleanTitle || cleanTitle.length > 300) return res.status(400).json({ message: 'Title is required and must be 300 characters or fewer.' });
  if (!positiveInteger(author_id)) return res.status(400).json({ message: 'Select a valid author.' });
  if (!positiveInteger(category_id)) return res.status(400).json({ message: 'Select a valid category.' });
  if (!positiveInteger(total_qty)) return res.status(400).json({ message: 'Initial copies must be a positive whole number.' });
  if (!optionalNumberIsValid(publish_year) || (publish_year != null && publish_year !== '' && (Number(publish_year) < 1500 || Number(publish_year) > 2099 || !Number.isInteger(Number(publish_year))))) {
    return res.status(400).json({ message: 'Publication year must be a whole number from 1500 to 2099.' });
  }
  if (!optionalNumberIsValid(price) || (price != null && price !== '' && Number(price) < 0)) return res.status(400).json({ message: 'Price must be zero or greater.' });
  if (publisher != null && String(publisher).length > 200) return res.status(400).json({ message: 'Publisher must be 200 characters or fewer.' });
  if (shelf_location != null && String(shelf_location).length > 100) return res.status(400).json({ message: 'Shelf location must be 100 characters or fewer.' });
  if (description != null && (typeof description !== 'string' || description.length > 4000)) return res.status(400).json({ message: 'Description must be text of 4000 characters or fewer' });
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `begin
         PKG_LIBRARY_SYSTEM.P_ADD_BOOK(
           :isbn,
           :title,
           :author_id,
           :category_id,
           :publisher,
           :publish_year,
           :price,
           :total_qty,
           :shelf_location
         );
       end;`,
      { isbn, title, author_id, category_id, publisher, publish_year, price, total_qty, shelf_location }
    );
    const result = await connection.execute(
      `select book_id from BOOKS where isbn = :isbn`,
      { isbn },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const bookId = result.rows[0]?.BOOK_ID;
    await connection.execute('update BOOKS set description = :description where book_id = :id', { description: description?.trim() || null, id: bookId });
    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'BOOK_CREATE',
      targetEntity: 'Book',
      targetId: bookId,
      details: `Created new book "${title}" (ISBN: ${isbn}, Copies: ${total_qty})`,
      ipAddress: req.ip,
    });

    res.status(201).json({ message: 'Book added successfully', book_id: bookId });
  } catch (err) {
    console.error(err);
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(500).json({ message: 'Failed to add book', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.uploadBookImage = async (req, res) => {
  const bookId = Number(req.params.id);
  if (!req.file) return res.status(400).json({ message: 'No image uploaded' });

  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(req.file.mimetype)) {
    try { fs.unlinkSync(req.file.path); } catch (e) {}
    return res.status(400).json({ message: 'Invalid image type. Allowed: JPEG, PNG, WebP.' });
  }
  const maxSize = 5 * 1024 * 1024;
  if (req.file.size > maxSize) {
    try { fs.unlinkSync(req.file.path); } catch (e) {}
    return res.status(400).json({ message: 'Image too large (max 5MB)' });
  }

  const uploadsDir = path.join(__dirname, '..', 'uploads');
  const filename = req.file.filename;
  const originalPath = path.join(uploadsDir, filename);
  const thumbFilename = 'thumb_' + filename;
  const thumbPath = path.join(uploadsDir, thumbFilename);

  try {
    await sharp(originalPath).rotate().resize(200, 300, { fit: 'contain', background: '#f1f5f9' }).jpeg().toFile(thumbPath);
  } catch (err) {
    try { fs.unlinkSync(originalPath); } catch {}
    return res.status(400).json({ message: 'The uploaded file is not a readable cover image.' });
  }

  const imageUrl = '/uploads/' + filename;
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `insert into BOOK_IMAGES(image_id, book_id, image_url)
       values(seq_book_images.nextval, :book_id, :image_url)`,
      { book_id: bookId, image_url: imageUrl }
    );
    await connection.commit();
    res.json({ message: 'Image uploaded successfully', image_url: imageUrl, thumbnail_url: '/uploads/' + thumbFilename });
  } catch (err) {
    console.error(err);
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(500).json({ message: 'Failed to save image', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.updateBook = async (req, res) => {
  const id = Number(req.params.id);
  const { isbn, title, author_id, category_id, publisher, publish_year, price, total_qty, available_qty, shelf_location, status, description } = req.body;
  let connection;
  try {
    connection = await db.getConnection();
    const current = await connection.execute(
      `select isbn, title, author_id, category_id, publisher, publish_year, price, total_qty, available_qty, shelf_location, status, description from BOOKS where book_id = :id`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!current.rows.length) {
      return res.status(404).json({ message: 'Book not found' });
    }

    if (description != null && (typeof description !== 'string' || description.length > 4000)) return res.status(400).json({ message: 'Description must be text of 4000 characters or fewer' });
    const cur = current.rows[0];
    const newIsbn = isbn || cur.ISBN;
    const newTitle = title || cur.TITLE;
    const newAuthorId = author_id || cur.AUTHOR_ID;
    const newCategoryId = category_id || cur.CATEGORY_ID;
    const newPublisher = publisher || cur.PUBLISHER;
    const newYear = publish_year ?? cur.PUBLISH_YEAR;
    const newPrice = price ?? cur.PRICE;
    const newTotalQty = total_qty ?? cur.TOTAL_QTY;
    const newShelf = shelf_location || cur.SHELF_LOCATION;
    const newStatus = status || cur.STATUS;

    let newAvailableQty = available_qty;
    if (newAvailableQty === undefined || newAvailableQty === null) {
      const diff = newTotalQty - cur.TOTAL_QTY;
      newAvailableQty = Math.max(0, cur.AVAILABLE_QTY + diff);
    }

    await connection.execute(
      `update BOOKS
       set isbn = :newIsbn,
           title = :newTitle,
           author_id = :newAuthorId,
           category_id = :newCategoryId,
           publisher = :newPublisher,
           publish_year = :newYear,
           price = :newPrice,
           total_qty = :newTotalQty,
           available_qty = :newAvailableQty,
           shelf_location = :newShelf,
           status = :newStatus,
           description = :newDescription
       where book_id = :id`,
      {
        newIsbn,
        newTitle,
        newAuthorId,
        newCategoryId,
        newPublisher,
        newYear,
        newPrice,
        newTotalQty,
        newAvailableQty,
        newShelf,
        newStatus,
        newDescription: description === undefined ? cur.DESCRIPTION : (description?.trim() || null),
        id
      }
    );
    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'BOOK_UPDATE',
      targetEntity: 'Book',
      targetId: id,
      details: `Updated book details for #${id} ("${newTitle}")`,
      ipAddress: req.ip,
    });

    const updatedRes = await connection.execute(
      `select v.*,
              (select image_url
               from (select image_url from BOOK_IMAGES bi where bi.book_id = v.book_id order by bi.image_id desc)
               where rownum = 1) as image_url
       from VW_BOOK_LIST v where book_id = :id`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    res.json({
      message: 'Book updated successfully',
      book: addLocalCover(updatedRes.rows[0])
    });
  } catch (err) {
    console.error('Update book error:', err);
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(400).json({ message: 'Failed to update book', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.deleteBook = async (req, res) => {
  const id = Number(req.params.id);
  let connection;
  try {
    connection = await db.getConnection();

    // Safety checks: Active loans or active reservations
    const activeLoans = await connection.execute(
      `select count(*) as cnt
       from BORROW_RECORDS br
       join BOOK_ITEMS bi on br.item_id = bi.item_id
       where bi.book_id = :id and br.status in ('Borrowed', 'Overdue')`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(activeLoans.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({
        message: 'Cannot delete book: Copies of this book are currently borrowed by members. Books with borrowing history cannot be deleted.'
      });
    }

    const activeReservations = await connection.execute(
      `select count(*) as cnt
       from RESERVATIONS
       where book_id = :id and status in ('Pending', 'Approved')`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(activeReservations.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({
        message: 'Cannot delete book: There are active reservation requests for this book.'
      });
    }

    // Returned loans remain part of the permanent borrowing history.
    const historicalLoans = await connection.execute(
      `select count(*) as cnt
       from BORROW_RECORDS br
       join BOOK_ITEMS bi on br.item_id = bi.item_id
       where bi.book_id = :id`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(historicalLoans.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({
        message: 'Cannot delete book: This book has borrowing history, including returned loans.'
      });
    }

    await connection.execute(`delete from BOOK_IMAGES where book_id = :id`, { id });
    await connection.execute(`delete from BOOK_ITEMS where book_id = :id`, { id });
    await connection.execute(`delete from BOOKS where book_id = :id`, { id });
    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'BOOK_DELETE',
      targetEntity: 'Book',
      targetId: id,
      details: `Deleted book #${id}`,
      ipAddress: req.ip,
    });

    res.json({ message: 'Book deleted successfully' });
  } catch (err) {
    console.error(err);
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(500).json({ message: 'Failed to delete book', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Physical Copy Management (BOOK_ITEMS)
 */
exports.getBookCopies = async (req, res) => {
  const bookId = Number(req.params.id);
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select item_id, book_id, item_barcode, item_status,
              nvl(shelf_location, '-') as shelf_location,
              nvl(book_condition, 'Good') as book_condition,
              created_at
       from BOOK_ITEMS
       where book_id = :bookId
       order by item_id asc`,
      { bookId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load book copies', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.addBookCopy = async (req, res) => {
  const bookId = Number(req.params.id);
  const { shelf_location, book_condition } = req.body;
  let connection;
  try {
    connection = await db.getConnection();
    const seqRes = await connection.execute(`select seq_book_items.nextval as id from dual`, [], { outFormat: oracledb.OUT_FORMAT_OBJECT });
    const itemId = Number(seqRes.rows[0].ID);
    const barcode = String(itemId).padStart(6, '0');

    await connection.execute(
      `insert into BOOK_ITEMS(item_id, book_id, item_barcode, item_status, shelf_location, book_condition, created_at)
       values(:itemId, :bookId, :barcode, 'Available', :shelfLocation, :bookCondition, sysdate)`,
      {
        itemId,
        bookId,
        barcode,
        shelfLocation: shelf_location || null,
        bookCondition: book_condition || 'New',
      }
    );

    // Update BOOKS total_qty and available_qty
    await connection.execute(
      `update BOOKS
       set total_qty = total_qty + 1,
           available_qty = available_qty + 1
       where book_id = :bookId`,
      { bookId }
    );
    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'BOOK_COPY_ADD',
      targetEntity: 'BookItem',
      targetId: itemId,
      details: `Added new physical copy #${itemId} (Barcode: ${barcode}) to Book #${bookId}`,
      ipAddress: req.ip,
    });

    res.status(201).json({
      message: 'New book copy added successfully',
      copy: { item_id: itemId, book_id: bookId, item_barcode: barcode, item_status: 'Available', book_condition: book_condition || 'New' },
    });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(400).json({ message: 'Failed to add book copy', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.updateBookCopy = async (req, res) => {
  const itemId = Number(req.params.itemId);
  const { shelf_location, book_condition, item_status } = req.body;
  let connection;
  try {
    connection = await db.getConnection();
    const curRes = await connection.execute(
      `select item_id, book_id, item_status, book_condition from BOOK_ITEMS where item_id = :itemId`,
      { itemId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!curRes.rows.length) {
      return res.status(404).json({ message: 'Copy not found' });
    }
    const cur = curRes.rows[0];

    const newStatus = item_status || cur.ITEM_STATUS;
    const newCond = book_condition || cur.BOOK_CONDITION;

    await connection.execute(
      `update BOOK_ITEMS
       set shelf_location = nvl(:shelfLocation, shelf_location),
           book_condition = :newCond,
           item_status = :newStatus
       where item_id = :itemId`,
      {
        itemId,
        shelfLocation: shelf_location || null,
        newCond,
        newStatus,
      }
    );

    // Adjust available_qty on BOOKS if status changed to/from Available
    if (cur.ITEM_STATUS === 'Available' && newStatus !== 'Available') {
      await connection.execute(
        `update BOOKS set available_qty = greatest(available_qty - 1, 0) where book_id = :bookId`,
        { bookId: cur.BOOK_ID }
      );
    } else if (cur.ITEM_STATUS !== 'Available' && newStatus === 'Available') {
      await connection.execute(
        `update BOOKS set available_qty = least(available_qty + 1, total_qty) where book_id = :bookId`,
        { bookId: cur.BOOK_ID }
      );
    }

    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'BOOK_COPY_UPDATE',
      targetEntity: 'BookItem',
      targetId: itemId,
      details: `Updated copy #${itemId} status to ${newStatus}, condition: ${newCond}`,
      ipAddress: req.ip,
    });

    res.json({ message: 'Copy updated successfully' });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(400).json({ message: 'Failed to update copy', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.deleteBookCopy = async (req, res) => {
  const itemId = Number(req.params.itemId);
  let connection;
  try {
    connection = await db.getConnection();
    const curRes = await connection.execute(
      `select item_id, book_id, item_status from BOOK_ITEMS where item_id = :itemId`,
      { itemId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!curRes.rows.length) return res.status(404).json({ message: 'Copy not found' });
    const cur = curRes.rows[0];

    if (cur.ITEM_STATUS === 'Borrowed' || cur.ITEM_STATUS === 'Reserved') {
      return res.status(400).json({ message: `Cannot delete copy while it is ${cur.ITEM_STATUS}.` });
    }

    // Check if borrow history exists
    const historyRes = await connection.execute(
      `select count(*) as cnt from BORROW_RECORDS where item_id = :itemId`,
      { itemId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(historyRes.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({ message: 'Cannot delete copy: This copy has borrowing history, including returned loans.' });
    }

    await connection.execute(`delete from BOOK_ITEMS where item_id = :itemId`, { itemId });
    await connection.execute(
      `update BOOKS
       set total_qty = greatest(total_qty - 1, 0),
           available_qty = case when :status = 'Available' then greatest(available_qty - 1, 0) else available_qty end
       where book_id = :bookId`,
      { status: cur.ITEM_STATUS, bookId: cur.BOOK_ID }
    );
    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'BOOK_COPY_DELETE',
      targetEntity: 'BookItem',
      targetId: itemId,
      details: `Deleted book copy #${itemId}`,
      ipAddress: req.ip,
    });

    res.json({ message: 'Book copy removed successfully' });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(400).json({ message: 'Failed to delete book copy', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.searchBooks = async (req, res) => {
  const keyword = `%${req.params.keyword}%`;
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select v.*,
              (select image_url
               from (select image_url from BOOK_IMAGES bi where bi.book_id = v.book_id order by bi.image_id desc)
               where rownum = 1) as image_url
       from VW_BOOK_LIST v
       where lower(title) like lower(:keyword)
          or lower(author_name) like lower(:keyword)
          or lower(category_name) like lower(:keyword)
          or lower(isbn) like lower(:keyword)
          or lower(barcode) like lower(:keyword)
          or exists (
            select 1
            from BOOK_ITEMS bc
            where bc.book_id = v.book_id
              and lower(bc.item_barcode) like lower(:keyword)
          )`,
      { keyword },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(addLocalCovers(result.rows));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Search failed' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getBookByBarcode = async (req, res) => {
  const barcode = normalizeBarcodeValue(req.params.barcode);
  const legacyBookBarcode = `BOOK-${barcode}`;
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select b.book_id, b.title, b.isbn, b.barcode, b.available_qty, b.total_qty, a.author_name, c.category_name, b.shelf_location, b.status
       from BOOKS b join AUTHORS a on b.author_id = a.author_id join CATEGORIES c on b.category_id = c.category_id
       where upper(b.barcode) in (:barcode, :legacyBookBarcode)`,
      { barcode, legacyBookBarcode },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!result.rows.length) return res.status(404).json({ message: 'Book barcode not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to lookup barcode' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};
