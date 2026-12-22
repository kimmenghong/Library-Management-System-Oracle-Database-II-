/**
 * Fines & Payments Module - Semester 2 Upgrade
 * Features:
 * - Server-side pagination and multi-attribute search
 * - Date range filtering and status toggles
 * - Payment collection modal with confirmation and payment method tracking
 * - Duplicate payment prevention
 * - Printable payment receipt modal
 */

protectPage();
renderLogout();

let currentPage = 1;
let currentLimit = 25;
let currentSearch = '';
let currentStatus = 'UNPAID';
let currentStartDate = '';
let currentEndDate = '';

let collectModalInstance = null;
let receiptModalInstance = null;
let activeRowData = null;

const finesTableBody = document.querySelector('#finesMasterTable tbody');
const fineSearch = document.getElementById('fineSearch');
const statusFilter = document.getElementById('statusFilter');
const fineStartDate = document.getElementById('fineStartDate');
const fineEndDate = document.getElementById('fineEndDate');
const applyFilterBtn = document.getElementById('applyFilterBtn');
const resetFilterBtn = document.getElementById('resetFilterBtn');
const fineMessage = document.getElementById('fineMessage');
const modalPaymentMessage = document.getElementById('modalPaymentMessage');

document.addEventListener('DOMContentLoaded', async () => {
  if (typeof bootstrap !== 'undefined') {
    const payModalEl = document.getElementById('collectPaymentModal');
    if (payModalEl) collectModalInstance = new bootstrap.Modal(payModalEl);

    const rcptModalEl = document.getElementById('receiptModal');
    if (rcptModalEl) receiptModalInstance = new bootstrap.Modal(rcptModalEl);
  }

  setupEventListeners();
  await loadFinesData();
});

function setupEventListeners() {
  document.getElementById('printReceiptBtn')?.addEventListener('click', () => {
    window.print();
  });

  // Search input debounce
  let searchTimer;
  fineSearch?.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      currentSearch = e.target.value.trim();
      currentPage = 1;
      loadFinesData();
    }, 400);
  });

  // Status Filter
  statusFilter?.addEventListener('change', (e) => {
    currentStatus = e.target.value;
    currentPage = 1;
    loadFinesData();
  });

  // Apply Filter Button
  applyFilterBtn?.addEventListener('click', () => {
    currentStartDate = fineStartDate?.value || '';
    currentEndDate = fineEndDate?.value || '';
    currentPage = 1;
    loadFinesData();
  });

  // Reset Filter Button
  resetFilterBtn?.addEventListener('click', () => {
    if (fineSearch) fineSearch.value = '';
    if (statusFilter) statusFilter.value = 'ALL';
    if (fineStartDate) fineStartDate.value = '';
    if (fineEndDate) fineEndDate.value = '';
    currentSearch = '';
    currentStatus = 'ALL';
    currentStartDate = '';
    currentEndDate = '';
    currentPage = 1;
    loadFinesData();
  });

  // Collect Payment Form Submit
  const payForm = document.getElementById('collectPaymentForm');
  payForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await handlePaymentSubmit();
  });
}

