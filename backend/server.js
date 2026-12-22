const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const oracledb = require('oracledb');
const path = require('path');
const fs = require('fs');
const db = require('./db');
const { syncAutomatedNotifications } = require('./utils/notificationService');

dotenv.config();
const app = express();
const allowedOrigins = new Set(
  String(process.env.CORS_ORIGINS || 'http://localhost:4000,http://127.0.0.1:4000')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean)
);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const authRoutes = require('./routes/auth.routes');
const booksRoutes = require('./routes/books.routes');
const membersRoutes = require('./routes/members.routes');
const borrowRoutes = require('./routes/borrow.routes');
const returnRoutes = require('./routes/return.routes');
const reservationsRoutes = require('./routes/reservations.routes');
const notificationsRoutes = require('./routes/notifications.routes');
const barcodeRoutes = require('./routes/barcode.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const reportsRoutes = require('./routes/reports.routes');
const authorsRoutes = require('./routes/authors.routes');
const categoriesRoutes = require('./routes/categories.routes');
const usersRoutes = require('./routes/users.routes');
const adminRoutes = require('./routes/admin.routes');
const paymentsRoutes = require('./routes/payments.routes');
const catalogRoutes = require('./routes/catalog.routes');
const authMiddleware = require('./middleware/auth.middleware');

app.get('/api/health/database', async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select sysdate as server_time,
              sys_context('USERENV', 'SESSION_USER') as connected_schema,
              sys_context('USERENV', 'DB_NAME') as database_name,
              (select count(*) from user_tables) as table_count
       from dual`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const health = result.rows[0];
    res.json({
      status: 'ok',
      database: 'connected',
      server_time: health.SERVER_TIME,
      schema: health.CONNECTED_SCHEMA,
      database_name: health.DATABASE_NAME,
      table_count: health.TABLE_COUNT,
    });
  } catch (err) {
    res.status(500).json({ status: 'error', database: 'disconnected', error: err.message });
  } finally {
    if (connection) await connection.close();
  }
});

app.use('/api/health', (req, res) => res.json({ status: 'ok', version: '2.0.0', project: 'Advanced Library Management System' }));
app.use('/api/auth', authRoutes);
app.use('/api/catalog', catalogRoutes);
app.use(express.static(path.join(__dirname, '../frontend')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  setHeaders(res, filePath) {
    try {
      const signature = fs.readFileSync(filePath).subarray(0, 12);
      if (signature.subarray(0, 3).toString('hex') === 'ffd8ff') {
        res.type('image/jpeg');
      } else if (signature.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
        res.type('image/png');
      } else if (signature.subarray(0, 4).toString() === 'RIFF' && signature.subarray(8, 12).toString() === 'WEBP') {
        res.type('image/webp');
      }
    } catch (err) {
      console.warn('Could not detect uploaded image type:', err.message);
    }
  }
}));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Protected API routes
app.use(authMiddleware);
app.use('/api/books', booksRoutes);
app.use('/api/authors', authorsRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/members', membersRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/borrow', borrowRoutes);
app.use('/api/return', returnRoutes);
app.use('/api/reservations', reservationsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/barcode', barcodeRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/admin', adminRoutes);

const PORT = process.env.PORT || 4000;

async function start() {
  try {
    await db.initialize();
    
    // Initial sync of automated notifications
    try {
      await syncAutomatedNotifications();
    } catch (e) {
      console.warn('Initial notifications sync warning:', e.message);
    }

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Unable to start server', err);
  }
}

start();
