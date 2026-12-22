/**
 * Members Management Module - Semester 2 Upgrade
 * Handles member directory, multi-attribute search, status filtering,
 * pagination, editing, safe deletion/deactivation, and comprehensive member profile views.
 */

protectPage();
renderLogout();

let currentPage = 1;
let currentLimit = 25;
let currentSearch = '';
let currentStatus = 'ALL';
let editModalInstance = null;
let detailsModalInstance = null;
let memberPermissions = {};
let isAdmin = false;

const membersTableBody = document.querySelector('#membersTable tbody');
const memberMessage = document.getElementById('memberMessage');
const editMemberMessage = document.getElementById('editMemberMessage');
const memberSearchInput = document.getElementById('memberSearchInput');
const memberStatusFilter = document.getElementById('memberStatusFilter');
const memberLimit = document.getElementById('memberLimit');
const resetFilterBtn = document.getElementById('resetFilterBtn');

document.addEventListener('DOMContentLoaded', async () => {
  const user = api.getUser();
  isAdmin = normalizeRole(user?.role) === 'admin';
  memberPermissions = isAdmin ? {} : await fetchUserPermissions();
  configureMemberPagePermissions();

  if (typeof bootstrap !== 'undefined') {
    const editModalEl = document.getElementById('editMemberModal');
    if (editModalEl) editModalInstance = new bootstrap.Modal(editModalEl);

    const detailsModalEl = document.getElementById('memberDetailsModal');
    if (detailsModalEl) detailsModalInstance = new bootstrap.Modal(detailsModalEl);
  }

  setupEventListeners();
  await loadMembers();
});

function memberHasPermission(permission) {
  return isAdmin || Number(memberPermissions[permission]) === 1;
}

function configureMemberPagePermissions() {
  const canAdd = memberHasPermission('ADD_MEMBER');
  const canViewReservations = memberHasPermission('VIEW_RESERVATIONS');
  const canViewFinancials = memberHasPermission('MANAGE_PAYMENTS');
  const title = document.getElementById('membersPageTitle');
  const subtitle = document.getElementById('membersPageSubtitle');

  if (title) {
    title.textContent = isAdmin ? 'Member Management' : canAdd ? 'Register Members' : 'Library Members';
  }
  if (subtitle && !isAdmin) {
    const details = [canAdd ? 'Register and search library members.' : 'Search members and view their borrowing activity.'];
    if (canViewReservations) details.push('Review reservation history.');
    if (canViewFinancials) details.push('Review outstanding fines and payments.');
    subtitle.textContent = details.join(' ');
  }
  document.getElementById('addMemberSection')?.classList.toggle('d-none', !canAdd);
  document.getElementById('editMemberModal')?.classList.toggle('d-none', !memberHasPermission('EDIT_MEMBER'));
  document.querySelectorAll('[data-member-reservations]').forEach(element => {
    element.classList.toggle('d-none', !canViewReservations);
  });
  document.querySelectorAll('[data-member-finances]').forEach(element => {
    element.classList.toggle('d-none', !canViewFinancials);
  });
}

