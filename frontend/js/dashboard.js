protectPage();
renderLogout();

let monthlyChartInstance = null;
let categoryChartInstance = null;
let quickBarcodeSearchInFlight = false;

async function initDashboard() {
  const allowed = await enforcePagePermission();
  if (!allowed) return;
  const user = api.getUser();
  if (normalizeRole(user?.role) !== 'admin') {
    await initStaffDashboard();
    return;
  }

  await Promise.all([
    loadSummaryMetrics(),
    loadMonthlyTrendsChart(),
    loadCategoryChart(),
    loadTopBooks(),
    loadRecentTransactions(),
    loadDashboardNotifications(),
    loadDatabaseHealth(),
  ]);
}

async function initStaffDashboard() {
  const title = document.getElementById('dashboardTitle');
  const eyebrow = document.getElementById('dashboardEyebrow');
  const subtitle = document.getElementById('dashboardSubtitle');
  const staffPanel = document.getElementById('staffDashboard');
  if (title) title.textContent = 'Staff Operations Dashboard';
  if (eyebrow) eyebrow.textContent = 'Daily Library Operations';
  if (subtitle) subtitle.textContent = "Circulation queues, book availability, and today's activity.";

  document.querySelectorAll('[data-admin-dashboard]').forEach(element => element.classList.add('d-none'));
  staffPanel?.classList.remove('d-none');
  await applyRoleVisibility();
  await Promise.all([loadStaffOperations(), loadDatabaseHealth()]);

  const barcodeForm = document.getElementById('staffQuickBarcodeForm');
  barcodeForm?.addEventListener('submit', async event => {
    event.preventDefault();
    await searchStaffDashboardBarcode();
  });
}

async function loadStaffOperations() {
  try {
    const data = await api.get('/api/dashboard/staff-operations');
    if (!data || data.error || !data.summary) {
      throw new Error(data?.message || 'Staff dashboard data is unavailable.');
    }

    const summary = data.summary;
    setText('staffAvailableCopies', summary.AVAILABLE_COPIES);
    setText('staffCurrentlyBorrowed', summary.CURRENTLY_BORROWED);
    setText('staffOverdueBooks', summary.OVERDUE_BOOKS);
    setText('staffBorrowedToday', summary.BORROWED_TODAY);
    setText('staffReturnedToday', summary.RETURNED_TODAY);
    setText('staffPendingReservations', summary.PENDING_RESERVATIONS);

    renderStaffRows('staffDueToday', data.due_today, 4, row => `
      <tr><td>${escapeHtml(row.MEMBER_NAME)}<div class="small text-muted">${escapeHtml(row.MEMBER_CODE)}</div></td>
      <td>${escapeHtml(row.BOOK_TITLE)}</td><td><code>${escapeHtml(row.ITEM_BARCODE)}</code></td><td>${formatDate(row.DUE_DATE)}</td></tr>`);
    renderStaffRows('staffOverdueList', data.overdue_books, 4, row => `
      <tr><td>${escapeHtml(row.MEMBER_NAME)}<div class="small text-muted">${escapeHtml(row.MEMBER_CODE)}</div></td>
      <td>${escapeHtml(row.BOOK_TITLE)}</td><td><code>${escapeHtml(row.ITEM_BARCODE)}</code></td>
      <td class="text-danger fw-semibold">${Number(row.OVERDUE_DAYS || 0)} days</td></tr>`);
    renderStaffRows('staffPendingReservationsList', data.pending_reservations, 4, row => `
      <tr><td>${escapeHtml(row.MEMBER_NAME)}<div class="small text-muted">${escapeHtml(row.MEMBER_CODE)}</div></td>
      <td>${escapeHtml(row.BOOK_TITLE)}</td><td>${formatDate(row.RESERVATION_DATE)}</td><td>${formatDate(row.EXPIRATION_DATE)}</td></tr>`);
    renderStaffRows('staffRecentBorrows', data.recent_borrows, 4, row => `
      <tr><td>${escapeHtml(row.MEMBER_NAME)}<div class="small text-muted">${escapeHtml(row.MEMBER_CODE)}</div></td>
      <td>${escapeHtml(row.BOOK_TITLE)}</td><td><code>${escapeHtml(row.ITEM_BARCODE)}</code></td><td>${formatDate(row.BORROW_DATE)}</td></tr>`);
    renderStaffRows('staffRecentReturns', data.recent_returns, 4, row => `
      <tr><td>${escapeHtml(row.MEMBER_NAME)}<div class="small text-muted">${escapeHtml(row.MEMBER_CODE)}</div></td>
      <td>${escapeHtml(row.BOOK_TITLE)}</td><td><code>${escapeHtml(row.ITEM_BARCODE)}</code></td><td>${formatDate(row.RETURN_DATE)}</td></tr>`);
  } catch (err) {
    console.error('Failed to load staff operations dashboard:', err);
    ['staffAvailableCopies', 'staffCurrentlyBorrowed', 'staffOverdueBooks', 'staffBorrowedToday',
      'staffReturnedToday', 'staffPendingReservations'].forEach(id => setText(id, 'Unavailable'));
    ['staffDueToday', 'staffOverdueList', 'staffPendingReservationsList', 'staffRecentBorrows', 'staffRecentReturns']
      .forEach(id => renderStaffRows(id, [], 4, null, 'Could not load this queue.'));
  }
}

