protectPage();
renderLogout();

let currentPage = 1;
const pageLimit = 10;
let totalPages = 1;

let booksCache = [];
let membersCache = [];
let canAddReservations = false;

const tableBody = document.querySelector('#reservationsTable tbody');
const searchInput = document.getElementById('resSearchInput');
const statusFilter = document.getElementById('resStatusFilter');
const refreshBtn = document.getElementById('refreshResBtn');

async function initPage() {
  const user = api.getUser();
  const isAdmin = normalizeRole(user?.role) === 'admin';
  const permissions = isAdmin ? {} : await fetchUserPermissions();
  canAddReservations = isAdmin || permissions.ADD_RESERVATION === 1;
  await loadStats();
  if (canAddReservations) await loadMembersAndBooksDropdown();
  await loadReservations();
}

async function loadStats() {
  try {
    const stats = await api.get('/api/reservations/stats');
    document.getElementById('statTotalRes').textContent = stats.TOTAL_RESERVATIONS || 0;
    document.getElementById('statPendingRes').textContent = stats.PENDING_RESERVATIONS || 0;
    document.getElementById('statApprovedRes').textContent = stats.APPROVED_RESERVATIONS || 0;
    document.getElementById('statCompletedRes').textContent = stats.COMPLETED_RESERVATIONS || 0;
  } catch (err) {
    console.warn('Failed to load reservation stats:', err);
  }
}

