const assert = require('node:assert/strict');
const test = require('node:test');
const { DEFAULT_WEEKLY_HOURS, getCambodiaDateTime, getPublicOpeningStatus, normalizeSchedule } = require('./utils/openingHours');
const { createLibraryPdfReport } = require('./utils/libraryPdfReport');
const reportsController = require('./controllers/reports.controller');
const catalogController = require('./controllers/catalog.controller');
const db = require('./db');

function mockResponse() {
  return { code: 200, payload: null, status(code) { this.code = code; return this; }, json(body) { this.payload = body; return this; } };
}

test('default hours are weekdays open with weekends closed', () => {
  const schedule = normalizeSchedule(DEFAULT_WEEKLY_HOURS);
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) assert.equal(schedule[day].is_open, true);
  assert.equal(schedule.Saturday.is_open, false);
  assert.equal(schedule.Sunday.is_open, false);
});

test('opening status uses Cambodia local date and lets holidays override the schedule', () => {
  const now = new Date('2026-12-07T03:00:00Z'); // 10:00 in Phnom Penh
  assert.equal(getCambodiaDateTime(now).date, '2026-12-07');
  assert.equal(getPublicOpeningStatus(DEFAULT_WEEKLY_HOURS, [], now).status, 'Open Now');
  const closed = getPublicOpeningStatus(DEFAULT_WEEKLY_HOURS, [{ holiday_date: '2026-12-07', holiday_name: 'Library holiday', description: 'Special closure' }], now);
  assert.equal(closed.status, 'Closed Today');
  assert.match(closed.message, /^Special closure Next opening:/);
  assert.equal(closed.is_holiday, true);
  assert.match(closed.message, /Tuesday 8 December at 8:00 AM/);

  const weekend = getPublicOpeningStatus(DEFAULT_WEEKLY_HOURS, [], new Date('2026-12-06T03:00:00Z'));
  assert.equal(weekend.status, 'Closed Today');
  assert.match(weekend.message, /Monday 7 December at 8:00 AM/);

  const closures = [
    { holiday_date: '2026-12-08', holiday_name: 'Holiday 1' },
    { holiday_date: '2026-12-09', holiday_name: 'Holiday 2' },
  ];
  const afterHours = getPublicOpeningStatus(DEFAULT_WEEKLY_HOURS, closures, new Date('2026-12-07T14:00:00Z'));
  assert.match(afterHours.message, /Thursday 10 December at 8:00 AM/);
});

test('public holiday API distinguishes a successful empty list from a database failure', async () => {
  const originalGetConnection = db.getConnection;
  try {
    const emptyConnection = {
      async execute(sql) {
        if (sql.includes('LIBRARY_SETTINGS')) return { rows: [{ SETTING_TEXT: JSON.stringify(DEFAULT_WEEKLY_HOURS) }] };
        if (sql.includes('LIBRARY_HOLIDAYS')) return { rows: [] };
        throw new Error('Unexpected query in public library hours controller test.');
      },
      async close() {},
    };
    db.getConnection = async () => emptyConnection;
    const emptyResponse = mockResponse();
    await catalogController.getPublicLibraryHours({}, emptyResponse);
    assert.equal(emptyResponse.code, 200);
    assert.deepEqual(emptyResponse.payload.upcoming_holidays, []);
    assert.equal(Object.keys(emptyResponse.payload.weekly_hours).length, 7);

    db.getConnection = async () => { throw new Error('simulated Oracle connection failure'); };
    const failedResponse = mockResponse();
    const originalWarn = console.warn;
    const originalError = console.error;
    console.warn = () => {};
    console.error = () => {};
    try {
      await catalogController.getPublicLibraryHours({}, failedResponse);
    } finally {
      console.warn = originalWarn;
      console.error = originalError;
    }
    assert.equal(failedResponse.code, 500);
    assert.equal(failedResponse.payload.message, 'Failed to load library opening hours');
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('structured PDF reports include library header, summary, wrapped long text, and pagination', () => {
  const title = 'A long library title '.repeat(12);
  const report = createLibraryPdfReport({
    libraryName: 'Advanced University Library',
    title: 'Complete Book Inventory Report',
    columns: [{ key: 'TITLE', label: 'Book Title', width: 4 }, { key: 'AUTHOR', label: 'Author', width: 1 }],
    rows: Array.from({ length: 75 }, (_, index) => ({ TITLE: `${index + 1} ${title}`, AUTHOR: 'Example author' })),
    summary: { 'Total book titles': 75 },
  });
  const pdf = report.toString('latin1');
  assert.equal(pdf.slice(0, 8), '%PDF-1.4');
  assert.match(pdf, /Advanced University Library/);
  assert.match(pdf, /Complete Book Inventory Report/);
  assert.match(pdf, /Total book titles/);
  assert.match(pdf, /Page 1 of [2-9]/);
});

test('institutional report routes honor staff view and export permissions', async () => {
  const router = require('./routes/reports.routes');
  const original = db.getConnection;
  let allowed = 0;
  db.getConnection = async () => ({
    async execute() { return { rows: [
      { ROLE_KEY: 'staff', PERMISSION_KEY: 'VIEW_REPORTS', IS_ALLOWED: allowed },
      { ROLE_KEY: 'staff', PERMISSION_KEY: 'EXPORT_REPORTS', IS_ALLOWED: allowed },
    ] }; },
    async close() {},
  });
  try {
    for (const prefix of ['data', 'pdf', 'export']) {
      for (const type of ['category-report', 'inventory-report']) {
        const route = router.stack.find(layer => layer.route?.path === `/${prefix}/${type}`).route;
        const guard = route.stack[0].handle;
        for (const grant of [0, 1]) {
          allowed = grant;
          const res = mockResponse();
          let passed = false;
          await guard({ user: { role: 'Staff', username: 'test-staff' } }, res, () => { passed = true; });
          assert.equal(passed, grant === 1);
          assert.equal(res.code, grant ? 200 : 403);
        }
      }
    }
  } finally { db.getConnection = original; }
});