function setupEventListeners() {
  // Search input with debounce
  let searchTimer;
  if (memberSearchInput) {
    memberSearchInput.addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        currentSearch = e.target.value.trim();
        currentPage = 1;
        loadMembers();
      }, 350);
    });
  }

  // Status Filter
  if (memberStatusFilter) {
    memberStatusFilter.addEventListener('change', (e) => {
      currentStatus = e.target.value;
      currentPage = 1;
      loadMembers();
    });
  }

  // Page limit
  if (memberLimit) {
    memberLimit.addEventListener('change', (e) => {
      currentLimit = parseInt(e.target.value, 10) || 25;
      currentPage = 1;
      loadMembers();
    });
  }

  // Reset filter
  if (resetFilterBtn) {
    resetFilterBtn.addEventListener('click', () => {
      if (memberSearchInput) memberSearchInput.value = '';
      if (memberStatusFilter) memberStatusFilter.value = 'ALL';
      currentSearch = '';
      currentStatus = 'ALL';
      currentPage = 1;
      loadMembers();
    });
  }

  // Add Member Form Submit
  const memberForm = document.getElementById('memberForm');
  if (memberForm) {
    memberForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('saveMemberBtn');
      if (saveBtn) saveBtn.disabled = true;

      const payload = {
        full_name: document.getElementById('full_name')?.value.trim(),
        gender: document.getElementById('gender')?.value,
        dob: document.getElementById('dob')?.value || null,
        phone: document.getElementById('phone')?.value.trim(),
        email: document.getElementById('email')?.value.trim(),
        address: document.getElementById('address')?.value.trim()
      };

      try {
        const response = await api.post('/api/members', payload);
        if (response.error || response.message?.toLowerCase().includes('failed') || response.message?.toLowerCase().includes('already exists')) {
          showMemberMessage(response.error || response.message, 'danger');
        } else {
          showMemberMessage(response.message || 'Member registered successfully!', 'success');
          memberForm.reset();
          await loadMembers();
        }
      } catch (err) {
        showMemberMessage(err.message || 'An error occurred while creating the member.', 'danger');
      } finally {
        if (saveBtn) saveBtn.disabled = false;
      }
    });
  }

  // Edit Member Form Submit
  const editMemberForm = document.getElementById('editMemberForm');
  if (editMemberForm) {
    editMemberForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const updateBtn = document.getElementById('updateMemberBtn');
      if (updateBtn) updateBtn.disabled = true;

      const memberId = document.getElementById('edit_member_id')?.value;
      const payload = {
        full_name: document.getElementById('edit_full_name')?.value.trim(),
        gender: document.getElementById('edit_gender')?.value,
        dob: document.getElementById('edit_dob')?.value || null,
        phone: document.getElementById('edit_phone')?.value.trim(),
        email: document.getElementById('edit_email')?.value.trim(),
        address: document.getElementById('edit_address')?.value.trim(),
        status: document.getElementById('edit_status')?.value
      };

      try {
        const response = await api.put(`/api/members/${memberId}`, payload);
        if (response.error || response.message?.toLowerCase().includes('failed') || response.message?.toLowerCase().includes('already')) {
          showEditMessage(response.error || response.message, 'danger');
        } else {
          showEditMessage('Member updated successfully!', 'success');
          setTimeout(() => {
            if (editModalInstance) editModalInstance.hide();
            loadMembers();
          }, 800);
        }
      } catch (err) {
        showEditMessage(err.message || 'Failed to update member.', 'danger');
      } finally {
        if (updateBtn) updateBtn.disabled = false;
      }
    });
  }
}

function showMemberMessage(msg, type = 'info') {
  if (!memberMessage) return;
  memberMessage.innerHTML = `<div class="alert alert-${type} alert-dismissible fade show py-2 mb-0" role="alert">
    ${escapeHtml(msg)}
    <button type="button" class="btn-close py-2" data-bs-dismiss="alert"></button>
  </div>`;
}

function showEditMessage(msg, type = 'info') {
  if (!editMemberMessage) return;
  editMemberMessage.innerHTML = `<div class="alert alert-${type} alert-dismissible fade show py-2 mb-0" role="alert">
    ${escapeHtml(msg)}
    <button type="button" class="btn-close py-2" data-bs-dismiss="alert"></button>
  </div>`;
}

async function loadMembers() {
  if (!membersTableBody) return;
  membersTableBody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading members...</td></tr>`;

  try {
    const queryParams = new URLSearchParams({
      page: currentPage,
      limit: currentLimit,
      search: currentSearch,
      status: currentStatus
    });

    const res = await api.get(`/api/members?${queryParams.toString()}`);
    let members = [];
    let pagination = null;

    if (res && res.data && res.pagination) {
      members = res.data;
      pagination = res.pagination;
    } else if (Array.isArray(res)) {
      members = res;
    }

    renderMemberStats();
    renderMembersTable(members);
    if (pagination) {
      renderPagination(pagination);
    } else {
      document.getElementById('paginationInfo').textContent = `Total: ${members.length} members`;
      document.getElementById('paginationControls').innerHTML = '';
    }
  } catch (err) {
    console.error('Failed to load members:', err);
    membersTableBody.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-4">Failed to load members: ${escapeHtml(err.message)}</td></tr>`;
  }
}