async function loadReservations(page = 1) {
  currentPage = page;
  tableBody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-muted"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading reservations from Oracle Database...</td></tr>`;

  const search = searchInput?.value.trim() || '';
  const status = statusFilter?.value || 'ALL';

  try {
    const res = await api.get(`/api/reservations?page=${page}&limit=${pageLimit}&search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}`);
    const items = res.data || [];
    const pagination = res.pagination || { total: 0, totalPages: 1 };
    totalPages = pagination.totalPages;

    updatePaginationUI(pagination);

    if (!items.length) {
      tableBody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-muted"><i class="fa-regular fa-folder-open fs-3 d-block mb-2 text-secondary"></i>No reservations found matching your criteria.</td></tr>`;
      return;
    }

    const currentUser = api.getUser();
    const isAdmin = normalizeRole(currentUser?.role) === 'admin';
    const perms = isAdmin ? {} : await fetchUserPermissions();
    const canManage = isAdmin || perms.MANAGE_RESERVATIONS === 1;
    const canBorrow = isAdmin || perms.BORROW_BOOK === 1;

    tableBody.innerHTML = items.map(r => {
      const statusBadge = getStatusBadge(r.STATUS, r.IS_EXPIRED);
      const reqDate = formatDate(r.RESERVATION_DATE);
      const expDate = formatDate(r.EXPIRATION_DATE);
      const copyBarcode = r.ITEM_BARCODE ? `<code>${escapeHtml(r.ITEM_BARCODE)}</code>` : '<span class="text-muted small">Not assigned</span>';

      // Actions
      let actionButtons = `<button type="button" class="btn btn-outline-secondary btn-sm res-view-btn" data-id="${r.RESERVATION_ID}" title="View Details"><i class="fa-solid fa-eye"></i></button>`;

      if (r.STATUS === 'Pending' && canManage) {
        actionButtons += `
          <button type="button" class="btn btn-success btn-sm res-approve-btn" data-id="${r.RESERVATION_ID}" title="Approve Reservation"><i class="fa-solid fa-check"></i> Approve</button>
          <button type="button" class="btn btn-outline-danger btn-sm res-reject-btn" data-id="${r.RESERVATION_ID}" title="Reject Reservation"><i class="fa-solid fa-xmark"></i></button>
        `;
      }

      if (r.STATUS === 'Approved') {
        if (canBorrow && !r.IS_EXPIRED) {
          actionButtons += `
            <button type="button" class="btn btn-primary btn-sm res-borrow-btn" data-id="${r.RESERVATION_ID}" title="Convert to Active Loan"><i class="fa-solid fa-arrow-right-arrow-left me-1"></i>Issue Loan</button>
          `;
        }
        if (canManage) {
          actionButtons += `
            <button type="button" class="btn btn-outline-secondary btn-sm res-cancel-btn" data-id="${r.RESERVATION_ID}" title="Cancel Reservation"><i class="fa-solid fa-ban"></i> Cancel</button>
          `;
        }
      }

      return `
        <tr>
          <td><span class="badge bg-light text-dark border">#${r.RESERVATION_ID}</span></td>
          <td>
            <div class="fw-semibold text-dark">${escapeHtml(r.MEMBER_NAME)}</div>
            <div class="small text-muted">${escapeHtml(r.MEMBER_CODE)}</div>
          </td>
          <td>
            <div class="fw-semibold text-dark">${escapeHtml(r.BOOK_TITLE)}</div>
            <div class="small text-muted">ISBN: ${escapeHtml(r.ISBN || '-')}</div>
          </td>
          <td><span class="small">${reqDate}</span></td>
          <td><span class="small ${r.IS_EXPIRED ? 'text-danger fw-bold' : ''}">${expDate}</span></td>
          <td>${copyBarcode}</td>
          <td>${statusBadge}</td>
          <td class="text-end">
            <div class="action-buttons-group justify-content-end">${actionButtons}</div>
          </td>
        </tr>
      `;
    }).join('');

    attachActionHandlers();
  } catch (err) {
    console.error('Error loading reservations:', err);
    tableBody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i>Failed to load reservations from database.</td></tr>`;
  }
}

function getStatusBadge(status, isExpired) {
  if (isExpired && (status === 'Pending' || status === 'Approved')) {
    return `<span class="badge-status badge-expired"><i class="fa-solid fa-hourglass-end me-1"></i>Expired</span>`;
  }
  switch (status) {
    case 'Pending':
      return `<span class="badge-status badge-pending"><i class="fa-solid fa-hourglass-start me-1"></i>Pending</span>`;
    case 'Approved':
      return `<span class="badge-status badge-approved"><i class="fa-solid fa-check me-1"></i>Approved</span>`;
    case 'Completed':
      return `<span class="badge-status badge-completed"><i class="fa-solid fa-circle-check me-1"></i>Completed</span>`;
    case 'Rejected':
      return `<span class="badge-status badge-rejected"><i class="fa-solid fa-xmark me-1"></i>Rejected</span>`;
    case 'Cancelled':
      return `<span class="badge-status badge-cancelled"><i class="fa-solid fa-ban me-1"></i>Cancelled</span>`;
    default:
      return `<span class="badge-status badge-expired">${escapeHtml(status)}</span>`;
  }
}

function updatePaginationUI(p) {
  const info = document.getElementById('paginationInfo');
  const controls = document.getElementById('paginationControls');
  if (!info || !controls) return;

  const startRecord = p.total === 0 ? 0 : (p.page - 1) * p.limit + 1;
  const endRecord = Math.min(p.page * p.limit, p.total);
  info.textContent = `Showing ${startRecord} to ${endRecord} of ${p.total} records`;

  if (p.totalPages <= 1) {
    controls.innerHTML = '';
    return;
  }

  let html = `
    <li class="page-item ${p.page <= 1 ? 'disabled' : ''}">
      <a class="page-link" href="#" data-page="${p.page - 1}">&laquo;</a>
    </li>
  `;

  for (let i = 1; i <= p.totalPages; i++) {
    html += `
      <li class="page-item ${i === p.page ? 'active' : ''}">
        <a class="page-link" href="#" data-page="${i}">${i}</a>
      </li>
    `;
  }

  html += `
    <li class="page-item ${p.page >= p.totalPages ? 'disabled' : ''}">
      <a class="page-link" href="#" data-page="${p.page + 1}">&raquo;</a>
    </li>
  `;

  controls.innerHTML = html;

  controls.querySelectorAll('a.page-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const targetPage = Number(link.dataset.page);
      if (targetPage >= 1 && targetPage <= p.totalPages && targetPage !== p.page) {
        loadReservations(targetPage);
      }
    });
  });
}

function attachActionHandlers() {
  // View Details
  document.querySelectorAll('.res-view-btn').forEach(btn => {
    btn.addEventListener('click', () => viewReservationDetails(btn.dataset.id));
  });

  // Approve
  document.querySelectorAll('.res-approve-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Approve this reservation and hold an available book copy?')) return;
      btn.disabled = true;
      btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
      const res = await api.put(`/api/reservations/${btn.dataset.id}/approve`);
      if (res.error) {
        alert(res.message || res.error);
      } else {
        showToast(res.message || 'Reservation approved.');
        await loadStats();
        await loadReservations(currentPage);
      }
    });
  });

  // Reject
  document.querySelectorAll('.res-reject-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const reason = prompt('Please enter the reason for rejecting this reservation:', 'Out of available physical copies');
      if (reason === null) return;
      btn.disabled = true;
      const res = await api.put(`/api/reservations/${btn.dataset.id}/reject`, { notes: reason });
      if (res.error) {
        alert(res.message || res.error);
      } else {
        showToast(res.message || 'Reservation rejected.');
        await loadStats();
        await loadReservations(currentPage);
      }
    });
  });

  // Cancel
  document.querySelectorAll('.res-cancel-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Cancel this reservation? Any reserved copy will be released back to inventory.')) return;
      btn.disabled = true;
      const res = await api.put(`/api/reservations/${btn.dataset.id}/cancel`);
      if (res.error) {
        alert(res.message || res.error);
      } else {
        showToast(res.message || 'Reservation cancelled.');
        await loadStats();
        await loadReservations(currentPage);
      }
    });
  });

  // Convert to Borrow
  document.querySelectorAll('.res-borrow-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Fulfill reservation and convert into an active borrowing transaction?')) return;
      btn.disabled = true;
      btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
      const res = await api.post(`/api/reservations/${btn.dataset.id}/borrow`);
      if (res.error) {
        alert(res.message || res.error);
      } else {
        showToast(res.message || 'Loan issued successfully.');
        await loadStats();
        await loadReservations(currentPage);
      }
    });
  });
}

async function viewReservationDetails(id) {
  const body = document.getElementById('viewResBody');
  if (!body) return;
  body.innerHTML = `<div class="text-center py-4 text-muted"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading details...</div>`;
  const modal = new bootstrap.Modal(document.getElementById('viewReservationModal'));
  modal.show();

  try {
    const r = await api.get(`/api/reservations/${id}`);
    body.innerHTML = `
      <div class="row g-3">
        <div class="col-12 d-flex justify-content-between align-items-center pb-2 border-bottom">
          <span class="fs-5 fw-bold text-dark">Reservation #${r.RESERVATION_ID}</span>
          ${getStatusBadge(r.STATUS, r.IS_EXPIRED)}
        </div>
        <div class="col-md-6">
          <label class="text-muted small fw-bold text-uppercase d-block mb-1">Member Information</label>
          <div class="p-2 bg-light rounded border">
            <div class="fw-semibold text-dark">${escapeHtml(r.MEMBER_NAME)}</div>
            <div class="small text-muted">Code: ${escapeHtml(r.MEMBER_CODE)}</div>
            <div class="small text-muted">Phone: ${escapeHtml(r.MEMBER_PHONE || '-')}</div>
            <div class="small text-muted">Email: ${escapeHtml(r.MEMBER_EMAIL || '-')}</div>
          </div>
        </div>
        <div class="col-md-6">
          <label class="text-muted small fw-bold text-uppercase d-block mb-1">Book Information</label>
          <div class="p-2 bg-light rounded border">
            <div class="fw-semibold text-dark">${escapeHtml(r.BOOK_TITLE)}</div>
            <div class="small text-muted">ISBN: ${escapeHtml(r.ISBN || '-')}</div>
            <div class="small text-muted">Book Barcode: ${escapeHtml(r.BOOK_BARCODE || '-')}</div>
            <div class="small text-muted">Available Stock: <strong>${r.AVAILABLE_QTY}</strong> copies</div>
          </div>
        </div>
        <div class="col-md-6">
          <label class="text-muted small fw-bold text-uppercase d-block mb-1">Timeline & Deadlines</label>
          <div class="small">
            <div><strong>Requested On:</strong> ${formatDateTime(r.RESERVATION_DATE)}</div>
            <div><strong>Hold Expires:</strong> ${formatDateTime(r.EXPIRATION_DATE)}</div>
            <div><strong>Last Updated:</strong> ${formatDateTime(r.UPDATED_AT)}</div>
          </div>
        </div>
        <div class="col-md-6">
          <label class="text-muted small fw-bold text-uppercase d-block mb-1">Assigned Physical Copy</label>
          <div class="small">
            <div><strong>Item ID:</strong> ${r.ITEM_ID || 'None yet'}</div>
            <div><strong>Copy Barcode:</strong> ${r.ITEM_BARCODE ? `<code>${escapeHtml(r.ITEM_BARCODE)}</code>` : 'Pending copy assignment'}</div>
            <div><strong>Created By:</strong> ${escapeHtml(r.CREATED_BY_USER || 'Staff')}</div>
          </div>
        </div>
        ${r.NOTES ? `<div class="col-12"><label class="text-muted small fw-bold text-uppercase d-block mb-1">Staff Notes</label><div class="p-2 bg-light rounded small">${escapeHtml(r.NOTES)}</div></div>` : ''}
      </div>
    `;
  } catch (err) {
    body.innerHTML = `<div class="text-danger text-center">Failed to load reservation details.</div>`;
  }
}

async function loadMembersAndBooksDropdown() {
  const memberSelect = document.getElementById('resMemberSelect');
  const bookSelect = document.getElementById('resBookSelect');
  if (!memberSelect || !bookSelect) return;

  try {
    const options = await api.get('/api/reservations/options');
    if (!options || options.error) throw new Error(options?.message || 'Reservation options are unavailable.');

    membersCache = Array.isArray(options.members) ? options.members : [];
    booksCache = Array.isArray(options.books) ? options.books : [];

    memberSelect.innerHTML = '<option value="">-- Choose Member --</option>' + membersCache
      .filter(m => m.STATUS === 'Active')
      .map(m => `<option value="${m.MEMBER_ID}">${escapeHtml(m.FULL_NAME)} (${escapeHtml(m.MEMBER_CODE)})</option>`)
      .join('');

    bookSelect.innerHTML = '<option value="">-- Choose Book --</option>' + booksCache
      .map(b => `<option value="${b.BOOK_ID}" data-stock="${b.AVAILABLE_QTY}">${escapeHtml(b.TITLE)} (Available: ${b.AVAILABLE_QTY})</option>`)
      .join('');

    bookSelect.addEventListener('change', () => {
      const selected = bookSelect.options[bookSelect.selectedIndex];
      const stock = selected ? Number(selected.dataset.stock || 0) : 0;
      const notice = document.getElementById('resBookStockNotice');
      if (notice) {
        if (!bookSelect.value) {
          notice.textContent = 'Select a book to check available copies.';
          notice.className = 'form-text small';
        } else if (stock > 0) {
          notice.innerHTML = `<span class="text-success"><i class="fa-solid fa-circle-check me-1"></i>${stock} cop${stock > 1 ? 'ies' : 'y'} currently available in stock.</span>`;
        } else {
          notice.innerHTML = `<span class="text-warning"><i class="fa-solid fa-triangle-exclamation me-1"></i>Currently 0 available copies. Reservation will queue until a copy is returned.</span>`;
        }
      }
    });

    const reservationParams = new URLSearchParams(window.location.search);
    const requestedBookId = reservationParams.get('bookId');
    if (requestedBookId && booksCache.some(book => String(book.BOOK_ID) === requestedBookId)) {
      bookSelect.value = requestedBookId;
      bookSelect.dispatchEvent(new Event('change'));
      if (reservationParams.get('reserve') === '1' && canAddReservations) {
        bootstrap.Modal.getOrCreateInstance(document.getElementById('newReservationModal')).show();
      }
    }
  } catch (err) {
    console.warn('Failed to load dropdown data:', err);
  }
}

// Create new reservation form submit
document.getElementById('newReservationForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!canAddReservations) return;
  const memberId = document.getElementById('resMemberSelect').value;
  const bookId = document.getElementById('resBookSelect').value;
  const notes = document.getElementById('resNotesInput').value.trim();
  const msgEl = document.getElementById('newReservationMsg');
  const submitBtn = document.getElementById('submitResBtn');

  submitBtn.disabled = true;
  submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-1"></i> Submitting...`;
  msgEl.innerHTML = '';

  const res = await api.post('/api/reservations', { member_id: memberId, book_id: bookId, notes });
  submitBtn.disabled = false;
  submitBtn.innerHTML = `<i class="fa-solid fa-check me-1"></i>Submit Reservation`;

  if (res.error) {
    msgEl.innerHTML = `<div class="alert alert-danger py-2 px-3 small">${escapeHtml(res.message || res.error)}</div>`;
  } else {
    msgEl.innerHTML = `<div class="alert alert-success py-2 px-3 small">${escapeHtml(res.message)}</div>`;
    setTimeout(() => {
      bootstrap.Modal.getInstance(document.getElementById('newReservationModal'))?.hide();
      msgEl.innerHTML = '';
      e.target.reset();
      loadStats();
      loadReservations(1);
    }, 1000);
  }
});

// Search & Filter event listeners
let searchDebounce;
searchInput?.addEventListener('input', () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => loadReservations(1), 300);
});

statusFilter?.addEventListener('change', () => loadReservations(1));
refreshBtn?.addEventListener('click', () => {
  loadStats();
  loadReservations(currentPage);
});

document.addEventListener('DOMContentLoaded', initPage);
