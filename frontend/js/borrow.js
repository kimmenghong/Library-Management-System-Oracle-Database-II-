/**
 * Borrow Module - Semester 2 Upgrade
 * Features:
 * - Session-based librarian identification
 * - Instant member and book copy live validation previews
 * - Real-time quota check & due-date calculation
 * - Integration with return desk and history filtering
 */

protectPage();
renderLogout();

let currentUser = null;
let selectedMemberId = null;
let activeMemberData = null;
let activeBookData = null;
let selectedMemberLookupValue = '';
let selectedBarcodeValue = '';
let currentDurationDays = 7;
let maxBorrowLimit = 3;
let allBorrowHistory = [];
let borrowInFlight = false;

const borrowMessage = document.getElementById('borrowMessage');
const memberInput = document.getElementById('member_input');
const barcodeInput = document.getElementById('item_barcode');
const borrowForm = document.getElementById('borrowForm');
const submitBtn = document.getElementById('submitBorrowBtn');
const historyTableBody = document.querySelector('#borrowHistoryTable tbody');
const dashboardTableBody = document.querySelector('#borrowDashboardTable tbody');

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = api.getUser();
  displayLibrarianIdentity();
  calculateDefaultDueDate();
  setupEventListeners();
  await loadBorrowData();
});

function displayLibrarianIdentity() {
  const badge = document.getElementById('staffIdentityBadge');
  if (badge && currentUser) {
    const role = currentUser.role || 'Staff';
    const name = currentUser.full_name || currentUser.username || 'Librarian';
    badge.innerHTML = `<i class="fa-solid fa-user-check me-1"></i>Librarian: <strong>${escapeHtml(name)}</strong> (${escapeHtml(role)})`;
  }
}

function calculateDefaultDueDate(days = 7) {
  currentDurationDays = days;
  const due = new Date();
  due.setDate(due.getDate() + days);
  const displayEl = document.getElementById('displayDueDate');
  const durationEl = document.getElementById('displayLoanDuration');
  if (displayEl) {
    displayEl.textContent = due.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
  }
  if (durationEl) {
    durationEl.textContent = `${days} Days`;
  }
}

function setupEventListeners() {
  // Member lookup trigger
  let memberTimer;
  memberInput?.addEventListener('input', () => {
    selectedMemberId = null;
    activeMemberData = null;
    document.getElementById('memberPreviewBox')?.classList.add('d-none');
    clearTimeout(memberTimer);
    memberTimer = setTimeout(lookupMember, 400);
  });
  document.getElementById('lookupMemberBtn')?.addEventListener('click', lookupMember);
  memberInput?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      clearTimeout(memberTimer);
      lookupMember();
    }
  });

  // Barcode lookup trigger
  let barcodeTimer;
  barcodeInput?.addEventListener('input', () => {
    activeBookData = null;
    document.getElementById('bookPreviewBox')?.classList.add('d-none');
    clearTimeout(barcodeTimer);
    barcodeTimer = setTimeout(lookupBarcode, 400);
  });
  document.getElementById('lookupBarcodeBtn')?.addEventListener('click', lookupBarcode);
  barcodeInput?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      clearTimeout(barcodeTimer);
      lookupBarcode();
    }
  });

  // Borrow Form Submit
  borrowForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await handleBorrowSubmit();
  });

  // History search filter
  document.getElementById('borrowHistorySearch')?.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase().trim();
    filterHistoryTable(term);
  });

  // Refresh history button
  document.getElementById('refreshHistoryBtn')?.addEventListener('click', async () => {
    await loadBorrowData();
  });
}

