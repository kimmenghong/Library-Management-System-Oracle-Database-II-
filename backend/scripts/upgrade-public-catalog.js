// Apply only the non-destructive public description upgrade from the canonical SQL.
const fs = require('node:fs');
const path = require('node:path');
const db = require('../db');
const oracle = require('oracledb');
(async () => {
  let connection;
  try {
    await db.initialize();
    connection = await db.getConnection();
    const schema = await connection.execute("select sys_context('USERENV', 'SESSION_USER') as name from dual", [], { outFormat: oracle.OUT_FORMAT_OBJECT });
    if (schema.rows[0].NAME.toUpperCase() !== 'ADVANCED_LIBRARY_MANAGEMENT') throw new Error('Unexpected schema; upgrade stopped.');
    const sql = fs.readFileSync(path.join(__dirname, '../../database/Library_System.sql'), 'utf8');
    const start = sql.indexOf('-- Non-destructive public description upgrade');
    const end = sql.indexOf('CREATE OR REPLACE VIEW VW_AVAILABLE_BOOKS', start);
    const statements = sql.slice(start, end).split(/\n\/\s*\n/);
    await connection.execute(statements[0].trim());
    await connection.execute(statements[1].trim().replace(/;$/, ''));
    console.log('Public description column and book view upgraded. Existing records preserved.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    if (connection) await connection.close();
    try { await oracle.getPool().close(0); } catch {}
  }
})();
