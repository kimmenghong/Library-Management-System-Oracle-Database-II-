/**
 * Return Desk Module - Semester 2 Upgrade
 * Features:
 * - Live lookup by barcode or borrow ID
 * - Real-time overdue fine calculations ($1.00/day default)
 * - Condition tracking upon return
 * - Pre-population from URL parameters
 * - Active loans and recent return histories
 */

protectPage();
renderLogout();

let allPendingLoans = [];
let allRecentReturns = [];
let activeLookupData = null;
let returnInFlight = false;

const barcodeInput = document.getElementById('item_barcode');
const borrowIdInput = document.getElementById('borrow_id');
const conditionSelect = document.getElementById('condition_status');
const noteInput = document.getElementById('note');
const returnForm = document.getElementById('returnForm');
const returnMessage = document.getElementById('returnMessage');
const loanSummaryBox = document.getElementById('loanSummaryBox');
const submitBtn = document.getElementById('submitReturnBtn');

document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  await loadReturnData();
  checkUrlParams();
});

function checkUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const borrowId = params.get('borrow_id');
  const barcode = params.get('barcode');

  if (borrowId && borrowIdInput) {
    borrowIdInput.value = borrowId;
    lookupLoan({ borrow_id: borrowId });
  } else if (barcode && barcodeInput) {
    barcodeInput.value = barcode;
    lookupLoan({ barcode: barcode });
  }
}

function setupEventListeners() {
  // Barcode lookup trigger
  let barcodeTimer;
  barcodeInput?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      clearTimeout(barcodeTimer);
      const val = barcodeInput.value.trim();
      if (val) lookupLoan({ barcode: val });
    }
  });
  barcodeInput?.addEventListener('input', () => {
    clearTimeout(barcodeTimer);
    barcodeTimer = setTimeout(() => {
      const val = barcodeInput.value.trim();
      if (val) lookupLoan({ barcode: val });
      else resetSummaryBox();
    }, 450);
  });
  document.getElementById('lookupBarcodeBtn')?.addEventListener('click', () => {
    const val = barcodeInput.value.trim();
    if (val) lookupLoan({ barcode: val });
  });

  // Borrow ID lookup trigger
  let idTimer;
  borrowIdInput?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      clearTimeout(idTimer);
      const val = borrowIdInput.value.trim();
      if (val) lookupLoan({ borrow_id: val });
    }
  });
  borrowIdInput?.addEventListener('input', () => {
    clearTimeout(idTimer);
    idTimer = setTimeout(() => {
      const val = borrowIdInput.value.trim();
      if (val) lookupLoan({ borrow_id: val });
      else resetSummaryBox();
    }, 450);
  });
  document.getElementById('lookupBorrowIdBtn')?.addEventListener('click', () => {
    const val = borrowIdInput.value.trim();
    if (val) lookupLoan({ borrow_id: val });
  });

  // Reset button
  document.getElementById('resetReturnFormBtn')?.addEventListener('click', () => {
    resetSummaryBox();
    if (returnMessage) returnMessage.innerHTML = '';
  });

  // Submit return
  returnForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await handleReturnSubmit();
  });

  // Filter pending loans
  document.getElementById('pendingFilter')?.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase().trim();
    filterPendingTable(term);
  });

  // Filter recent returns
  document.getElementById('recentFilter')?.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase().trim();
    filterRecentTable(term);
  });
}

async function lookupLoan({ barcode, borrow_id }) {
  try {
    const query = barcode ? `barcode=${encodeURIComponent(barcode)}` : `borrow_id=${borrow_id}`;
    const res = await api.get(`/api/return/lookup?${query}`);

    if (res && res.borrow_id) {
      activeLookupData = res;
      renderLoanSummary(res);
      if (barcode && borrowIdInput) borrowIdInput.value = res.borrow_id;
      if (borrow_id && barcodeInput) barcodeInput.value = res.ITEM_BARCODE;
    } else {
      resetSummaryBox();
      showReturnMessage('No active borrowed record found for this input.', 'warning');
    }
  } catch (err) {
    resetSummaryBox();
    showReturnMessage(err.message || 'Lookup failed. Record may already be returned.', 'danger');
  }
}

