const db = require('../db');
const oracledb = require('oracledb');
const { addLocalCover, addLocalCovers } = require('../utils/bookCovers');
const { DEFAULT_WEEKLY_HOURS, normalizeSchedule, getCambodiaDateTime, getPublicOpeningStatus } = require('../utils/openingHours');

const PUBLIC_BOOK_FIELDS = `
  select v.book_id,
         v.isbn,
         v.title,
         v.author_id,
         v.author_name,
         v.category_id,
         v.category_name,
         v.publisher,
         v.publish_year,
         v.total_qty,
         v.available_qty,
         v.shelf_location,
         b.created_at,
         b.description,
         case
           when v.status = 'Available' and v.available_qty > 0 then 'Available'
           else 'Unavailable'
         end as availability,
         (select image_url
          from (select image_url
                from BOOK_IMAGES bi
                where bi.book_id = v.book_id
                order by bi.image_id desc)
          where rownum = 1) as image_url
  from VW_BOOK_LIST v
  join BOOKS b on b.book_id = v.book_id
`;

const SORT_OPTIONS = {
  title: 'v.title asc, v.book_id asc',
  title_desc: 'v.title desc, v.book_id desc',
  newest: 'b.created_at desc, v.book_id desc',
};

function parseInteger(value, defaultValue, min, max) {
  if (value === undefined || value === null || value === '') return defaultValue;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function parseOptionalId(value) {
  if (value === undefined || value === null || value === '') return null;
  return parseInteger(value, null, 1, Number.MAX_SAFE_INTEGER);
}

function buildBookFilters(query) {
  const search = String(query.search || '').trim();
  if (search.length > 100) return { error: 'Search must be 100 characters or fewer' };

  const categoryId = parseOptionalId(query.category_id);
  const authorId = parseOptionalId(query.author_id);
  const excludeId = parseOptionalId(query.exclude_id);
  if (
    (query.category_id && categoryId === null) ||
    (query.author_id && authorId === null) ||
    (query.exclude_id && excludeId === null)
  ) {
    return { error: 'Category, author, and excluded book IDs must be positive integers' };
  }

  const availability = String(query.availability || '').toLowerCase();
  if (availability && !['available', 'unavailable'].includes(availability)) {
    return { error: 'Availability must be available or unavailable' };
  }

  const sort = String(query.sort || 'title').toLowerCase();
  if (!Object.hasOwn(SORT_OPTIONS, sort)) return { error: 'Unsupported sort order' };

  const conditions = ["v.status <> 'Archived'"];
  const binds = {};
  if (search) {
    conditions.push(`(lower(v.title) like :search
      or lower(v.isbn) like :search
      or lower(v.author_name) like :search
      or lower(v.category_name) like :search)`);
    binds.search = `%${search.toLowerCase()}%`;
  }
  if (query.category_id) {
    conditions.push('v.category_id = :categoryId');
    binds.categoryId = categoryId;
  }
  if (query.author_id) {
    conditions.push('v.author_id = :authorId');
    binds.authorId = authorId;
  }
  if (query.exclude_id) {
    conditions.push('v.book_id <> :excludeId');
    binds.excludeId = excludeId;
  }
  if (availability === 'available') {
    conditions.push("v.status = 'Available' and v.available_qty > 0");
  } else if (availability === 'unavailable') {
    conditions.push("(v.status <> 'Available' or v.available_qty <= 0)");
  }

  return {
    conditions,
    binds,
    orderBy: SORT_OPTIONS[sort],
  };
}

async function closeConnection(connection, context) {
  if (!connection) return;
  try {
    await connection.close();
  } catch (err) {
    console.error(`Failed to close ${context} connection:`, err);
  }
}

function respondWithDatabaseError(res, message, context, err) {
  console.error(`Error ${context}:`, err);
  res.status(500).json({ message });
}

exports.getPublicBooks = async (req, res) => {
  const page = parseInteger(req.query.page, 1, 1, 1000000);
  const limit = parseInteger(req.query.limit, 12, 1, 48);
  if (page === null || limit === null) {
    return res.status(400).json({ message: 'Page and limit must be valid positive integers' });
  }

  const filters = buildBookFilters(req.query);
  if (filters.error) return res.status(400).json({ message: filters.error });
  const offset = (page - 1) * limit;
  let connection;
  try {
    connection = await db.getConnection();
    const countResult = await connection.execute(
      `select count(*) as total_count
       from VW_BOOK_LIST v
       where ${filters.conditions.join(' and ')}`,
      filters.binds,
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const total = Number(countResult.rows[0]?.TOTAL_COUNT || 0);
    const result = await connection.execute(
      `${PUBLIC_BOOK_FIELDS}
       where ${filters.conditions.join(' and ')}
       order by ${filters.orderBy}
       offset :offset rows fetch next :limit rows only`,
      { ...filters.binds, offset, limit },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    res.json({
      data: addLocalCovers(result.rows),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 },
    });
  } catch (err) {
    respondWithDatabaseError(res, 'Failed to load the public catalog', 'fetching public catalog', err);
  } finally {
    await closeConnection(connection, 'public catalog');
  }
};

exports.getPublicBookById = async (req, res) => {
  const id = parseInteger(req.params.id, null, 1, Number.MAX_SAFE_INTEGER);
  if (id === null) return res.status(400).json({ message: 'Valid book ID required' });

  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `${PUBLIC_BOOK_FIELDS}
       where v.book_id = :id
         and v.status <> 'Archived'`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!result.rows.length) return res.status(404).json({ message: 'Book not found' });
    res.json(addLocalCover(result.rows[0]));
  } catch (err) {
    respondWithDatabaseError(res, 'Failed to load book details', 'fetching public book details', err);
  } finally {
    await closeConnection(connection, 'public book');
  }
};