async function loadFinesData() {
  if (!finesTableBody) return;
  finesTableBody.innerHTML = `<tr><td colspan="9" class="text-center py-4 text-muted"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading fines records...</td></tr>`;

  try {
    const queryParams = new URLSearchParams({
      page: currentPage,
      limit: currentLimit,
      search: currentSearch,
      status: currentStatus,
      start_date: currentStartDate,
      end_date: currentEndDate
    });

    const [finesRes, statsRes] = await Promise.all([
      api.get(`/api/payments?${queryParams.toString()}`),
      api.get('/api/payments/stats')
    ]);

    updateMetrics(statsRes);

    let rows = [];
    let pagination = null;
    if (finesRes && finesRes.data && finesRes.pagination) {
      rows = finesRes.data;
      pagination = finesRes.pagination;
    } else if (Array.isArray(finesRes)) {
      rows = finesRes;
    }

    renderFinesTable(rows);

    if (pagination) {
      renderPagination(pagination);
    } else {
      const infoEl = document.getElementById('paginationInfo');
      if (infoEl) infoEl.textContent = `Total: ${rows.length} records`;
      const ctrlEl = document.getElementById('paginationControls');
      if (ctrlEl) ctrlEl.innerHTML = '';
    }
  } catch (err) {
    console.error('Failed to load fines data:', err);
    finesTableBody.innerHTML = `<tr><td colspan="9" class="text-center text-danger py-4">Failed to load fines: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function updateMetrics(stats) {
  if (!stats) return;

  const unpaidAmt = Number(stats.UNPAID_AMOUNT || 0);
  const unpaidCnt = Number(stats.UNPAID_COUNT || 0);
  const paidAmt = Number(stats.PAID_AMOUNT || 0);
  const paidCnt = Number(stats.PAID_COUNT || 0);
  const totalCnt = Number(stats.TOTAL_FINE_RECORDS || 0);

  const elUnpaidAmt = document.getElementById('totalUnpaidAmount');
  const elUnpaidCnt = document.getElementById('totalUnpaidCount');
  const elPaidAmt = document.getElementById('totalPaidAmount');
  const elPaidCnt = document.getElementById('totalPaidCount');
  const elTotalRec = document.getElementById('totalFineRecords');

  if (elUnpaidAmt) elUnpaidAmt.textContent = `$${unpaidAmt.toFixed(2)}`;
  if (elUnpaidCnt) elUnpaidCnt.textContent = `${unpaidCnt} open record${unpaidCnt === 1 ? '' : 's'}`;
  if (elPaidAmt) elPaidAmt.textContent = `$${paidAmt.toFixed(2)}`;
  if (elPaidCnt) elPaidCnt.textContent = `${paidCnt} settled`;
  if (elTotalRec) elTotalRec.textContent = totalCnt;
}

function renderFinesTable(rows) {
  if (!finesTableBody) return;

  const metaEl = document.getElementById('tableRecordMeta');
  if (metaEl) metaEl.textContent = `${rows.length} records displayed`;

  if (!rows || rows.length === 0) {
    finesTableBody.innerHTML = `<tr><td colspan="9" class="text-center py-5 text-muted">
      <i class="fa-solid fa-receipt fa-2x mb-2 d-block text-secondary"></i>No fines records found matching your filter.
    </td></tr>`;
    return;
  }

  finesTableBody.innerHTML = rows.map(r => {
    const isUnpaid = String(r.PAYMENT_STATUS || r.FINE_STATUS || '').toLowerCase() === 'unpaid';
    const statusBadge = isUnpaid
      ? `<span class="badge bg-danger bg-opacity-10 text-danger border border-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i>Unpaid</span>`
      : `<span class="badge bg-success bg-opacity-10 text-success border border-success"><i class="fa-solid fa-circle-check me-1"></i>Paid</span>`;

    const amt = Number(r.AMOUNT || r.FINE_AMOUNT || 0);
    const cleanBarcode = String(r.ITEM_BARCODE || '').replace(/^(COPY|BOOK)-/i, '');

    const settlementInfo = !isUnpaid
      ? `<div class="small text-success"><i class="fa-solid fa-check me-1"></i>${formatDate(r.PAID_AT)}</div>
         <div class="small text-muted">${escapeHtml(r.PAYMENT_METHOD || 'Cash')} &bull; ${escapeHtml(r.PAID_BY_USER || 'Staff')}</div>`
      : `<span class="text-muted small">Pending payment</span>`;

    const actionBtn = isUnpaid
      ? `<button type="button" class="btn btn-sm btn-success pay-fine-btn py-1 px-2" data-id="${r.FINE_ID || r.PAYMENT_ID}" title="Collect Fine Payment">
           <i class="fa-solid fa-cash-register me-1"></i>Collect
         </button>`
      : `<button type="button" class="btn btn-sm btn-outline-secondary view-rcpt-btn py-1 px-2" data-id="${r.FINE_ID || r.PAYMENT_ID}" title="View Receipt">
           <i class="fa-solid fa-receipt me-1"></i>Receipt
         </button>`;

    return `
      <tr>
        <td class="ps-3"><span class="badge bg-light text-dark border font-monospace">#${r.FINE_ID || r.PAYMENT_ID}</span></td>
        <td>
          <div class="fw-semibold text-dark">${escapeHtml(r.MEMBER_NAME || 'Unknown Member')}</div>
          <small class="text-muted font-monospace">${escapeHtml(r.MEMBER_CODE || '')}</small>
        </td>
        <td>
          <div class="fw-semibold text-dark">${escapeHtml(r.BOOK_TITLE || 'Untitled')}</div>
          <small class="text-muted font-monospace">${escapeHtml(cleanBarcode)}</small>
        </td>
        <td><span class="badge bg-light text-dark border font-monospace">#${r.BORROW_ID || '-'}</span></td>
        <td><strong class="fs-6 ${isUnpaid ? 'text-danger' : 'text-success'}">$${amt.toFixed(2)}</strong></td>
        <td><span class="small text-muted">${formatDate(r.PAYMENT_DATE || r.CREATED_AT)}</span></td>
        <td>${statusBadge}</td>
        <td>${settlementInfo}</td>
        <td class="text-end pe-3">${actionBtn}</td>
      </tr>
    `;
  }).join('');

  attachActionHandlers(rows);
}