async function renderMemberStats() {
  try {
    const stats = await api.get('/api/members/stats');
    if (!stats || stats.error) throw new Error(stats?.message || 'Member statistics unavailable.');

    const elTotal = document.getElementById('statTotalMembers');
    const elActive = document.getElementById('statActiveMembers');
    const elInactive = document.getElementById('statInactiveMembers');
    const elBorrowers = document.getElementById('statBorrowingMembers');

    if (elTotal) elTotal.textContent = stats.TOTAL_MEMBERS ?? '-';
    if (elActive) elActive.textContent = stats.ACTIVE_MEMBERS ?? '-';
    if (elInactive) elInactive.textContent = stats.INACTIVE_MEMBERS ?? '-';
    if (elBorrowers) elBorrowers.textContent = stats.ACTIVE_BORROWERS ?? '-';
  } catch (e) {
    console.error('Failed to load member statistics:', e);
  }
}

function renderMembersTable(members) {
  if (!membersTableBody) return;

  const countBadge = document.getElementById('tableRecordCount');
  if (countBadge) countBadge.textContent = `${members.length} records`;

  if (!members || members.length === 0) {
    membersTableBody.innerHTML = `<tr><td colspan="7" class="text-center py-5 text-muted">
      <i class="fa-solid fa-users-slash fa-2x mb-2 d-block text-secondary"></i>No members found matching your search criteria.
    </td></tr>`;
    return;
  }

  membersTableBody.innerHTML = members.map(m => {
    const isAct = (m.STATUS || '').toLowerCase() === 'active';
    const statusBadge = isAct
      ? `<span class="badge bg-success bg-opacity-10 text-success border border-success"><i class="fa-solid fa-circle-check me-1"></i>Active</span>`
      : `<span class="badge bg-secondary bg-opacity-10 text-secondary border border-secondary"><i class="fa-solid fa-circle-xmark me-1"></i>Inactive</span>`;

    const activeBorrows = Number(m.ACTIVE_BORROWS || 0);
    const activeRes = Number(m.ACTIVE_RESERVATIONS || 0);
    const unpaidFines = Number(m.UNPAID_FINES || 0);

    const borrowBadge = activeBorrows > 0
      ? `<span class="badge bg-primary me-1" title="${activeBorrows} book(s) currently borrowed"><i class="fa-solid fa-book me-1"></i>${activeBorrows}</span>`
      : `<span class="badge bg-light text-muted border me-1" title="0 borrowed"><i class="fa-solid fa-book me-1"></i>0</span>`;

    const resBadge = memberHasPermission('VIEW_RESERVATIONS') && activeRes > 0
      ? `<span class="badge bg-info text-dark me-1" title="${activeRes} active reservation(s)"><i class="fa-solid fa-bookmark me-1"></i>${activeRes}</span>`
      : '';

    const fineBadge = memberHasPermission('MANAGE_PAYMENTS') && unpaidFines > 0
      ? `<span class="badge bg-danger" title="Unpaid fines: $${unpaidFines.toFixed(2)}"><i class="fa-solid fa-triangle-exclamation me-1"></i>$${unpaidFines.toFixed(2)}</span>`
      : '';

    const dobFormatted = m.DOB ? formatDate(m.DOB) : 'N/A';
    const memberActions = `
      <button type="button" class="btn btn-outline-primary btn-sm view-member-btn" data-id="${m.MEMBER_ID}" title="View Member Details">
        <i class="fa-solid fa-eye"></i>
      </button>
      ${memberHasPermission('EDIT_MEMBER') ? `<button type="button" class="btn btn-outline-secondary btn-sm edit-member-btn" data-id="${m.MEMBER_ID}" title="Edit Member Information"><i class="fa-solid fa-pen-to-square"></i></button>` : ''}
      ${memberHasPermission('DELETE_MEMBER') ? `<button type="button" class="btn btn-outline-danger btn-sm delete-member-btn" data-id="${m.MEMBER_ID}" data-name="${escapeHtml(m.FULL_NAME || '')}" title="Delete or Deactivate Member"><i class="fa-solid fa-trash-can"></i></button>` : ''}
    `;

    return `
      <tr>
        <td class="ps-3"><span class="badge bg-light text-dark border font-monospace px-2 py-1">${escapeHtml(m.MEMBER_CODE || `MBR-${m.MEMBER_ID}`)}</span></td>
        <td>
          <div class="fw-bold text-dark">${escapeHtml(m.FULL_NAME || '')}</div>
          <small class="text-muted">ID #${m.MEMBER_ID}</small>
        </td>
        <td>
          <span class="small text-secondary">${escapeHtml(m.GENDER || 'Other')}</span>
          <div class="small text-muted">${dobFormatted}</div>
        </td>
        <td>
          <div class="small"><i class="fa-solid fa-phone text-muted me-1"></i>${escapeHtml(m.PHONE || '-')}</div>
          <div class="small text-muted"><i class="fa-solid fa-envelope text-muted me-1"></i>${escapeHtml(m.EMAIL || '-')}</div>
        </td>
        <td>${statusBadge}</td>
        <td>${borrowBadge} ${resBadge} ${fineBadge}</td>
        <td class="text-end pe-3">
          <div class="btn-group btn-group-sm" role="group">${memberActions}</div>
        </td>
      </tr>
    `;
  }).join('');

  attachActionHandlers();
}