exports.getPublicCategories = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select c.category_id,
              c.category_name,
              count(b.book_id) as title_count
       from CATEGORIES c
       left join BOOKS b
         on b.category_id = c.category_id
        and b.status <> 'Archived'
       group by c.category_id, c.category_name
       order by c.category_name`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json({ data: result.rows });
  } catch (err) {
    respondWithDatabaseError(res, 'Failed to load book categories', 'fetching public categories', err);
  } finally {
    await closeConnection(connection, 'public category');
  }
};

exports.getPublicAuthors = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select a.author_id,
              a.author_name
       from AUTHORS a
       where exists (
         select 1
         from BOOKS b
         where b.author_id = a.author_id
           and b.status <> 'Archived'
       )
       order by a.author_name`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json({ data: result.rows });
  } catch (err) {
    respondWithDatabaseError(res, 'Failed to load book authors', 'fetching public authors', err);
  } finally {
    await closeConnection(connection, 'public author');
  }
};

exports.getPublicStats = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select
         (select count(*) from BOOKS where status <> 'Archived') as total_titles,
         (select nvl(sum(available_qty), 0) from BOOKS where status <> 'Archived') as available_copies,
         (select count(*)
          from CATEGORIES c
          where exists (
            select 1 from BOOKS b
            where b.category_id = c.category_id
              and b.status <> 'Archived'
          )) as category_count
       from dual`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows[0] || { TOTAL_TITLES: 0, AVAILABLE_COPIES: 0, CATEGORY_COUNT: 0 });
  } catch (err) {
    respondWithDatabaseError(res, 'Failed to load library statistics', 'fetching public statistics', err);
  } finally {
    await closeConnection(connection, 'public statistics');
  }
};

exports.getNewArrivals = async (req, res) => {
  const limit = parseInteger(req.query.limit, 8, 1, 12);
  if (limit === null) return res.status(400).json({ message: 'Limit must be between 1 and 12' });

  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `${PUBLIC_BOOK_FIELDS}
       where v.status <> 'Archived'
       order by b.created_at desc, v.book_id desc
       offset 0 rows fetch next :limit rows only`,
      { limit },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json({ data: addLocalCovers(result.rows) });
  } catch (err) {
    respondWithDatabaseError(res, 'Failed to load new arrivals', 'fetching public arrivals', err);
  } finally {
    await closeConnection(connection, 'public arrivals');
  }
};

exports.getPopularBooks = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select v.book_id,
              v.title,
              v.isbn,
              v.author_name,
              v.category_name,
              v.borrow_count,
              v.total_qty,
              v.available_qty,
              case
                when b.status = 'Available' and v.available_qty > 0 then 'Available'
                else 'Unavailable'
              end as availability,
              (select image_url
               from (select image_url
                     from BOOK_IMAGES bi
                     where bi.book_id = v.book_id
                     order by bi.image_id desc)
               where rownum = 1) as image_url
       from VW_TOP_BORROWED_BOOKS v
       join BOOKS b on b.book_id = v.book_id
       where v.borrow_count > 0
         and b.status <> 'Archived'
       order by v.borrow_count desc, v.title
       offset 0 rows fetch next 5 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json({ data: addLocalCovers(result.rows) });
  } catch (err) {
    respondWithDatabaseError(res, 'Failed to load popular books', 'fetching popular books', err);
  } finally {
    await closeConnection(connection, 'popular books');
  }
};

exports.getPublicLibraryInfo = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select setting_key, setting_text
       from LIBRARY_SETTINGS
       where setting_key in (
         'LIBRARY_NAME', 'LIBRARY_EMAIL', 'LIBRARY_PHONE', 'LIBRARY_ADDRESS',
         'LIBRARY_OPENING_HOURS', 'LIBRARY_LOCATION_URL'
       )`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    const info = {};
    for (const row of result.rows) {
      const value = String(row.SETTING_TEXT || '').trim();
      info[row.SETTING_KEY] = value || null;
    }

    res.json({
      name: info.LIBRARY_NAME || null,
      email: info.LIBRARY_EMAIL || null,
      phone: info.LIBRARY_PHONE || null,
      address: info.LIBRARY_ADDRESS || null,
      opening_hours: info.LIBRARY_OPENING_HOURS || null,
      location_url: info.LIBRARY_LOCATION_URL || null,
    });
  } catch (err) {
    respondWithDatabaseError(res, 'Failed to load library information', 'fetching public library information', err);
  } finally {
    await closeConnection(connection, 'public library information');
  }
};

