const oracledb = require('oracledb');
const dotenv = require('dotenv');

dotenv.config();

const dbConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  connectString: process.env.DB_CONNECTION_STRING,
  poolMin: 1,
  poolMax: 5,
  poolIncrement: 1,
};

const DEFAULT_STAFF_PERMISSIONS = {
  DASHBOARD: 1,
  VIEW_NOTIFICATIONS: 1,
  VIEW_BOOKS: 1,
  ADD_BOOK: 0,
  EDIT_BOOK: 0,
  DELETE_BOOK: 0,
  MANAGE_INVENTORY: 0,
  VIEW_MEMBERS: 1,
  ADD_MEMBER: 0,
  EDIT_MEMBER: 0,
  DELETE_MEMBER: 0,
  BORROW_BOOK: 1,
  RETURN_BOOK: 1,
  VIEW_RESERVATIONS: 1,
  ADD_RESERVATION: 0,
  MANAGE_RESERVATIONS: 0,
  MANAGE_PAYMENTS: 0,
  BARCODE_SEARCH: 1,
  VIEW_REPORTS: 0,
  EXPORT_REPORTS: 0,
  MANAGE_STAFF: 0,
  SETTINGS: 0,
};

async function initialize() {
  let pool;
  let connection;
  let initialized = false;
  try {
    const missingConfig = ['DB_USER', 'DB_PASSWORD', 'DB_CONNECTION_STRING', 'JWT_SECRET']
      .filter(key => !process.env[key]);
    if (missingConfig.length) {
      throw new Error(`Missing required backend configuration: ${missingConfig.join(', ')}`);
    }

    pool = await oracledb.createPool(dbConfig);
    connection = await pool.getConnection();
    const result = await connection.execute(
      `select sys_context('USERENV', 'SESSION_USER') as session_user,
              sys_context('USERENV', 'DB_NAME') as db_name
       from dual`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const sessionUser = String(result.rows[0]?.SESSION_USER || '').toUpperCase();
    if (sessionUser !== dbConfig.user.toUpperCase()) {
      throw new Error(`Connected Oracle schema ${sessionUser || '(unknown)'} does not match configured DB_USER.`);
    }
    initialized = true;
    console.log(`Oracle DB pool connected to ${sessionUser} on ${result.rows[0].DB_NAME}.`);
  } catch (err) {
    console.error('Oracle DB init error', err);
    throw err;
  } finally {
    if (connection) {
      try { await connection.close(); } catch (err) {
        console.error('Unable to release Oracle initialization connection:', err.message);
      }
    }
    if (pool && !initialized) {
      try { await pool.close(0); } catch (err) {
        console.error('Unable to close Oracle pool after failed initialization:', err.message);
      }
    }
  }
}

async function close() {
  try {
    await oracledb.getPool().close(10);
  } catch (err) {
    console.error('Oracle DB close error', err);
  }
}

async function getConnection() {
  return await oracledb.getConnection();
}

module.exports = {
  initialize,
  close,
  getConnection,
  DEFAULT_STAFF_PERMISSIONS,
};
