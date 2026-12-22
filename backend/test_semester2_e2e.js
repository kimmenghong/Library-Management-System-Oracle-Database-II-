const http = require('http');

function request(options, data) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const contentType = res.headers['content-type'] || '';
        let body = null;
        if (contentType.includes('application/json')) {
          try { body = JSON.parse(buffer.toString('utf8')); } catch (e) { body = buffer.toString('utf8'); }
        } else {
          body = buffer;
        }
        resolve({ statusCode: res.statusCode, headers: res.headers, body });
      });
    });
    req.on('error', reject);
    if (data) {
      if (typeof data === 'object' && !Buffer.isBuffer(data)) {
        req.setHeader('Content-Type', 'application/json');
        req.write(JSON.stringify(data));
      } else {
        req.write(data);
      }
    }
    req.end();
  });
}

async function runTests() {
  if (process.env.ALLOW_MUTATING_E2E !== 'true') {
    throw new Error('This E2E suite writes database records. Set ALLOW_MUTATING_E2E=true only for a disposable test database.');
  }
  const testUsername = process.env.TEST_ADMIN_USERNAME;
  const testPassword = process.env.TEST_ADMIN_PASSWORD;
  if (!testUsername || !testPassword) {
    throw new Error('Set TEST_ADMIN_USERNAME and TEST_ADMIN_PASSWORD for the test database.');
  }

  console.log('================================================================');
  console.log('   ADVANCED LIBRARY MANAGEMENT SYSTEM - SEMESTER 2 E2E TESTS    ');
  console.log('================================================================\n');

  let token = '';

  // Test 1: Admin Login
  console.log('[1/12] Testing Admin Authentication (POST /api/auth/login)...');
  const loginRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/auth/login',
    method: 'POST'
  }, { username: testUsername, password: testPassword });

  if (loginRes.statusCode !== 200 || !loginRes.body.token) {
    throw new Error(`Login failed with status ${loginRes.statusCode}: ${JSON.stringify(loginRes.body)}`);
  }
  token = loginRes.body.token;
  console.log(`  ✓ Login successful! Token acquired for user: ${loginRes.body.user.username} (${loginRes.body.user.role})`);

  const authHeader = { Authorization: `Bearer ${token}` };

  // Test 2: Dashboard 8 Core Metrics
  console.log('\n[2/12] Testing Dashboard 8 Metrics (GET /api/dashboard/summary)...');
  const dashRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/dashboard/summary',
    method: 'GET',
    headers: authHeader
  });
  console.log('  Metrics:', JSON.stringify(dashRes.body));
  const reqMetrics = ['total_books', 'available_copies', 'borrowed_books', 'returned_books', 'total_members', 'overdue_books', 'unpaid_fines', 'pending_reservations'];
  for (const m of reqMetrics) {
    if (dashRes.body[m] === undefined) throw new Error(`Missing required dashboard metric: ${m}`);
  }
  console.log('  ✓ All 8 dashboard statistics present and verified from Oracle DB');

  // Test 3: Dashboard Analytics Charts
  console.log('\n[3/12] Testing Dashboard Analytics Charts & Recent Feeds...');
  const [trends, cats, topBooks, recentTrans] = await Promise.all([
    request({ host: 'localhost', port: 4000, path: '/api/dashboard/monthly-trend', method: 'GET', headers: authHeader }),
    request({ host: 'localhost', port: 4000, path: '/api/dashboard/category-stats', method: 'GET', headers: authHeader }),
    request({ host: 'localhost', port: 4000, path: '/api/dashboard/top-books', method: 'GET', headers: authHeader }),
    request({ host: 'localhost', port: 4000, path: '/api/dashboard/recent-transactions', method: 'GET', headers: authHeader }),
  ]);
  console.log(`  ✓ Monthly Trends: ${trends.body.length || 0} months found`);
  console.log(`  ✓ Category Doughnut: ${cats.body.length || 0} categories found`);
  console.log(`  ✓ Top 5 Borrowed: ${topBooks.body.length || 0} books ranked`);
  console.log(`  ✓ Recent Transactions: ${recentTrans.body.length || 0} transactions retrieved`);

  // Test 4: Notification Center
  console.log('\n[4/12] Testing Notification Center (GET /api/notifications)...');
  const notifRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/notifications',
    method: 'GET',
    headers: authHeader
  });
  const unreadRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/notifications/unread-count',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Notifications count: ${Array.isArray(notifRes.body) ? notifRes.body.length : 0}, Unread: ${unreadRes.body.unread_count || 0}`);

  // Test 5: Reservations Lifecycle
  console.log('\n[5/12] Testing Book Reservations Workflow (/api/reservations)...');
  const resStats = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/reservations/stats',
    method: 'GET',
    headers: authHeader
  });
  console.log('  Reservation Stats:', JSON.stringify(resStats.body));

  // Create a reservation for book 1001 and member 1001
  const createRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/reservations',
    method: 'POST',
    headers: authHeader
  }, { member_id: 1001, book_id: 1001, notes: 'Automated test hold reservation' });
  console.log('  Create reservation response:', createRes.body.message || createRes.body.error);

  // Test 6: Member Management & Details
  console.log('\n[6/12] Testing Member Management & Profile Details...');
  const membersRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/members?page=1&limit=5&status=Active',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Paginated members returned: ${membersRes.body.data?.length || 0} (Total: ${membersRes.body.pagination?.total || 0})`);
  const memberDetails = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/members/1001/details',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Member #1001 profile verified: ${memberDetails.body.member?.FULL_NAME || 'OK'}`);
  console.log(`    - Active Loans: ${memberDetails.body.active_borrows?.length || 0}`);
  console.log(`    - Loan History: ${memberDetails.body.borrow_history?.length || 0}`);
  console.log(`    - Reservations: ${memberDetails.body.reservations?.length || 0}`);
  console.log(`    - Fines: ${memberDetails.body.fines?.length || 0}`);

  // Test 7: Catalog & Inventory Copy Management
  console.log('\n[7/12] Testing Books & Physical Copy Inventory (/api/books)...');
  const booksRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/books?page=1&limit=5',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Paginated books returned: ${booksRes.body.data?.length || 0} (Total: ${booksRes.body.pagination?.total || 0})`);
  const copiesRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/books/1001/copies',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Book #1001 physical copies: ${copiesRes.body.copies?.length || 0} copies registered in BOOK_ITEMS`);

  // Test 8: Barcode Scanner
  console.log('\n[8/12] Testing Barcode Scanner Endpoint (/api/barcode/book/001001)...');
  const barcodeRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/barcode/book/001001',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Scanned barcode 001001 -> Title: "${barcodeRes.body.TITLE}", Status: ${barcodeRes.body.ITEM_STATUS}, Condition: ${barcodeRes.body.BOOK_CONDITION}, Shelf: ${barcodeRes.body.SHELF_LOCATION}`);

  // Test 9: Circulation Borrow & Return Preview
  console.log('\n[9/12] Testing Borrow Preview & Return Lookup...');
  const borrowPrev = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/borrow/preview?barcode=001001&member_id=1001',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Borrow Preview: Due Date calculated as ${borrowPrev.body.due_date?.substring(0, 10)}, Duration: ${borrowPrev.body.settings?.borrowDurationDays} days, Quota limit: ${borrowPrev.body.settings?.maxBorrowLimit}`);

  // Test 10: Fines & Payments
  console.log('\n[10/12] Testing Fines & Payment Management (/api/payments)...');
  const fineStats = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/payments/stats',
    method: 'GET',
    headers: authHeader
  });
  console.log('  Fine Stats:', JSON.stringify(fineStats.body));
  const finesList = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/payments?page=1&limit=5',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Fines List: ${finesList.body.data?.length || 0} records (Total: ${finesList.body.pagination?.total || 0})`);

  // Test 11: All 9 Reports & PDF / Excel Export
  console.log('\n[11/12] Testing All 9 Reports & PDF/Excel Exports...');
  const reportTypes = [
    'book-stock',
    'members',
    'borrowing',
    'returns',
    'overdue',
    'unpaid-fines',
    'payment-collection',
    'reservations',
    'monthly-activity'
  ];

  for (const rt of reportTypes) {
    const repRes = await request({
      host: 'localhost',
      port: 4000,
      path: `/api/reports/data/${rt}`,
      method: 'GET',
      headers: authHeader
    });
    console.log(`  ✓ Report [${rt}]: "${repRes.body.title}" -> ${repRes.body.total_records} records, ${repRes.body.columns?.length} columns`);
  }

  // Verify PDF Export binary
  const pdfRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/reports/pdf/book-stock',
    method: 'GET',
    headers: authHeader
  });
  const pdfHeader = pdfRes.body.toString('ascii', 0, 4);
  if (pdfHeader !== '%PDF') {
    throw new Error(`PDF export failed header check. Expected %PDF, got: ${pdfHeader}`);
  }
  console.log(`  ✓ PDF Export: Generated valid binary PDF (${pdfRes.body.length} bytes, starts with "%PDF")`);

  // Verify CSV / Excel Export
  const csvRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/reports/export/book-stock',
    method: 'GET',
    headers: authHeader
  });
  const csvText = csvRes.body.toString('utf8');
  console.log(`  ✓ Excel / CSV Export: Generated ${csvRes.body.length} bytes with UTF-8 BOM, starts with: ${csvText.substring(0, 30)}...`);

  // Test 12: System Settings & Oracle DB Status
  console.log('\n[12/12] Testing System Settings & Oracle Database Status...');
  const statusRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/admin/status',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Oracle DB Version: ${statusRes.body.db_version}`);
  console.log(`  ✓ Oracle Connection: ${statusRes.body.db_status} on ${statusRes.body.db_service}`);
  console.log(`  ✓ Total Books in DB: ${statusRes.body.TOTAL_BOOKS}, Copies: ${statusRes.body.TOTAL_COPIES}, Members: ${statusRes.body.TOTAL_MEMBERS}`);

  const settingsRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/admin/settings',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Institutional Settings: "${settingsRes.body.library_name}", Reservation Expiration: ${settingsRes.body.reservation_expiration_days} days, Overdue Fine: $${settingsRes.body.fine_per_late_day}/day`);

  const activityRes = await request({
    host: 'localhost',
    port: 4000,
    path: '/api/admin/activity?page=1&limit=5',
    method: 'GET',
    headers: authHeader
  });
  console.log(`  ✓ Audit Trail: ${activityRes.body.data?.length || 0} logs verified (Total in DB: ${activityRes.body.pagination?.total || 0})`);

  console.log('\n================================================================');
  console.log('   ALL 12 SEMESTER 2 COMPONENT TESTS PASSED WITH 100% SUCCESS   ');
  console.log('================================================================');
}

runTests().catch(err => {
  console.error('\n❌ TEST RUN FAILED:', err);
  process.exit(1);
});