async function lookupMember() {
  const raw = memberInput?.value.trim();
  const box = document.getElementById('memberPreviewBox');
  if (!raw) {
    if (box) box.classList.add('d-none');
    selectedMemberId = null;
    activeMemberData = null;
    selectedMemberLookupValue = '';
    return;
  }

  selectedMemberId = null;
  activeMemberData = null;
  selectedMemberLookupValue = '';
  try {
    const isIdNum = /^\d+$/.test(raw);
    const query = isIdNum ? `member_id=${raw}` : `member_code=${encodeURIComponent(raw)}`;
    const preview = await api.get(`/api/borrow/preview?${query}`);

    if (preview && preview.settings) {
      maxBorrowLimit = preview.settings.maxBorrowLimit || 3;
      if (preview.settings.borrowDurationDays) {
        calculateDefaultDueDate(preview.settings.borrowDurationDays);
      }
      const maxLoansEl = document.getElementById('policyMaxLoans');
      const loanDaysEl = document.getElementById('policyLoanDays');
      const fineRateEl = document.getElementById('policyFineRate');
      if (maxLoansEl) maxLoansEl.textContent = `${maxBorrowLimit} books`;
      if (loanDaysEl) loanDaysEl.textContent = `${currentDurationDays} days`;
      if (fineRateEl) fineRateEl.textContent = `$${Number(preview.settings.finePerLateDay || 0).toFixed(2)}`;
    }

    if (preview && preview.member) {
      const m = preview.member;
      activeMemberData = m;
      selectedMemberId = m.MEMBER_ID;
      selectedMemberLookupValue = raw.toLowerCase();

      box.classList.remove('d-none');
      document.getElementById('prevMemberName').textContent = `${m.FULL_NAME} (#${m.MEMBER_CODE || m.MEMBER_ID})`;
      document.getElementById('prevMemberInfo').textContent = `Member code: ${m.MEMBER_CODE || '-'}`;

      const isAct = (m.STATUS || '').toLowerCase() === 'active';
      const statusBadge = document.getElementById('prevMemberStatusBadge');
      statusBadge.className = isAct ? 'badge bg-success' : 'badge bg-danger';
      statusBadge.textContent = m.STATUS;

      const activeBorrows = Number(m.ACTIVE_BORROWS || 0);
      document.getElementById('prevActiveBorrows').textContent = activeBorrows;
      document.getElementById('prevMaxQuota').textContent = maxBorrowLimit;

      const quotaEl = document.getElementById('prevQuotaStatus');
      if (!isAct) {
        quotaEl.className = 'text-danger fw-bold';
        quotaEl.textContent = 'Account Inactive (Borrowing Blocked)';
      } else if (activeBorrows >= maxBorrowLimit) {
        quotaEl.className = 'text-danger fw-bold';
        quotaEl.textContent = 'Quota Limit Reached!';
      } else {
        quotaEl.className = 'text-success fw-bold';
        quotaEl.textContent = `${maxBorrowLimit - activeBorrows} loan slot(s) remaining`;
      }
    } else {
      selectedMemberId = null;
      box.classList.remove('d-none');
      document.getElementById('prevMemberName').textContent = 'Member Not Found';
      document.getElementById('prevMemberInfo').textContent = 'Please verify member code or register as a new member.';
      document.getElementById('prevMemberStatusBadge').className = 'badge bg-secondary';
      document.getElementById('prevMemberStatusBadge').textContent = 'Not Found';
      document.getElementById('prevQuotaStatus').textContent = '-';
    }
  } catch (err) {
    console.error('Member lookup error:', err);
  }
}