exports.getPublicLibraryHours = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select setting_text from LIBRARY_SETTINGS where setting_key = 'LIBRARY_WEEKLY_HOURS'`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const localDate = getCambodiaDateTime().date;
    const holidayResult = await connection.execute(
      `select holiday_name, to_char(holiday_date, 'YYYY-MM-DD') as holiday_date, description, holiday_status
       from LIBRARY_HOLIDAYS
       where holiday_date >= to_date(:localDate, 'YYYY-MM-DD')
         and holiday_status = 'Active'
       order by holiday_date, holiday_name`,
      { localDate },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const upcomingHolidays = holidayResult.rows.map(row => ({
      holiday_name: row.HOLIDAY_NAME,
      holiday_date: row.HOLIDAY_DATE,
      description: row.DESCRIPTION || null,
      day_of_week: new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Phnom_Penh', weekday: 'long' })
        .format(new Date(`${row.HOLIDAY_DATE}T12:00:00+07:00`)),
      closure_status: 'Library Closed',
      holiday_status: row.HOLIDAY_STATUS,
    }));
    let weeklyHours = DEFAULT_WEEKLY_HOURS;
    try {
      weeklyHours = normalizeSchedule(result.rows[0]?.SETTING_TEXT || DEFAULT_WEEKLY_HOURS);
    } catch (error) {
      console.warn('Invalid stored weekly schedule; using safe defaults:', error.message);
    }
    res.json({
      weekly_hours: weeklyHours,
      opening_status: getPublicOpeningStatus(weeklyHours, upcomingHolidays),
      upcoming_holidays: upcomingHolidays,
      timezone: 'Asia/Phnom_Penh',
    });
  } catch (err) {
    respondWithDatabaseError(res, 'Failed to load library opening hours', 'fetching public library hours and holidays', err);
  } finally {
    await closeConnection(connection, 'public library hours and holidays');
  }
};