function renderLoanSummary(data) {
  if (!loanSummaryBox) return;
  loanSummaryBox.classList.remove('d-none');

  const cover = document.getElementById('sumBookCover');
  if (cover) {
    cover.innerHTML = getBookCoverMarkup(api.getBookCoverUrl({ IMAGE_URL: data.IMAGE_URL }, false), data.BOOK_TITLE);
  }
  document.getElementById('sumBookTitle').textContent = data.BOOK_TITLE || 'Untitled Book';
  document.getElementById('sumBarcode').textContent = data.ITEM_BARCODE || '-';
  document.getElementById('sumMemberName').textContent = data.MEMBER_NAME || 'Unknown Member';
  document.getElementById('sumMemberCode').textContent = data.MEMBER_CODE || '-';
  document.getElementById('sumBorrowDate').textContent = formatDate(data.BORROW_DATE);
  document.getElementById('sumDueDate').textContent = formatDate(data.DUE_DATE);
  document.getElementById('sumReturnDate').textContent = formatDate(data.return_date);

  const lateDays = Number(data.LATE_DAYS || 0);
  const estFine = Number(data.ESTIMATED_FINE || 0);
  const fineBox = document.getElementById('overdueFineAlert');
  const fineText = document.getElementById('sumFineText');

  if (lateDays > 0) {
    fineBox.className = 'p-2 rounded bg-danger bg-opacity-10 border border-danger';
    fineText.className = 'fw-bold text-danger';
    fineText.innerHTML = `<i class="fa-solid fa-triangle-exclamation me-1"></i>Overdue: ${lateDays} days ($${estFine.toFixed(2)} Fine)`;
  } else {
    fineBox.className = 'p-2 rounded bg-success bg-opacity-10 border border-success';
    fineText.className = 'fw-bold text-success';
    fineText.innerHTML = `<i class="fa-solid fa-circle-check me-1"></i>On Time ($0.00 Fine)`;
  }
}

function resetSummaryBox() {
  activeLookupData = null;
  if (loanSummaryBox) loanSummaryBox.classList.add('d-none');
}