function attachActionHandlers() {
  // View Details Handler
  document.querySelectorAll('.view-member-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      openMemberDetails(id);
    });
  });

  // Edit Member Handler
  document.querySelectorAll('.edit-member-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      openEditMember(id);
    });
  });

  // Delete / Deactivate Handler
  document.querySelectorAll('.delete-member-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const name = btn.dataset.name;
      const confirmed = confirm(`Are you sure you want to remove or deactivate member "${name}" (ID #${id})?\n\nNote: If this member has past loan history, they will be safely deactivated to protect historical records.`);
      if (!confirmed) return;

      try {
        const response = await api.delete(`/api/members/${id}`);
        if (response.error) {
          alert(`Notice: ${response.message || response.error}`);
        } else {
          alert(response.message || 'Member operation completed successfully.');
          await loadMembers();
        }
      } catch (err) {
        alert(`Error: ${err.message || 'Failed to delete member'}`);
      }
    });
  });
}

async function openMemberDetails(memberId) {
  if (!detailsModalInstance) return;

  // Clear previous
  document.getElementById('detMemberCode').textContent = 'Loading...';
  document.getElementById('detFullName').textContent = 'Loading...';
  document.getElementById('detGender').textContent = '-';
  document.getElementById('detStatus').textContent = '-';
  document.getElementById('detContact').textContent = '-';
  document.getElementById('detAddress').textContent = '-';
  document.getElementById('detCreatedAt').textContent = '-';

  detailsModalInstance.show();

  try {
    const res = await api.get(`/api/members/${memberId}/details`);
    if (!res || !res.member) {
      alert('Could not retrieve member details.');
      return;
    }

    const { member, active_borrows, borrow_history, reservations, fines } = res;

    // Set Bio
    document.getElementById('detMemberCode').textContent = member.MEMBER_CODE || `MBR-${member.MEMBER_ID}`;
    document.getElementById('detFullName').textContent = member.FULL_NAME || '-';
    document.getElementById('detGender').textContent = member.GENDER || '-';

    const isAct = (member.STATUS || '').toLowerCase() === 'active';
    document.getElementById('detStatus').innerHTML = isAct
      ? `<span class="badge bg-success">Active</span>`
      : `<span class="badge bg-secondary">Inactive</span>`;

    document.getElementById('detContact').textContent = `${member.PHONE || 'No phone'} | ${member.EMAIL || 'No email'}`;
    document.getElementById('detAddress').textContent = member.ADDRESS || 'No address provided';
    document.getElementById('detCreatedAt').textContent = member.CREATED_AT ? formatDate(member.CREATED_AT) : '-';

    // Badge counts
    document.getElementById('countActiveLoans').textContent = active_borrows ? active_borrows.length : 0;
    document.getElementById('countBorrowHistory').textContent = borrow_history ? borrow_history.length : 0;
    document.getElementById('countReservations').textContent = reservations ? reservations.length : 0;
    document.getElementById('countFines').textContent = fines ? fines.length : 0;

    // 1. Render Active Loans
    const activeLoansBody = document.getElementById('detActiveLoansTable');
    if (active_borrows && active_borrows.length > 0) {
      activeLoansBody.innerHTML = active_borrows.map(loan => {
        const isOverdue = String(loan.STATUS).toLowerCase() === 'overdue' || Number(loan.LATE_DAYS || 0) > 0;
        const statusBadge = isOverdue
          ? `<span class="badge bg-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i>Overdue</span>`
          : `<span class="badge bg-primary">Borrowed</span>`;

        return `
          <tr>
            <td>#${loan.BORROW_ID}</td>
            <td class="fw-semibold">${escapeHtml(loan.BOOK_TITLE || '')}</td>
            <td><span class="badge bg-light text-dark border font-monospace">${escapeHtml(loan.ITEM_BARCODE || '')}</span></td>
            <td>${formatDate(loan.BORROW_DATE)}</td>
            <td>${formatDate(loan.DUE_DATE)}</td>
            <td>${statusBadge}</td>
            <td class="${isOverdue ? 'text-danger fw-bold' : 'text-muted'}">${loan.LATE_DAYS || 0} days</td>
          </tr>
        `;
      }).join('');
    } else {
      activeLoansBody.innerHTML = `<tr><td colspan="7" class="text-center py-3 text-muted">No active loans for this member.</td></tr>`;
    }

    // 2. Render Borrow History
    const historyBody = document.getElementById('detBorrowHistoryTable');
    if (borrow_history && borrow_history.length > 0) {
      historyBody.innerHTML = borrow_history.map(item => `
        <tr>
          <td>#${item.BORROW_ID}</td>
          <td class="fw-semibold">${escapeHtml(item.BOOK_TITLE || '')}</td>
          <td><span class="badge bg-light text-dark border font-monospace">${escapeHtml(item.ITEM_BARCODE || '')}</span></td>
          <td>${formatDate(item.BORROW_DATE)}</td>
          <td>${formatDate(item.DUE_DATE)}</td>
          <td>${formatDate(item.RETURN_DATE)}</td>
          <td><span class="badge bg-light text-dark border">${escapeHtml(item.CONDITION_STATUS || 'Good')}</span></td>
          <td>${item.FINE_AMOUNT > 0 ? `<span class="badge bg-${item.FINE_STATUS === 'Paid' ? 'success' : 'danger'}">$${Number(item.FINE_AMOUNT).toFixed(2)} (${item.FINE_STATUS})</span>` : '<span class="text-muted small">None</span>'}</td>
        </tr>
      `).join('');
    } else {
      historyBody.innerHTML = `<tr><td colspan="8" class="text-center py-3 text-muted">No historical returned loans.</td></tr>`;
    }

    // 3. Render Reservations
    const resBody = document.getElementById('detReservationsTable');
    if (reservations && reservations.length > 0) {
      resBody.innerHTML = reservations.map(r => {
        let badgeColor = 'secondary';
        if (r.STATUS === 'Approved') badgeColor = 'success';
        if (r.STATUS === 'Pending') badgeColor = 'warning text-dark';
        if (r.STATUS === 'Completed') badgeColor = 'primary';
        if (r.STATUS === 'Expired' || r.STATUS === 'Rejected') badgeColor = 'danger';

        return `
          <tr>
            <td>#${r.RESERVATION_ID}</td>
            <td class="fw-semibold">${escapeHtml(r.BOOK_TITLE || '')}</td>
            <td>${formatDate(r.RESERVATION_DATE)}</td>
            <td>${formatDate(r.EXPIRATION_DATE)}</td>
            <td><span class="badge bg-${badgeColor}">${escapeHtml(r.STATUS)}</span></td>
            <td class="small text-muted">${escapeHtml(r.NOTES || '-')}</td>
          </tr>
        `;
      }).join('');
    } else {
      resBody.innerHTML = `<tr><td colspan="6" class="text-center py-3 text-muted">No reservation records found.</td></tr>`;
    }

    // 4. Render Fines
    const finesBody = document.getElementById('detFinesTable');
    if (fines && fines.length > 0) {
      finesBody.innerHTML = fines.map(f => `
        <tr>
          <td>#${f.FINE_ID}</td>
          <td>#${f.BORROW_ID || '-'}</td>
          <td class="fw-semibold">${escapeHtml(f.BOOK_TITLE || 'Late Return Fee')}</td>
          <td class="fw-bold">$${Number(f.FINE_AMOUNT || 0).toFixed(2)}</td>
          <td><span class="badge bg-${f.FINE_STATUS === 'Paid' ? 'success' : 'danger'}">${escapeHtml(f.FINE_STATUS)}</span></td>
          <td>${formatDate(f.CREATED_AT)}</td>
          <td>${f.PAID_AT ? formatDate(f.PAID_AT) : '<span class="text-muted small">Unpaid</span>'}</td>
          <td class="small text-muted">${escapeHtml(f.PAYMENT_METHOD || '-')}</td>
        </tr>
      `).join('');
    } else {
      finesBody.innerHTML = `<tr><td colspan="8" class="text-center py-3 text-muted">No fines issued for this member.</td></tr>`;
    }
  } catch (err) {
    console.error('Error fetching member details:', err);
    alert('Failed to load member profile details: ' + err.message);
  }
}