async function lookupBarcode() {
  const barcode = barcodeInput?.value.trim();
  const box = document.getElementById('bookPreviewBox');
  if (!barcode) {
    if (box) box.classList.add('d-none');
    activeBookData = null;
    selectedBarcodeValue = '';
    return;
  }

  activeBookData = null;
  selectedBarcodeValue = '';
  try {
    const preview = await api.get(`/api/borrow/preview?barcode=${encodeURIComponent(barcode)}`);
    if (barcodeInput?.value.trim() !== barcode) return;
    if (preview?.error) throw new Error(preview.message || preview.error);
    if (preview && preview.book) {
      const b = preview.book;
      activeBookData = b;
      selectedBarcodeValue = normalizeBorrowBarcode(barcode);
      box.classList.remove('d-none');
      document.getElementById('prevBookTitle').textContent = b.TITLE || 'Untitled Book';
      document.getElementById('prevBookMeta').textContent = `Author: ${b.AUTHOR_NAME || 'Unknown'} | ISBN: ${b.ISBN || 'N/A'}`;
      document.getElementById('prevShelfLocation').textContent = b.SHELF_LOCATION || 'General';
      document.getElementById('prevCondition').textContent = b.BOOK_CONDITION || 'Good';

      const coverContainer = document.getElementById('prevBookCover');
      coverContainer.innerHTML = getBookCoverMarkup(api.assetUrl(b.IMAGE_URL), b.TITLE);

      const copyBadge = document.getElementById('prevCopyStatusBadge');
      const isAvail = (b.ITEM_STATUS || '').toLowerCase() === 'available';
      if (isAvail) {
        copyBadge.className = 'badge bg-success';
        copyBadge.innerHTML = '<i class="fa-solid fa-check me-1"></i>Available';
      } else {
        copyBadge.className = 'badge bg-danger';
        copyBadge.innerHTML = `<i class="fa-solid fa-ban me-1"></i>${escapeHtml(b.ITEM_STATUS)}`;
      }
    } else {
      box.classList.remove('d-none');
      document.getElementById('prevBookTitle').textContent = 'Barcode Not Found';
      document.getElementById('prevBookMeta').textContent = 'No physical copy matching this barcode was found in inventory.';
      document.getElementById('prevShelfLocation').textContent = '-';
      document.getElementById('prevCondition').textContent = '-';
      document.getElementById('prevCopyStatusBadge').className = 'badge bg-secondary';
      document.getElementById('prevCopyStatusBadge').textContent = 'Unknown';
    }
  } catch (err) {
    if (barcodeInput?.value.trim() !== barcode) return;
    activeBookData = null;
    selectedBarcodeValue = '';
    box?.classList.add('d-none');
    showBorrowMessage(err.message || 'Book lookup failed. Please try again.', 'danger');
    console.error('Barcode lookup error:', err);
  }
}