async function handleReturnSubmit() {
  if (returnInFlight) return;
  const barcode = barcodeInput?.value.trim();
  const borrowId = borrowIdInput?.value.trim();

  if (!barcode && !borrowId) {
    showReturnMessage('Please provide a book barcode or select a loan from the list.', 'warning');
    return;
  }

  if (!activeLookupData
      || (borrowId && Number(activeLookupData.borrow_id) !== Number(borrowId))
      || (barcode && normalizeReturnBarcode(activeLookupData.ITEM_BARCODE) !== normalizeReturnBarcode(barcode))) {
    showReturnMessage('Look up the active borrowing transaction before confirming its return.', 'warning');
    return;
  }

  const confirmed = window.confirm(
    `Confirm return of "${activeLookupData.BOOK_TITLE || 'this book'}" from ${activeLookupData.MEMBER_NAME || 'the member'}?`
  );
  if (!confirmed) return;

  returnInFlight = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-2"></i>Processing Return...`;
  }
  showReturnMessage('Updating inventory copy and recording transaction in Oracle Database...', 'info');

  try {
    const payload = {
      item_barcode: barcode || null,
      borrow_id: borrowId ? Number(borrowId) : null,
      condition_status: conditionSelect?.value || 'Good',
      note: noteInput?.value.trim() || ''
    };

    const res = await api.post('/api/return', payload);

    if (res.error || res.message?.toLowerCase().includes('failed') || res.message?.toLowerCase().includes('already returned')) {
      showReturnMessage(res.error || res.message, 'danger');
    } else {
      let successMsg = res.message || 'Book returned successfully!';
      if (res.fine && Number(res.fine.amount) > 0) {
        successMsg += ` (Notice: Overdue fine of $${Number(res.fine.amount).toFixed(2)} issued)`;
      }
      showReturnMessage(successMsg, 'success');

      returnForm.reset();
      resetSummaryBox();
      if (conditionSelect) conditionSelect.value = 'Good';
      await loadReturnData();
    }
  } catch (err) {
    showReturnMessage(err.message || 'Return processing encountered an error.', 'danger');
  } finally {
    returnInFlight = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="fa-solid fa-check-double me-1"></i>Confirm & Process Return`;
    }
  }
}

function showReturnMessage(msg, type = 'info') {
  if (!returnMessage) return;
  returnMessage.innerHTML = `
    <div class="alert alert-${type} alert-dismissible fade show py-2 mb-0" role="alert">
      ${escapeHtml(msg)}
      <button type="button" class="btn-close py-2" data-bs-dismiss="alert"></button>
    </div>
  `;
}

async function loadReturnData() {
  try {
    const [borrowedRows, returnRows] = await Promise.all([
      api.get('/api/borrow/history'),
      api.get('/api/dashboard/recent-returns')
    ]);

    allPendingLoans = Array.isArray(borrowedRows)
      ? borrowedRows.filter(r => (r.STATUS || '').toLowerCase() !== 'returned')
      : [];
    allRecentReturns = Array.isArray(returnRows) ? returnRows : [];

    renderPendingTable(allPendingLoans);
    renderRecentTable(allRecentReturns);
  } catch (err) {
    console.error('Failed to load return desk tables:', err);
  }
}

function renderPendingTable(rows) {
  const tbody = document.querySelector('#pendingReturnTable tbody');
  const meta = document.getElementById('pendingReturnMeta');
  if (!tbody) return;

  if (meta) meta.textContent = rows.length;

  if (!rows || rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">No active loans waiting for return.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(r => {
    const isOverdue = (r.STATUS || '').toLowerCase() === 'overdue';
    const statusBadge = isOverdue
      ? `<span class="badge bg-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i>Overdue</span>`
      : `<span class="badge bg-primary">Borrowed</span>`;

    const cleanBarcode = String(r.ITEM_BARCODE || '').replace(/^(COPY|BOOK)-/i, '');

    return `
      <tr>
        <td class="ps-3"><span class="badge bg-light text-dark border font-monospace">#${r.BORROW_ID}</span></td>
        <td>
          <div class="fw-semibold text-dark">${escapeHtml(r.MEMBER_NAME || '')}</div>
          <small class="text-muted">ID #${r.MEMBER_ID || '-'}</small>
        </td>
        <td class="fw-semibold text-dark">${escapeHtml(r.TITLE || 'Untitled')}</td>
        <td><span class="badge bg-light text-dark border font-monospace">${escapeHtml(cleanBarcode)}</span></td>
        <td class="${isOverdue ? 'text-danger fw-bold' : ''}">${formatDate(r.DUE_DATE)}</td>
        <td>${statusBadge}</td>
        <td class="text-end pe-3">
          <button type="button" class="btn btn-sm btn-primary py-0 px-2 select-loan-btn"
            data-id="${r.BORROW_ID}"
            data-barcode="${escapeHtml(cleanBarcode)}">
            Select
          </button>
        </td>
      </tr>
    `;
  }).join('');

  document.querySelectorAll('.select-loan-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const barcode = btn.dataset.barcode;
      if (borrowIdInput) borrowIdInput.value = id;
      if (barcodeInput) barcodeInput.value = barcode;
      lookupLoan({ borrow_id: id });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function renderRecentTable(rows) {
  const tbody = document.querySelector('#returnHistoryTable tbody');
  const meta = document.getElementById('recentReturnMeta');
  if (!tbody) return;

  if (meta) meta.textContent = rows.length;

  if (!rows || rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-muted">No return transactions recorded yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(r => {
    const cleanBarcode = String(r.ITEM_BARCODE || '').replace(/^(COPY|BOOK)-/i, '');
    const fineAmt = r.FINE_AMOUNT === null || r.FINE_AMOUNT === undefined ? null : Number(r.FINE_AMOUNT);
    const finePaid = String(r.FINE_STATUS || '').trim().toLowerCase() === 'paid';
    const fineBadge = fineAmt === null
      ? `<span class="text-muted">-</span>`
      : fineAmt > 0
        ? `<span class="badge ${finePaid ? 'bg-success' : 'bg-danger'}">$${fineAmt.toFixed(2)} ${finePaid ? 'Paid' : 'Unpaid'}</span>`
        : `<span class="badge bg-light text-muted border">$0.00</span>`;

    return `
      <tr>
        <td class="ps-3">
          <strong class="d-block text-dark small text-truncate" style="max-width: 140px;">${escapeHtml(r.TITLE || 'Untitled')}</strong>
          <span class="text-muted small">Return #${r.RETURN_ID}</span>
        </td>
        <td><span class="badge bg-light text-dark border font-monospace">${escapeHtml(cleanBarcode)}</span></td>
        <td class="small">${formatDate(r.RETURN_DATE)}</td>
        <td><span class="badge bg-light text-dark border">${escapeHtml(r.CONDITION_STATUS || 'Good')}</span></td>
        <td class="text-end pe-3">${fineBadge}</td>
      </tr>
    `;
  }).join('');
}

function filterPendingTable(term) {
  if (!term) {
    renderPendingTable(allPendingLoans);
    return;
  }
  const filtered = allPendingLoans.filter(r =>
    String(r.MEMBER_NAME || '').toLowerCase().includes(term) ||
    String(r.TITLE || '').toLowerCase().includes(term) ||
    String(r.ITEM_BARCODE || '').toLowerCase().includes(term) ||
    String(r.BORROW_ID || '').toLowerCase().includes(term)
  );
  renderPendingTable(filtered);
}

function filterRecentTable(term) {
  if (!term) {
    renderRecentTable(allRecentReturns);
    return;
  }
  const filtered = allRecentReturns.filter(r =>
    String(r.TITLE || '').toLowerCase().includes(term) ||
    String(r.ITEM_BARCODE || '').toLowerCase().includes(term) ||
    String(r.RETURN_ID || '').toLowerCase().includes(term)
  );
  renderRecentTable(filtered);
}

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

function normalizeReturnBarcode(value) {
  return String(value || '').trim().toUpperCase().replace(/^(COPY|BOOK)-/, '');
}