async function openEditMember(memberId) {
  if (!editModalInstance) return;
  if (editMemberMessage) editMemberMessage.innerHTML = '';

  try {
    const member = await api.get(`/api/members/${memberId}`);
    if (!member) {
      alert('Could not find member details.');
      return;
    }

    document.getElementById('edit_member_id').value = member.MEMBER_ID;
    document.getElementById('edit_member_code').value = member.MEMBER_CODE || `MBR-${member.MEMBER_ID}`;
    document.getElementById('edit_full_name').value = member.FULL_NAME || '';
    document.getElementById('edit_gender').value = member.GENDER || 'Other';
    document.getElementById('edit_dob').value = member.DOB ? member.DOB.substring(0, 10) : '';
    document.getElementById('edit_phone').value = member.PHONE || '';
    document.getElementById('edit_email').value = member.EMAIL || '';
    document.getElementById('edit_address').value = member.ADDRESS || '';
    document.getElementById('edit_status').value = member.STATUS || 'Active';

    editModalInstance.show();
  } catch (err) {
    console.error('Error opening edit member:', err);
    alert('Failed to load member data: ' + err.message);
  }
}

function renderPagination(pagination) {
  const { total, page, limit, totalPages } = pagination;
  const startItem = total === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(page * limit, total);

  const infoEl = document.getElementById('paginationInfo');
  if (infoEl) {
    infoEl.textContent = `Showing ${startItem} to ${endItem} of ${total} members`;
  }

  const controls = document.getElementById('paginationControls');
  if (!controls) return;

  let html = '';
  // Prev button
  html += `<li class="page-item ${page <= 1 ? 'disabled' : ''}">
    <button class="page-link" onclick="changePage(${page - 1})"><i class="fa-solid fa-chevron-left"></i></button>
  </li>`;

  // Page numbers (at most 5 visible)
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

  // Next button
  html += `<li class="page-item ${page >= totalPages ? 'disabled' : ''}">
    <button class="page-link" onclick="changePage(${page + 1})"><i class="fa-solid fa-chevron-right"></i></button>
  </li>`;

  controls.innerHTML = html;
}

window.changePage = function(newPage) {
  if (newPage < 1) return;
  currentPage = newPage;
  loadMembers();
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