function attachActionHandlers(rows) {
  // Collect Fine Handler
  document.querySelectorAll('.pay-fine-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const fineId = Number(btn.dataset.id);
      const row = rows.find(r => (r.FINE_ID || r.PAYMENT_ID) === fineId);
      if (row) openCollectModal(row);
    });
  });

  // Receipt Handler
  document.querySelectorAll('.view-rcpt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const fineId = Number(btn.dataset.id);
      const row = rows.find(r => (r.FINE_ID || r.PAYMENT_ID) === fineId);
      if (row) openReceiptModal(row);
    });
  });
}

function openCollectModal(row) {
  activeRowData = row;
  if (!collectModalInstance) return;

  const fineId = row.FINE_ID || row.PAYMENT_ID;
  const amt = Number(row.AMOUNT || row.FINE_AMOUNT || 0);

  document.getElementById('pay_fine_id').value = fineId;
  document.getElementById('modalFineRef').textContent = `#${fineId} (Borrow #${row.BORROW_ID || '-'})`;
  document.getElementById('modalMemberName').textContent = `${row.MEMBER_NAME || 'Unknown'} (${row.MEMBER_CODE || ''})`;
  document.getElementById('modalBookTitle').textContent = row.BOOK_TITLE || 'Book';
  document.getElementById('modalFineAmount').textContent = `$${amt.toFixed(2)}`;
  document.getElementById('confirmAmountText').textContent = `$${amt.toFixed(2)}`;

  const currentUser = api.getUser();
  const staffInput = document.getElementById('modalCashierStaff');
  if (staffInput) {
    const cashier = currentUser?.full_name || currentUser?.username || 'Staff';
    const userId = Number(currentUser?.user_id);
    staffInput.value = Number.isSafeInteger(userId) && userId > 0
      ? `${cashier} (ID #${userId})`
      : cashier;
  }

  const check = document.getElementById('confirmPaymentCheck');
  if (check) check.checked = false;

  if (modalPaymentMessage) modalPaymentMessage.innerHTML = '';
  collectModalInstance.show();
}

