/**
 * Activity Logs & Audit Trail Module - Semester 2 Upgrade
 * Features:
 * - Server-side pagination and multi-criteria search
 * - Action type and date range filtering
 * - Standardized YYYY-MM-DD HH:MM:SS timestamps
 * - Clear action type badges and entity references
 */

protectPage(['Admin']);
renderLogout();

let currentPage = 1;
let currentLimit = 20;
let currentSearch = '';
let currentActionType = 'ALL';
let currentStartDate = '';
let currentEndDate = '';

const activityTableBody = document.querySelector('#activityTable tbody');
const logSearch = document.getElementById('logSearch');
const logActionFilter = document.getElementById('logActionFilter');
const logStartDate = document.getElementById('logStartDate');
const logEndDate = document.getElementById('logEndDate');
const applyBtn = document.getElementById('applyLogFilterBtn');
const resetBtn = document.getElementById('resetLogFilterBtn');
const recordMeta = document.getElementById('logRecordMeta');

document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  await loadActivityLogs();
});

function setupEventListeners() {
  // Search with debounce
  let searchTimer;
  logSearch?.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      currentSearch = e.target.value.trim();
      currentPage = 1;
      loadActivityLogs();
    }, 400);
  });

  // Action type filter
  logActionFilter?.addEventListener('change', (e) => {
    currentActionType = e.target.value;
    currentPage = 1;
    loadActivityLogs();
  });

  // Apply filter
  applyBtn?.addEventListener('click', () => {
    currentStartDate = logStartDate?.value || '';
    currentEndDate = logEndDate?.value || '';
    currentPage = 1;
    loadActivityLogs();
  });

  // Reset filter
  resetBtn?.addEventListener('click', () => {
    if (logSearch) logSearch.value = '';
    if (logActionFilter) logActionFilter.value = 'ALL';
    if (logStartDate) logStartDate.value = '';
    if (logEndDate) logEndDate.value = '';
    currentSearch = '';
    currentActionType = 'ALL';
    currentStartDate = '';
    currentEndDate = '';
    currentPage = 1;
    loadActivityLogs();
  });
}

async function loadActivityLogs() {
  if (!activityTableBody) return;
  activityTableBody.innerHTML = `<tr><td colspan="6" class="text-center py-5 text-muted"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading system activity audit trail...</td></tr>`;

  try {
    const queryParams = new URLSearchParams({
      page: currentPage,
      limit: currentLimit,
      search: currentSearch,
      action_type: currentActionType,
      start_date: currentStartDate,
      end_date: currentEndDate
    });

    const res = await api.get(`/api/admin/activity?${queryParams.toString()}`);

    let logs = [];
    let pagination = null;

    if (res && res.data && res.pagination) {
      logs = res.data;
      pagination = res.pagination;
    } else if (Array.isArray(res)) {
      logs = res;
    }

    renderActivityTable(logs);

    if (pagination) {
      renderPagination(pagination);
    } else {
      const infoEl = document.getElementById('logPaginationInfo');
      if (infoEl) infoEl.textContent = `Total: ${logs.length} logs`;
      const ctrlEl = document.getElementById('logPaginationControls');
      if (ctrlEl) ctrlEl.innerHTML = '';
    }
  } catch (err) {
    console.error('Failed to load activity logs:', err);
    activityTableBody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-4">Failed to load activity logs: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function renderActivityTable(logs) {
  if (!activityTableBody) return;

  if (recordMeta) recordMeta.textContent = `${logs.length} entries shown`;

  if (!logs || logs.length === 0) {
    activityTableBody.innerHTML = `<tr><td colspan="6" class="text-center py-5 text-muted">
      <i class="fa-solid fa-clock-rotate-left fa-2x mb-2 d-block text-secondary"></i>No activity log records found matching your filters.
    </td></tr>`;
    return;
  }

  activityTableBody.innerHTML = logs.map(row => {
    const actionType = String(row.ACTION_TYPE || 'SYSTEM');
    const badge = getActionBadge(actionType);
    const dateFormatted = formatFullTimestamp(row.CREATED_AT);
    const user = escapeHtml(row.USERNAME || 'system');
    const entity = row.TARGET_ENTITY ? `<span class="badge bg-light text-dark border font-monospace">${escapeHtml(row.TARGET_ENTITY)}${row.TARGET_ID ? ` #${row.TARGET_ID}` : ''}</span>` : '<span class="text-muted small">-</span>';

    return `
      <tr>
        <td class="ps-3"><span class="badge bg-light text-secondary border font-monospace">#${row.LOG_ID}</span></td>
        <td><span class="font-monospace text-dark small">${dateFormatted}</span></td>
        <td>
          <span class="badge bg-light text-primary border"><i class="fa-solid fa-user-circle me-1"></i>${user}</span>
        </td>
        <td>${badge}</td>
        <td>${entity}</td>
        <td class="pe-3"><span class="small text-secondary">${escapeHtml(row.DETAILS || '-')}</span></td>
      </tr>
    `;
  }).join('');
}

function getActionBadge(actionType) {
  const upper = actionType.toUpperCase();
  let color = 'secondary';
  let icon = 'fa-info-circle';

  if (upper.includes('RETURN') || upper.includes('PAID') || upper.includes('APPROVE') || upper.includes('SUCCESS')) {
    color = 'success';
    icon = 'fa-circle-check';
  } else if (upper.includes('BORROW') || upper.includes('ISSUE')) {
    color = 'primary';
    icon = 'fa-arrow-right-arrow-left';
  } else if (upper.includes('RESERVATION')) {
    color = 'info text-dark';
    icon = 'fa-bookmark';
  } else if (upper.includes('DELETE') || upper.includes('REJECT') || upper.includes('CANCEL') || upper.includes('FAIL')) {
    color = 'danger';
    icon = 'fa-circle-xmark';
  } else if (upper.includes('UPDATE') || upper.includes('SETTINGS') || upper.includes('RESET') || upper.includes('DEACTIVATE')) {
    color = 'warning text-dark';
    icon = 'fa-pen-to-square';
  } else if (upper.includes('LOGIN') || upper.includes('LOGOUT') || upper.includes('AUTH')) {
    color = 'dark';
    icon = 'fa-shield-halved';
  }

  return `<span class="badge bg-${color} px-2 py-1"><i class="fa-solid ${icon} me-1"></i>${escapeHtml(actionType)}</span>`;
}

function renderPagination(pagination) {
  const { total, page, limit, totalPages } = pagination;
  const startItem = total === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(page * limit, total);

  const infoEl = document.getElementById('logPaginationInfo');
  if (infoEl) {
    infoEl.textContent = `Showing ${startItem} to ${endItem} of ${total} logs`;
  }

  const controls = document.getElementById('logPaginationControls');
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
  loadActivityLogs();
};

function formatFullTimestamp(isoStr) {
  if (!isoStr) return '-';
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);

    const pad = (n) => String(n).padStart(2, '0');
    const yyyy = d.getFullYear();
    const mm = pad(d.getMonth() + 1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const min = pad(d.getMinutes());
    const ss = pad(d.getSeconds());

    return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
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
