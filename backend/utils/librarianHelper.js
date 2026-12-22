const oracledb = require('oracledb');

async function resolveLibrarianId(connection, user) {
  const username = String(user?.username || '').trim();
  if (!username) {
    throw new Error('Authenticated staff username is missing.');
  }

  const result = await connection.execute(
    `select librarian_id
     from LIBRARIANS
     where lower(trim(username)) = lower(trim(:username))
       and status = 'Active'`,
    { username },
    { outFormat: oracledb.OUT_FORMAT_OBJECT }
  );

  if (!result.rows.length) {
    throw new Error('No active librarian profile is linked to the authenticated account.');
  }

  return Number(result.rows[0].LIBRARIAN_ID);
}

module.exports = { resolveLibrarianId };