async function handleBorrowSubmit() {
  if (borrowInFlight) return;
  const memberLookupValue = memberInput?.value.trim().toLowerCase();
  const barcode = barcodeInput?.value.trim();
  if (!selectedMemberId || !activeMemberData || memberLookupValue !== selectedMemberLookupValue) {
    showBorrowMessage('Search and verify the member before issuing a loan.', 'warning');
    return;
  }
  if (!activeBookData || normalizeBorrowBarcode(barcode) !== selectedBarcodeValue) {
    showBorrowMessage('Scan and verify the book copy barcode before issuing a loan.', 'warning');
    return;
  }
  if (String(activeMemberData.STATUS || '').toLowerCase() !== 'active') {
    showBorrowMessage('This member account is inactive and cannot borrow books.', 'danger');
    return;
  }
  if (Number(activeMemberData.ACTIVE_BORROWS || 0) >= maxBorrowLimit) {
    showBorrowMessage(`This member has reached the borrowing limit of ${maxBorrowLimit} books.`, 'danger');
    return;
  }
  if (String(activeBookData.ITEM_STATUS || '').toLowerCase() !== 'available') {
    showBorrowMessage('This copy is not available to borrow.', 'danger');
    return;
  }

  const confirmed = window.confirm(
    `Issue "${activeBookData.TITLE || 'this book'}" to ${activeMemberData.FULL_NAME || 'this member'} (${activeMemberData.MEMBER_CODE || selectedMemberId})?`
  );
  if (!confirmed) return;

  borrowInFlight = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-2"></i>Validating & Issuing Loan...`;
  }
  showBorrowMessage('Verifying loan policy with Oracle Database...', 'info');

  try {
    const response = await api.post('/api/borrow', {
      item_barcode: barcode,
      member_id: selectedMemberId
    });

    if (response.error || response.message?.toLowerCase().includes('failed') || response.message?.toLowerCase().includes('not available') || response.message?.toLowerCase().includes('limit reached')) {
      showBorrowMessage(response.error || response.message, 'danger');
    } else {
      showBorrowMessage(response.message || 'Book issued successfully! Due date registered in database.', 'success');
      showBorrowConfirmationModal(response);
      borrowForm.reset();
      selectedMemberId = null;
      activeMemberData = null;
      activeBookData = null;
      selectedMemberLookupValue = '';
      selectedBarcodeValue = '';
      document.getElementById('memberPreviewBox')?.classList.add('d-none');
      document.getElementById('bookPreviewBox')?.classList.add('d-none');
      await loadBorrowData();
    }
  } catch (err) {
    showBorrowMessage(err.message || 'Error processing borrow transaction.', 'danger');
  } finally {
    borrowInFlight = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<i class="fa-solid fa-hand-holding-hand me-2"></i>Issue Book Loan`;
    }
  }

}

function normalizeBorrowBarcode(value) {
  return String(value || '').trim().toUpperCase().replace(/^(COPY|BOOK)-/, '');
}

function showBorrowMessage(msg, type = 'info') {
  if (!borrowMessage) return;
  borrowMessage.innerHTML = `
    <div class="alert alert-${type} alert-dismissible fade show py-2 mb-0" role="alert">
      ${escapeHtml(msg)}
      <button type="button" class="btn-close py-2" data-bs-dismiss="alert"></button>
    </div>
  `;
}

function showBorrowConfirmationModal(data) {
  const modalEl = document.getElementById('borrowConfirmModal');
  if (!modalEl || typeof bootstrap === 'undefined') return;
  document.getElementById('confBorrowId').textContent = `#${data.borrow_id || '-'}`;
  document.getElementById('confMemberName').textContent = data.member_name || '-';
  document.getElementById('confMemberCode').textContent = data.member_code || '-';
  document.getElementById('confBookTitle').textContent = data.book_title || '-';
  document.getElementById('confBarcode').textContent = data.item_barcode || '-';
  document.getElementById('confBorrowDate').textContent = formatDate(data.borrow_date);
  document.getElementById('confDueDate').textContent = formatDate(data.due_date);
  document.getElementById('confLibrarian').textContent = data.librarian_name || currentUser?.username || 'Staff';
  bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

async function loadBorrowData() {
  try {
    const [previewRes, historyRows, dashboardRows] = await Promise.all([
      api.get('/api/borrow/preview'),
      api.get('/api/borrow/history'),
      api.get('/api/borrow/dashboard')
    ]);

    if (previewRes && previewRes.settings) {
      maxBorrowLimit = previewRes.settings.maxBorrowLimit || 3;
      if (previewRes.settings.borrowDurationDays) {
        calculateDefaultDueDate(previewRes.settings.borrowDurationDays);
      }
      const maxLoansEl = document.getElementById('policyMaxLoans');
      const loanDaysEl = document.getElementById('policyLoanDays');
      const fineRateEl = document.getElementById('policyFineRate');
      if (maxLoansEl) maxLoansEl.textContent = `${maxBorrowLimit} books`;
      if (loanDaysEl) loanDaysEl.textContent = `${currentDurationDays} days`;
      if (fineRateEl) fineRateEl.textContent = `$${Number(previewRes.settings.finePerLateDay || 1).toFixed(2)}`;
    }

    allBorrowHistory = Array.isArray(historyRows) ? historyRows : [];
    renderDashboardTable(dashboardRows);
    renderHistoryTable(allBorrowHistory);
  } catch (err) {
    console.error('Failed to load borrow data:', err);
    if (historyTableBody) {
      historyTableBody.innerHTML = `<tr><td colspan="8" class="text-center text-danger py-4">Failed to load borrow history: ${escapeHtml(err.message)}</td></tr>`;
    }
  }
}

function renderDashboardTable(rows) {
  if (!dashboardTableBody) return;
  const countBadge = document.getElementById('activeBorrowersCount');

  if (!Array.isArray(rows) || rows.length === 0) {
    if (countBadge) countBadge.textContent = '0';
    dashboardTableBody.innerHTML = '<tr><td colspan="4" class="text-center py-3 text-muted small">No active borrowers at this time</td></tr>';
    return;
  }

  if (countBadge) countBadge.textContent = rows.length;

  dashboardTableBody.innerHTML = rows.map(r => {
    const isOverdue = String(r.RETURN_STATUS).toLowerCase() === 'overdue';
    const statusBadge = isOverdue
      ? `<span class="badge bg-danger">Overdue</span>`
      : `<span class="badge bg-primary">Active</span>`;

    return `
      <tr>
        <td class="ps-3">
          <strong class="d-block text-dark small">${escapeHtml(r.MEMBER_NAME || '')}</strong>
          <span class="text-muted small">#${r.MEMBER_ID}</span>
        </td>
        <td><span class="badge bg-light text-dark border">${r.TOTAL_BORROWED_BOOKS || 1} book(s)</span></td>
        <td class="small ${isOverdue ? 'text-danger fw-bold' : ''}">${formatDate(r.DUE_DATE)}</td>
        <td>${statusBadge}</td>
      </tr>
    `;
  }).join('');
}

function renderHistoryTable(rows) {
  if (!historyTableBody) return;

  if (!Array.isArray(rows) || rows.length === 0) {
    historyTableBody.innerHTML = '<tr><td colspan="8" class="text-center py-5 text-muted">No borrowing transactions recorded.</td></tr>';
    return;
  }

  historyTableBody.innerHTML = rows.map(r => {
    const isReturned = (r.STATUS || '').toLowerCase() === 'returned';
    const isOverdue = (r.STATUS || '').toLowerCase() === 'overdue';

    let badge = `<span class="badge bg-primary">Borrowed</span>`;
    if (isReturned) badge = `<span class="badge bg-success">Returned</span>`;
    if (isOverdue) badge = `<span class="badge bg-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i>Overdue</span>`;

    const cleanBarcode = String(r.ITEM_BARCODE || '').replace(/^(COPY|BOOK)-/i, '');

    const actionBtn = !isReturned
      ? `<a href="return.html?borrow_id=${r.BORROW_ID}&barcode=${encodeURIComponent(cleanBarcode)}" class="btn btn-sm btn-outline-primary py-0 px-2" title="Return this book">
           <i class="fa-solid fa-rotate-left me-1"></i>Return
         </a>`
      : `<span class="text-muted small"><i class="fa-solid fa-check text-success me-1"></i>Completed</span>`;

    return `
      <tr>
        <td class="ps-3"><span class="badge bg-light text-dark border font-monospace">#${r.BORROW_ID}</span></td>
        <td>
          <div class="fw-semibold text-dark">${escapeHtml(r.MEMBER_NAME || '')}</div>
          <small class="text-muted">ID #${r.MEMBER_ID || '-'}</small>
        </td>
        <td class="fw-semibold text-dark">${escapeHtml(r.TITLE || 'Untitled')}</td>
        <td><span class="badge bg-light text-dark border font-monospace">${escapeHtml(cleanBarcode)}</span></td>
        <td>${formatDate(r.BORROW_DATE)}</td>
        <td class="${isOverdue ? 'text-danger fw-bold' : ''}">${formatDate(r.DUE_DATE)}</td>
        <td>${badge}</td>
        <td class="text-end pe-3">${actionBtn}</td>
      </tr>
    `;
  }).join('');
}

function filterHistoryTable(term) {
  if (!term) {
    renderHistoryTable(allBorrowHistory);
    return;
  }
  const filtered = allBorrowHistory.filter(r =>
    String(r.MEMBER_NAME || '').toLowerCase().includes(term) ||
    String(r.TITLE || '').toLowerCase().includes(term) ||
    String(r.ITEM_BARCODE || '').toLowerCase().includes(term) ||
    String(r.BORROW_ID || '').toLowerCase().includes(term)
  );
  renderHistoryTable(filtered);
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