async function handlePaymentSubmit() {
  const fineId = document.getElementById('pay_fine_id')?.value;
  const method = document.getElementById('modalPaymentMethod')?.value || 'Cash';
  const notes = document.getElementById('modalPaymentNotes')?.value.trim() || 'Fine collected at circulation desk';
  const submitBtn = document.getElementById('confirmPayBtn');

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-1"></i>Collecting...`;
  }

  try {
    const payload = {
      payment_status: 'Paid',
      payment_method: method,
      notes: notes
    };

    const res = await api.put(`/api/payments/${fineId}/status`, payload);

    if (res.error || res.message?.toLowerCase().includes('failed') || res.message?.toLowerCase().includes('already been paid')) {
      showModalMessage(res.error || res.message, 'danger');
    } else {
      showModalMessage('Payment successfully collected and settled!', 'success');
      setTimeout(async () => {
        if (collectModalInstance) collectModalInstance.hide();
        await loadFinesData();
      }, 700);
    }
  } catch (err) {
    showModalMessage(err.message || 'Payment processing failed.', 'danger');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="fa-solid fa-check me-1"></i>Confirm & Collect Fine`;
    }
  }
}

function showModalMessage(msg, type = 'info') {
  if (!modalPaymentMessage) return;
  modalPaymentMessage.innerHTML = `<div class="alert alert-${type} alert-dismissible fade show py-2 mb-0" role="alert">
    ${escapeHtml(msg)}
  </div>`;
}

function openReceiptModal(row) {
  if (!receiptModalInstance) return;
  const amt = Number(row.AMOUNT || row.FINE_AMOUNT || 0);
  const cleanBarcode = String(row.ITEM_BARCODE || '').replace(/^(COPY|BOOK)-/i, '');

  document.getElementById('rcptFineId').textContent = `#${row.FINE_ID || row.PAYMENT_ID}`;
  document.getElementById('rcptBorrowId').textContent = `#${row.BORROW_ID || '-'}`;
  document.getElementById('rcptMember').textContent = `${row.MEMBER_NAME} (${row.MEMBER_CODE || ''})`;
  document.getElementById('rcptBookTitle').textContent = row.BOOK_TITLE || '-';
  document.getElementById('rcptBarcode').textContent = cleanBarcode;
  document.getElementById('rcptDueDate').textContent = formatDate(row.DUE_DATE);
  document.getElementById('rcptPaidDate').textContent = formatDate(row.PAID_AT || row.PAYMENT_DATE);
  document.getElementById('rcptMethod').textContent = row.PAYMENT_METHOD || 'Cash';
  document.getElementById('rcptCashier').textContent = row.PAID_BY_USER || 'Circulation Desk';
  document.getElementById('rcptAmount').textContent = `$${amt.toFixed(2)}`;

  receiptModalInstance.show();
}

function renderPagination(pagination) {
  const { total, page, limit, totalPages } = pagination;
  const startItem = total === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(page * limit, total);

  const infoEl = document.getElementById('paginationInfo');
  if (infoEl) {
    infoEl.textContent = `Showing ${startItem} to ${endItem} of ${total} records`;
  }

  const controls = document.getElementById('paginationControls');
  if (!controls) return;

  let html = '';
  html += `<li class="page-item ${page <= 1 ? 'disabled' : ''}">
    <button class="page-link" onclick="changePage(${page - 1})"><i class="fa-solid fa-chevron-left"></i></button>
  </li>`;

  let startPage = Math.max(1, page - 2);
  let endPage = Math.min(totalPages, startPage + 4);
  if (endPage - startPage < 4) {
    startPage = Math.max(1, endPage - 4);
  }

  for (let i = startPage; i <= endPage; i++) {
    html += `<li class="page-item ${i === page ? 'active' : ''}">
      <button class="page-link" onclick="changePage(${i})">${i}</button>
    </li>`;
  }

  html += `<li class="page-item ${page >= totalPages ? 'disabled' : ''}">
    <button class="page-link" onclick="changePage(${page + 1})"><i class="fa-solid fa-chevron-right"></i></button>
  </li>`;

  controls.innerHTML = html;
}

window.changePage = function(newPage) {
  if (newPage < 1) return;
  currentPage = newPage;
  loadFinesData();
};

function formatDate(isoStr) {
  if (!isoStr) return '-';
  try {
    const d = new Date(isoStr);
    return isNaN(d.getTime()) ? String(isoStr).substring(0, 10) : d.toISOString().split('T')[0];
  } catch (e) {
    return String(isoStr);
  }
}

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
