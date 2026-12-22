const db = require('../db');
const oracledb = require('oracledb');

function normalizeBarcodeValue(value = '') {
  return String(value || '').trim().toUpperCase().replace(/^(COPY|BOOK)-/, '');
}

function barcodeHasPermission(req, permission) {
  return String(req.user?.role || '').trim().toLowerCase() === 'admin'
    || Number(req.userPermissions?.[permission]) === 1;
}

exports.getBookByBarcode = async (req, res) => {
  const lookupValue = String(req.params.barcode || '').trim().toUpperCase();
  const numericBarcode = normalizeBarcodeValue(lookupValue);
  const legacyCopyBarcode = `COPY-${numericBarcode}`;
  const legacyBookBarcode = `BOOK-${numericBarcode}`;
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select bc.item_id,
              bc.item_barcode,
              bc.item_status,
              nvl(bc.book_condition, 'Good') as book_condition,
              nvl(bc.shelf_location, b.shelf_location) as shelf_location,
              b.book_id,
              b.title,
              b.isbn,
              b.barcode as book_barcode,
              a.author_name,
              c.category_name,
              b.available_qty,
              b.total_qty,
              b.status,
              (select max(bi.image_url) keep (dense_rank last order by bi.image_id)
               from BOOK_IMAGES bi where bi.book_id = b.book_id) as image_url
       from BOOK_ITEMS bc
       join BOOKS b on bc.book_id = b.book_id
       join AUTHORS a on b.author_id = a.author_id
       join CATEGORIES c on b.category_id = c.category_id
       where upper(bc.item_barcode) in (:numericBarcode, :legacyCopyBarcode)
          or upper(b.barcode) in (:numericBarcode, :legacyBookBarcode)
          or upper(b.isbn) = :lookupValue
       order by case when upper(bc.item_barcode) = :numericBarcode then 1
                     when upper(bc.item_barcode) = :legacyCopyBarcode then 2
                     else 3
                end,
                bc.item_id
       fetch first 1 rows only`,
      { numericBarcode, legacyCopyBarcode, legacyBookBarcode, lookupValue },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    if (!result.rows.length) {
      return res.status(404).json({ message: 'No book found for this barcode or ISBN.' });
    }

    const item = result.rows[0];

    // If copy is Borrowed, fetch active borrowing details
    let borrowInfo = null;
    if (barcodeHasPermission(req, 'RETURN_BOOK')
        && (item.ITEM_STATUS === 'Borrowed' || item.ITEM_STATUS === 'Overdue')) {
      const borrowRes = await connection.execute(
        `select br.borrow_id, m.member_code, m.full_name as member_name, m.phone as member_phone,
                br.borrow_date, br.due_date, br.status,
                greatest(trunc(sysdate) - trunc(br.due_date), 0) as late_days
         from BORROW_RECORDS br
         join MEMBERS m on br.member_id = m.member_id
         where br.item_id = :itemId and br.status in ('Borrowed', 'Overdue')
         order by br.borrow_date desc
         fetch first 1 rows only`,
        { itemId: item.ITEM_ID },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      if (borrowRes.rows.length) {
        borrowInfo = borrowRes.rows[0];
      }
    }

    // If copy is Reserved, fetch reservation details
    let reservationInfo = null;
    if (barcodeHasPermission(req, 'VIEW_RESERVATIONS') && item.ITEM_STATUS === 'Reserved') {
      const resRes = await connection.execute(
        `select r.reservation_id, m.member_code, m.full_name as member_name,
                r.reservation_date, r.expiration_date, r.status
         from RESERVATIONS r
         join MEMBERS m on r.member_id = m.member_id
         where r.item_id = :itemId and r.status in ('Pending', 'Approved')
         order by r.reservation_date desc
         fetch first 1 rows only`,
        { itemId: item.ITEM_ID },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      if (resRes.rows.length) {
        reservationInfo = resRes.rows[0];
      }
    }

    res.json({
      ...item,
      borrow_info: borrowInfo,
      reservation_info: reservationInfo,
    });
  } catch (err) {
    console.error('Barcode lookup error:', err);
    res.status(500).json({ message: 'Barcode lookup failed', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.scanBarcode = async (req, res) => {
  const { barcode, action_type, note } = req.body;
  const normalizedBarcode = normalizeBarcodeValue(barcode);
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `begin PKG_LIBRARY_SYSTEM.P_LOG_BARCODE(:barcode, :action_type, :note); end;`,
      { barcode: normalizedBarcode, action_type: action_type || 'Scan', note: note || null }
    );
    await connection.commit();
    res.json({ message: 'Barcode scanned and logged successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to log barcode' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getLogs = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select log_id, barcode_value, action_type, action_date, note from BARCODE_LOGS order by action_date desc fetch first 50 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load barcode logs' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};