function renderStaffRows(id, rows, columns, renderRow, emptyMessage = 'No records to show.') {
  const tbody = document.getElementById(id);
  if (!tbody) return;
  if (!Array.isArray(rows) || !rows.length) {
    tbody.innerHTML = `<tr><td colspan="${columns}" class="text-center text-muted py-3">${escapeHtml(emptyMessage)}</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(renderRow).join('');
}

async function searchStaffDashboardBarcode() {
  const input = document.getElementById('staffQuickBarcode');
  const button = document.getElementById('staffQuickBarcodeButton');
  const result = document.getElementById('staffQuickBarcodeResult');
  const barcode = input?.value.trim();
  if (!barcode || !result || quickBarcodeSearchInFlight) return;
  quickBarcodeSearchInFlight = true;
  if (button) button.disabled = true;
  result.textContent = 'Searching inventory...';
  try {
    const book = await api.get(`/api/barcode/book/${encodeURIComponent(barcode)}`);
    if (!book || book.error || !book.TITLE) {
      throw new Error(book?.message || 'No book found for this barcode or ISBN.');
    }
    result.innerHTML = `<strong>${escapeHtml(book.TITLE)}</strong> - ${escapeHtml(book.AUTHOR_NAME || 'Unknown author')}
      <span class="ms-2">Copy: <code>${escapeHtml(book.ITEM_BARCODE || 'ISBN lookup')}</code></span>
      <span class="ms-2">Shelf: ${escapeHtml(book.SHELF_LOCATION || 'Not set')}</span>
      <span class="badge ${book.ITEM_STATUS === 'Available' ? 'bg-success' : 'bg-secondary'} ms-2">${escapeHtml(book.ITEM_STATUS || 'Unavailable')}</span>`;
  } catch (err) {
    result.textContent = err.message || 'Barcode search failed.';
  } finally {
    quickBarcodeSearchInFlight = false;
    if (button) button.disabled = false;
  }
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value === null || value === undefined ? '-' : value;
}

async function loadDatabaseHealth() {
  const badge = document.getElementById('databaseHealthBadge');
  if (!badge) return;

  try {
    const health = await api.get('/api/health/database');
    const isOnline = health.status === 'ok' && health.database === 'connected';
    badge.className = isOnline
      ? 'badge bg-success-subtle text-success border border-success-subtle px-2 py-1'
      : 'badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1';
    badge.innerHTML = `<i class="fa-solid fa-circle me-1 small"></i>Oracle ${isOnline ? 'Online' : 'Offline'}`;
    badge.title = isOnline ? 'Oracle connection is responding' : 'Oracle connection is unavailable';
  } catch (err) {
    badge.className = 'badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1';
    badge.textContent = 'Oracle Offline';
    badge.title = 'Oracle connection is unavailable';
  }
}

async function loadSummaryMetrics() {
  try {
    const summary = await api.get('/api/dashboard/summary');
    document.getElementById('valTotalBooks').textContent = summary.TOTAL_BOOKS || 0;
    document.getElementById('valAvailableCopies').textContent = summary.TOTAL_AVAILABLE_BOOKS || 0;
    document.getElementById('valBorrowedBooks').textContent = summary.TOTAL_BORROWED_BOOKS || 0;
    document.getElementById('valReturnedBooks').textContent = summary.TOTAL_RETURNED_BOOKS || 0;
    document.getElementById('valTotalMembers').textContent = summary.TOTAL_MEMBERS || 0;
    document.getElementById('valOverdueBooks').textContent = summary.OVERDUE_BOOKS || 0;

    const unpaidAmount = Number(summary.UNPAID_FINE_AMOUNT || 0);
    const unpaidCount = Number(summary.UNPAID_FINES || 0);
    document.getElementById('valUnpaidFines').textContent = '$' + unpaidAmount.toFixed(2);
    document.getElementById('valUnpaidFinesCount').textContent = `${unpaidCount} open record${unpaidCount === 1 ? '' : 's'}`;

    document.getElementById('valPendingRes').textContent = summary.PENDING_RESERVATIONS || 0;
  } catch (err) {
    console.error('Failed to load dashboard summary:', err);
  }
}

async function loadMonthlyTrendsChart() {
  const canvas = document.getElementById('monthlyTrendsChart');
  if (!canvas) return;

  try {
    const data = await api.get('/api/dashboard/monthly-borrow');
    const labels = Array.isArray(data) ? data.map(d => d.MONTH_LABEL) : [];
    const borrowed = Array.isArray(data) ? data.map(d => Number(d.TOTAL_BORROWED || 0)) : [];
    const returned = Array.isArray(data) ? data.map(d => Number(d.TOTAL_RETURNED || 0)) : [];

    if (monthlyChartInstance) monthlyChartInstance.destroy();

    const ctx = canvas.getContext('2d');
    monthlyChartInstance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Books Borrowed',
            data: borrowed,
            backgroundColor: '#3b82f6',
            borderRadius: 6,
            barPercentage: 0.6,
          },
          {
            label: 'Books Returned',
            data: returned,
            backgroundColor: '#10b981',
            borderRadius: 6,
            barPercentage: 0.6,
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: { font: { family: 'inherit', size: 12 }, usePointStyle: true, boxWidth: 8 }
          },
          tooltip: {
            backgroundColor: '#0f172a',
            padding: 10,
            cornerRadius: 8,
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { precision: 0, font: { size: 11 } },
            grid: { color: '#f1f5f9' },
          },
          x: {
            grid: { display: false },
            ticks: { font: { size: 11 } },
          }
        }
      }
    });
  } catch (err) {
    console.error('Failed to load monthly chart:', err);
  }
}

async function loadCategoryChart() {
  const canvas = document.getElementById('categoryDoughnutChart');
  if (!canvas) return;

  try {
    const data = await api.get('/api/dashboard/category-chart');
    const labels = Array.isArray(data) ? data.map(d => d.CATEGORY_NAME) : [];
    const counts = Array.isArray(data) ? data.map(d => Number(d.TOTAL_BOOKS || 0)) : [];

    if (categoryChartInstance) categoryChartInstance.destroy();

    const colors = [
      '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#64748b', '#14b8a6'
    ];

    const ctx = canvas.getContext('2d');
    categoryChartInstance = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data: counts,
          backgroundColor: colors.slice(0, labels.length),
          borderWidth: 2,
          borderColor: '#ffffff',
          hoverOffset: 4,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: { font: { family: 'inherit', size: 11 }, usePointStyle: true, boxWidth: 8, padding: 12 }
          },
          tooltip: {
            backgroundColor: '#0f172a',
            callbacks: {
              label(context) {
                return ` ${context.label}: ${context.raw} titles`;
              }
            }
          }
        }
      }
    });
  } catch (err) {
    console.error('Failed to load category chart:', err);
  }
}

async function loadTopBooks() {
  const tbody = document.querySelector('#topBooksTable tbody');
  if (!tbody) return;

  try {
    const books = await api.get('/api/dashboard/top-books');
    if (!Array.isArray(books) || !books.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center py-3 text-muted">No borrowing history yet</td></tr>`;
      return;
    }

    tbody.innerHTML = books.map((b, idx) => {
      const coverUrl = b.IMAGE_URL ? api.assetUrl(b.IMAGE_URL) : '';
      const localCoverUrl = b.LOCAL_COVER_URL ? api.assetUrl(b.LOCAL_COVER_URL) : '';
      const coverMarkup = getBookCoverMarkup(coverUrl, b.TITLE, localCoverUrl);
      return `
        <tr>
          <td><span class="badge ${idx === 0 ? 'bg-warning text-dark' : 'bg-light text-muted border'} rounded-circle">${idx + 1}</span></td>
          <td>
            <div class="d-flex align-items-center gap-2">
              <div class="top-book-cover">${coverMarkup}</div>
              <div class="min-w-0">
                <div class="fw-semibold text-dark text-truncate" style="max-width: 220px;">${escapeHtml(b.TITLE)}</div>
                <div class="small text-muted">${escapeHtml(b.AUTHOR_NAME || 'Unknown Author')}</div>
              </div>
            </div>
          </td>
          <td><span class="badge bg-light text-dark border small">${escapeHtml(b.CATEGORY_NAME)}</span></td>
          <td><span class="small fw-semibold text-${Number(b.AVAILABLE_QTY) > 0 ? 'success' : 'danger'}">${b.AVAILABLE_QTY} / ${b.TOTAL_QTY}</span></td>
          <td class="text-end"><span class="badge bg-primary px-2 py-1">${b.BORROW_COUNT} loan${Number(b.BORROW_COUNT) === 1 ? '' : 's'}</span></td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center py-3 text-danger">Failed to load top books</td></tr>`;
  }
}

async function loadRecentTransactions() {
  const tbody = document.querySelector('#recentTransactionsTable tbody');
  if (!tbody) return;

  try {
    const txs = await api.get('/api/dashboard/recent-transactions');
    if (!Array.isArray(txs) || !txs.length) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-muted">No transactions recorded yet</td></tr>`;
      return;
    }

    tbody.innerHTML = txs.map(t => {
      const typeBadge = getTxTypeBadge(t.TX_TYPE);
      const dateStr = formatDateTime(t.TX_DATE);
      return `
        <tr>
          <td>${typeBadge}</td>
          <td><span class="badge bg-light text-dark border">#${t.TX_ID}</span></td>
          <td class="fw-semibold text-dark">${escapeHtml(t.MEMBER_NAME)}</td>
          <td>${escapeHtml(t.BOOK_TITLE)}</td>
          <td><code>${escapeHtml(t.BARCODE || '-')}</code></td>
          <td><span class="small text-muted">${dateStr}</span></td>
          <td><span class="small">${escapeHtml(t.DETAILS || '-')}</span></td>
          <td><span class="badge bg-light text-dark border small">${escapeHtml(t.TX_STATUS || 'Completed')}</span></td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-danger">Failed to load transactions</td></tr>`;
  }
}

function getTxTypeBadge(type) {
  switch (type) {
    case 'BORROW':
      return `<span class="badge bg-primary-subtle text-primary border border-primary-subtle"><i class="fa-solid fa-arrow-right-arrow-left me-1"></i>Borrow</span>`;
    case 'RETURN':
      return `<span class="badge bg-success-subtle text-success border border-success-subtle"><i class="fa-solid fa-rotate-left me-1"></i>Return</span>`;
    case 'RESERVATION':
      return `<span class="badge bg-info-subtle text-info border border-info-subtle"><i class="fa-solid fa-calendar-check me-1"></i>Reservation</span>`;
    case 'PAYMENT':
      return `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle"><i class="fa-solid fa-receipt me-1"></i>Payment</span>`;
    default:
      return `<span class="badge bg-light text-dark border">${escapeHtml(type)}</span>`;
  }
}

async function loadDashboardNotifications() {
  const container = document.getElementById('dashboardNotifList');
  const countBadge = document.getElementById('dashboardNotifCount');
  if (!container) return;

  try {
    const res = await api.get('/api/notifications');
    const count = Number(res.unread_count || 0);
    if (countBadge) countBadge.textContent = `${count} Unread`;

    const items = res.notifications || [];
    if (!items.length) {
      container.innerHTML = `<div class="p-3 text-center text-muted small"><i class="fa-solid fa-circle-check text-success me-1"></i>All system notices are clear</div>`;
      return;
    }

    container.innerHTML = items.slice(0, 6).map(n => {
      const icon = getNotifIcon(n.NOTIFICATION_TYPE);
      const isUnread = Number(n.IS_READ) === 0;
      const timeStr = formatTimeAgo(n.CREATED_AT);
      return `
        <div class="notif-item ${isUnread ? 'unread' : ''}" onclick="window.location.href='${escapeHtml(n.LINK_URL || 'dashboard.html')}'">
          <div class="notif-icon ${icon.tone}"><i class="fa-solid ${icon.name}"></i></div>
          <div class="notif-content">
            <div class="notif-title">${escapeHtml(n.TITLE)}</div>
            <div class="notif-desc">${escapeHtml(n.MESSAGE)}</div>
            <div class="notif-time"><i class="fa-regular fa-clock me-1"></i>${timeStr}</div>
          </div>
          ${isUnread ? '<span class="unread-dot"></span>' : ''}
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = `<div class="p-3 text-danger text-center small">Failed to load notices</div>`;
  }
}

document.addEventListener('DOMContentLoaded', initDashboard);
