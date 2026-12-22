/**
 * Settings & Policies Module - Semester 2 Upgrade
 * Features:
 * - Tabbed management of Library Info, Borrowing, Reservation, and Fine policies
 * - 20-permission granular Staff role and user permission matrix
 * - Real Oracle 21c Database status & table counts
 * - Partial JSON operational-data snapshot export (not restorable)
 */

protectPage(['Admin']);
renderLogout();

const settingsForm = document.getElementById('settingsForm');
const settingsMessage = document.getElementById('settingsMessage');
const permissionsForm = document.getElementById('permissionsForm');
const permissionsContainer = document.getElementById('permissionsContainer');
const permissionsMessage = document.getElementById('permissionsMessage');
const staffUserSelect = document.getElementById('staffUserSelect');
const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
let weeklyHours = null;
let holidayRecords = [];

const PERMISSION_CONFIG = [
  // Overview
  { key: 'DASHBOARD', label: 'Dashboard', icon: 'fa-chart-line', group: 'Overview' },
  { key: 'VIEW_NOTIFICATIONS', label: 'View Notifications', icon: 'fa-bell', group: 'Overview' },

  // Catalog
  { key: 'VIEW_BOOKS', label: 'View Books Catalog', icon: 'fa-book-open', group: 'Catalog' },
  { key: 'ADD_BOOK', label: 'Add New Book', icon: 'fa-book-medical', group: 'Catalog' },
  { key: 'EDIT_BOOK', label: 'Edit Book Records', icon: 'fa-file-pen', group: 'Catalog' },
  { key: 'DELETE_BOOK', label: 'Delete Books', icon: 'fa-trash', group: 'Catalog' },
  { key: 'MANAGE_INVENTORY', label: 'Manage Copy Inventory', icon: 'fa-boxes-stacked', group: 'Catalog' },

  // Members
  { key: 'VIEW_MEMBERS', label: 'View Members Directory', icon: 'fa-user-group', group: 'Members' },
  { key: 'ADD_MEMBER', label: 'Register Members', icon: 'fa-user-plus', group: 'Members' },
  { key: 'EDIT_MEMBER', label: 'Edit Member Details', icon: 'fa-user-pen', group: 'Members' },
  { key: 'DELETE_MEMBER', label: 'Delete / Deactivate Members', icon: 'fa-user-minus', group: 'Members' },

  // Circulation
  { key: 'BORROW_BOOK', label: 'Issue Borrow Loans', icon: 'fa-arrow-right-arrow-left', group: 'Circulation' },
  { key: 'RETURN_BOOK', label: 'Process Book Returns', icon: 'fa-rotate-left', group: 'Circulation' },
  { key: 'VIEW_RESERVATIONS', label: 'View Reservations', icon: 'fa-bookmark', group: 'Circulation' },
  { key: 'ADD_RESERVATION', label: 'Add New Reservation', icon: 'fa-calendar-plus', group: 'Circulation' },
  { key: 'MANAGE_RESERVATIONS', label: 'Manage & Approve Holds', icon: 'fa-calendar-check', group: 'Circulation' },
  { key: 'MANAGE_PAYMENTS', label: 'Collect Fine Payments', icon: 'fa-receipt', group: 'Circulation' },
  { key: 'BARCODE_SEARCH', label: 'Barcode Search & Scanner', icon: 'fa-barcode', group: 'Circulation' },

  // Admin & Reports
  { key: 'VIEW_REPORTS', label: 'View Reports', icon: 'fa-file-lines', group: 'Administration' },
  { key: 'EXPORT_REPORTS', label: 'Export PDF & Excel', icon: 'fa-file-export', group: 'Administration' },
  { key: 'MANAGE_STAFF', label: 'Manage Staff Accounts (Admin Only)', icon: 'fa-users-gear', group: 'Administration', adminOnly: true },
  { key: 'SETTINGS', label: 'System Settings (Admin Only)', icon: 'fa-shield-halved', group: 'Administration', adminOnly: true },
];

document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  await loadAllSettings();
});

function setupEventListeners() {
  // Settings Form Submit
  settingsForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await handleSettingsSubmit();
  });

  // Staff Select Change
  staffUserSelect?.addEventListener('change', async (e) => {
    const target = e.target.value;
    await loadStaffPermissions(target);
  });

  // Select All Permissions (excluding admin-restricted locks)
  document.getElementById('selectAllPermsBtn')?.addEventListener('click', () => {
    document.querySelectorAll('#permissionsContainer input[type="checkbox"]:not(:disabled)').forEach(cb => cb.checked = true);
  });

  // Deselect All Permissions
  document.getElementById('clearAllPermsBtn')?.addEventListener('click', () => {
    document.querySelectorAll('#permissionsContainer input[type="checkbox"]').forEach(cb => cb.checked = false);
  });

  // Permissions Form Submit
  permissionsForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await handlePermissionsSubmit();
  });

  // Download DB Backup
  document.getElementById('downloadDbBackupBtn')?.addEventListener('click', async (e) => {
    await downloadDatabaseBackup(e.currentTarget);
  });

  document.getElementById('openingHoursForm')?.addEventListener('submit', saveOpeningHours);
  document.getElementById('newHolidayBtn')?.addEventListener('click', () => openHolidayForm());
  document.getElementById('cancelHolidayBtn')?.addEventListener('click', closeHolidayForm);
  document.getElementById('holidayForm')?.addEventListener('submit', saveHoliday);
  document.getElementById('holidayStatus')?.addEventListener('change', event => { document.getElementById('saveHolidayBtn').textContent = event.target.value === 'Active' ? 'Save and Publish' : 'Save Unpublished'; });
  document.getElementById('holidayRows')?.addEventListener('click', handleHolidayAction);
  document.getElementById('weeklyHoursRows')?.addEventListener('change', event => {
    if (event.target.matches('[data-day-open]')) {
      const row = event.target.closest('tr');
      row?.querySelectorAll('input[type="time"]').forEach(input => {
        input.disabled = !event.target.checked;
        input.required = event.target.checked;
      });
      const label = row?.querySelector('.form-check-label');
      if (label) label.textContent = event.target.checked ? 'Open' : 'Closed';
    }
  });
}

async function loadAllSettings() {
  try {
    const [statusRes, settingsRes, permRes, usersRes] = await Promise.all([
      api.get('/api/admin/status'),
      api.get('/api/admin/settings'),
      api.get('/api/admin/permissions'),
      api.get('/api/users')
    ]);

    populateSettingsForm(settingsRes);
    populateStaffUsers(usersRes);
    renderPermissionsMatrix(permRes?.permissions || {});
    renderSystemStatus(statusRes);
    await loadOpeningHoursAndHolidays();
  } catch (err) {
    console.error('Failed to load system settings:', err);
    showSettingsMessage(err.message || 'Failed to connect to Oracle database settings API.', 'danger');
  }
}

async function loadOpeningHoursAndHolidays() {
  try {
    const result = await api.get('/api/admin/settings/opening-hours');
    if (result.error) throw new Error(result.error);
    weeklyHours = result.weekly_hours || {};
    holidayRecords = Array.isArray(result.holidays) ? result.holidays : [];
    renderWeeklyHours();
    renderHolidays();
  } catch (error) {
    showSettingsMessage(error.message || 'Failed to load library hours and holidays.', 'danger');
  }
}

function renderWeeklyHours() {
  const body = document.getElementById('weeklyHoursRows');
  if (!body) return;
  body.innerHTML = WEEK_DAYS.map(day => {
    const setting = weeklyHours?.[day] || { is_open: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].includes(day), open_time: '08:00', close_time: '20:00' };
    const disabled = setting.is_open ? '' : 'disabled';
    return `<tr><th scope="row">${day}</th><td><div class="form-check"><input class="form-check-input" type="checkbox" data-day-open="${day}" id="dayOpen${day}" ${setting.is_open ? 'checked' : ''}><label class="form-check-label" for="dayOpen${day}">${setting.is_open ? 'Open' : 'Closed'}</label></div></td><td><input aria-label="${day} opening time" class="form-control form-control-sm" type="time" data-opening="${day}" value="${escapeHtml(setting.open_time || '08:00')}" ${setting.is_open ? 'required' : ''} ${disabled}></td><td><input aria-label="${day} closing time" class="form-control form-control-sm" type="time" data-closing="${day}" value="${escapeHtml(setting.close_time || '20:00')}" ${setting.is_open ? 'required' : ''} ${disabled}></td></tr>`;
  }).join('');
}

async function saveOpeningHours(event) {
  event.preventDefault();
  const button = document.getElementById('saveOpeningHoursBtn');
  const payload = { weekly_hours: {} };
  WEEK_DAYS.forEach(day => {
    payload.weekly_hours[day] = {
      is_open: Boolean(document.getElementById(`dayOpen${day}`)?.checked),
      open_time: document.querySelector(`[data-opening="${day}"]`)?.value || '08:00',
      close_time: document.querySelector(`[data-closing="${day}"]`)?.value || '20:00',
    };
  });
  if (button) button.disabled = true;
  try {
    const result = await api.put('/api/admin/settings/opening-hours', payload);
    if (result.error) throw new Error(result.error);
    weeklyHours = result.weekly_hours;
    renderWeeklyHours();
    showSettingsMessage('Weekly opening hours saved to Oracle. The public homepage will use the updated schedule.', 'success');
  } catch (error) {
    showSettingsMessage(error.message || 'Could not save opening hours.', 'danger');
  } finally { if (button) button.disabled = false; }
}

function cambodiaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function renderHolidays() {
  const table = document.getElementById('holidayRows');
  const upcoming = document.getElementById('upcomingHolidayList');
  const past = document.getElementById('pastHolidayList');
  const today = cambodiaToday();
  const next = holidayRecords.filter(item => item.HOLIDAY_DATE >= today);
  const previous = holidayRecords.filter(item => item.HOLIDAY_DATE < today);
  const renderSummary = item => `<div class="d-flex justify-content-between border-bottom py-2"><strong>${escapeHtml(item.HOLIDAY_NAME)} <small class="text-muted">${(item.HOLIDAY_STATUS === 'Inactive' ? 'Unpublished' : 'Published')}</small></strong><span>${escapeHtml(item.HOLIDAY_DATE)}</span></div>`;
  if (upcoming) upcoming.innerHTML = next.length ? next.map(renderSummary).join('') : '<p class="mb-0">No upcoming holidays recorded.</p>';
  if (past) past.innerHTML = previous.length ? previous.map(renderSummary).join('') : '<p class="mb-0">No past holidays recorded.</p>';
  if (table) table.innerHTML = holidayRecords.length ? holidayRecords.map(item => `<tr><td class="text-nowrap">${escapeHtml(item.HOLIDAY_DATE)}</td><td class="fw-semibold">${escapeHtml(item.HOLIDAY_NAME)}</td><td>${escapeHtml(item.DESCRIPTION || '—')}</td><td><span class="badge ${item.HOLIDAY_STATUS === 'Inactive' ? 'text-bg-secondary' : 'text-bg-success'}">${(item.HOLIDAY_STATUS === 'Inactive' ? 'Unpublished' : 'Published')}</span></td><td class="text-end text-nowrap"><button type="button" class="btn btn-sm btn-outline-primary me-1" data-holiday-edit="${Number(item.HOLIDAY_ID)}" aria-label="Edit ${escapeHtml(item.HOLIDAY_NAME)}"><i class="fa-solid fa-pen"></i></button><button type="button" class="btn btn-sm btn-outline-danger" data-holiday-delete="${Number(item.HOLIDAY_ID)}" aria-label="Delete ${escapeHtml(item.HOLIDAY_NAME)}"><i class="fa-solid fa-trash"></i></button></td></tr>`).join('') : '<tr><td colspan="5" class="text-center text-muted py-4">No holidays have been configured.</td></tr>';
}

function openHolidayForm(item = null) {
  const form = document.getElementById('holidayForm');
  if (!form) return;
  form.hidden = false;
  document.getElementById('holidayId').value = item ? item.HOLIDAY_ID : '';
  document.getElementById('holidayName').value = item?.HOLIDAY_NAME || '';
  document.getElementById('holidayDate').value = item?.HOLIDAY_DATE || '';
  document.getElementById('holidayDescription').value = item?.DESCRIPTION || '';
  document.getElementById('holidayStatus').value = item?.HOLIDAY_STATUS || 'Active';
  document.getElementById('saveHolidayBtn').textContent = document.getElementById('holidayStatus').value === 'Active' ? 'Save and Publish' : 'Save Unpublished';
  document.getElementById('holidayName').focus();
}

function closeHolidayForm() {
  const form = document.getElementById('holidayForm');
  form?.reset();
  if (form) form.hidden = true;
  document.getElementById('holidayId').value = '';
}

async function handleHolidayAction(event) {
  const editButton = event.target.closest('[data-holiday-edit]');
  const deleteButton = event.target.closest('[data-holiday-delete]');
  if (editButton) {
    const item = holidayRecords.find(row => Number(row.HOLIDAY_ID) === Number(editButton.dataset.holidayEdit));
    if (item) openHolidayForm(item);
  } else if (deleteButton) {
    const id = Number(deleteButton.dataset.holidayDelete);
    const item = holidayRecords.find(row => Number(row.HOLIDAY_ID) === id);
    if (!item || !window.confirm(`Delete ${item.HOLIDAY_NAME} on ${item.HOLIDAY_DATE}?`)) return;
    const result = await api.delete(`/api/admin/holidays/${id}`);
    if (result.error) { showSettingsMessage(result.error, 'danger'); return; }
    await loadOpeningHoursAndHolidays();
    showSettingsMessage('Holiday deleted.', 'success');
  }
}

async function saveHoliday(event) {
  event.preventDefault();
  const id = document.getElementById('holidayId').value;
  const payload = {
    holiday_name: document.getElementById('holidayName').value.trim(),
    holiday_date: document.getElementById('holidayDate').value,
    description: document.getElementById('holidayDescription').value.trim(),
    holiday_status: document.getElementById('holidayStatus').value,
  };
  const button = document.getElementById('saveHolidayBtn');
  if (button) button.disabled = true;
  try {
    const result = id ? await api.put(`/api/admin/holidays/${id}`, payload) : await api.post('/api/admin/holidays', payload);
    if (result.error) throw new Error(result.error);
    closeHolidayForm();
    await loadOpeningHoursAndHolidays();
    showSettingsMessage(id ? 'Holiday updated.' : 'Holiday added.', 'success');
  } catch (error) {
    showSettingsMessage(error.message || 'Could not save holiday.', 'danger');
  } finally { if (button) button.disabled = false; }
}

function populateSettingsForm(s) {
  if (!s) return;

  setValue('library_name', s.library_name || '');
  setValue('library_email', s.library_email || '');
  setValue('library_phone', s.library_phone || '');
  setValue('library_address', s.library_address || '');
  setValue('library_opening_hours', s.library_opening_hours || '');
  setValue('library_location_url', s.library_location_url || '');

  setValue('max_borrow_limit', s.max_borrow_limit || 3);
  setValue('borrow_duration_days', s.borrow_duration_days || 7);
  setValue('low_stock_threshold', s.low_stock_threshold || 2);
  setValue('reservation_expiration_days', s.reservation_expiration_days || 3);
  setValue('fine_per_late_day', s.fine_per_late_day || 1.00);
}

function setValue(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}

async function handleSettingsSubmit() {
  const btn = document.getElementById('saveSettingsBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-2"></i>Saving Policies...`;
  }

  const payload = {
    library_name: document.getElementById('library_name')?.value.trim(),
    library_email: document.getElementById('library_email')?.value.trim(),
    library_phone: document.getElementById('library_phone')?.value.trim(),
    library_address: document.getElementById('library_address')?.value.trim(),
    library_opening_hours: document.getElementById('library_opening_hours')?.value.trim(),
    library_location_url: document.getElementById('library_location_url')?.value.trim(),

    max_borrow_limit: Number(document.getElementById('max_borrow_limit')?.value) || 3,
    borrow_duration_days: Number(document.getElementById('borrow_duration_days')?.value) || 7,
    low_stock_threshold: Number(document.getElementById('low_stock_threshold')?.value) || 2,
    reservation_expiration_days: Number(document.getElementById('reservation_expiration_days')?.value) || 3,
    fine_per_late_day: Number(document.getElementById('fine_per_late_day')?.value) || 1.00,
  };

  try {
    const res = await api.put('/api/admin/settings', payload);
    if (res.error || res.message?.toLowerCase().includes('failed')) {
      showSettingsMessage(res.error || res.message, 'danger');
    } else {
      showSettingsMessage('System settings and circulation policies updated successfully in Oracle Database.', 'success');
      populateSettingsForm(res);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  } catch (err) {
    showSettingsMessage(err.message || 'Error updating settings in database.', 'danger');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-floppy-disk me-2"></i>Save All System Policies`;
    }
  }
}

function populateStaffUsers(users) {
  if (!staffUserSelect || !Array.isArray(users)) return;

  const staff = users.filter(u => String(u.ROLE || u.role).toLowerCase() === 'staff');
  staffUserSelect.innerHTML = '<option value="Staff">Default Staff Role (All Staff)</option>' +
    staff.map(u => {
      const un = u.USERNAME || u.username;
      return `<option value="${escapeHtml(un)}">Specific Staff Account: ${escapeHtml(un)}</option>`;
    }).join('');
}

async function loadStaffPermissions(target) {
  if (!permissionsContainer) return;
  permissionsContainer.innerHTML = '<div class="col-12 text-center py-3 text-muted"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading permissions for ' + escapeHtml(target) + '...</div>';

  try {
    const res = await api.get(`/api/admin/permissions?target=${encodeURIComponent(target)}`);
    renderPermissionsMatrix(res?.permissions || {});
  } catch (err) {
    permissionsContainer.innerHTML = '<div class="col-12 text-danger">Failed to load permissions.</div>';
  }
}

function renderPermissionsMatrix(permsMap) {
  if (!permissionsContainer) return;

  permissionsContainer.innerHTML = PERMISSION_CONFIG.map(p => {
    const isChecked = (!p.adminOnly && permsMap[p.key] === 1) ? 'checked' : '';
    const isDisabled = p.adminOnly ? 'disabled' : '';
    return `
      <div class="col-md-4 col-sm-6">
        <div class="form-check form-switch p-3 border rounded shadow-sm ${p.adminOnly ? 'bg-secondary bg-opacity-10' : 'bg-light'}">
          <input class="form-check-input ms-0 me-2" type="checkbox" role="switch" id="perm_${p.key}" data-key="${p.key}" ${isChecked} ${isDisabled}>
          <label class="form-check-label fw-semibold text-dark small" for="perm_${p.key}">
            <i class="fa-solid ${p.icon} me-1 ${p.adminOnly ? 'text-secondary' : 'text-primary'}"></i> ${p.label}
          </label>
        </div>
      </div>
    `;
  }).join('');
}

async function handlePermissionsSubmit() {
  const btn = document.getElementById('savePermissionsBtn');
  const target = staffUserSelect?.value || 'Staff';

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-2"></i>Saving...`;
  }

  const permissions = {};
  document.querySelectorAll('#permissionsContainer input[type="checkbox"]').forEach(cb => {
    const key = cb.dataset.key;
    if (key) permissions[key] = cb.checked ? 1 : 0;
  });

  try {
    const res = await api.put('/api/admin/permissions', { target, permissions });
    if (res.error) {
      showPermMessage(res.error || res.message, 'danger');
    } else {
      showPermMessage(res.message || 'Permissions updated successfully.', 'success');
    }
  } catch (err) {
    showPermMessage(err.message || 'Failed to update permissions.', 'danger');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-check me-2"></i>Save Staff Permissions`;
    }
  }
}

function renderSystemStatus(s) {
  const statusBadge = document.getElementById('dbConnectionStatus');
  const isConnected = Boolean(s?.db_status?.toLowerCase().includes('connected')) && !s?.error;
  if (statusBadge) {
    statusBadge.className = `badge ${isConnected ? 'bg-success' : 'bg-danger'} px-3 py-1`;
    statusBadge.innerHTML = `<i class="fa-solid ${isConnected ? 'fa-plug-circle-check' : 'fa-triangle-exclamation'} me-1"></i>${isConnected ? 'Connected' : 'Unavailable'}`;
  }
  const statusText = document.getElementById('dbStatusText');
  if (statusText) {
    statusText.textContent = isConnected ? 'Oracle connection responded successfully' : s?.message || 'Database unavailable';
  }
  const banner = document.getElementById('dbVersionBanner');
  if (banner) {
    banner.textContent = s?.db_version || s?.message || 'Oracle version unavailable';
  }

  if (!isConnected) return;

  const grid = document.getElementById('dbStatusMetricsGrid');
  if (!grid) return;

  const metrics = [
    { label: 'Books (Titles)', count: s.TOTAL_BOOKS || 0, icon: 'fa-book', color: 'primary' },
    { label: 'Book Copies (Physical)', count: s.TOTAL_COPIES || 0, icon: 'fa-barcode', color: 'secondary' },
    { label: 'Available Copies', count: s.TOTAL_AVAILABLE_COPIES || 0, icon: 'fa-check', color: 'success' },
    { label: 'Registered Members', count: s.TOTAL_MEMBERS || 0, icon: 'fa-users', color: 'info' },
    { label: 'Active Borrow Loans', count: s.ACTIVE_LOANS || 0, icon: 'fa-book-open-reader', color: 'warning' },
    { label: 'Settled Returns', count: s.TOTAL_RETURNED || 0, icon: 'fa-rotate-left', color: 'success' },
    { label: 'Pending Reservations', count: s.PENDING_RESERVATIONS || 0, icon: 'fa-bookmark', color: 'info' },
    { label: 'Unpaid Overdue Fines', count: s.UNPAID_FINES || 0, icon: 'fa-file-invoice-dollar', color: 'danger' },
    { label: 'Security Accounts', count: s.TOTAL_USERS || 0, icon: 'fa-user-shield', color: 'dark' },
    { label: 'System Audit Logs', count: s.SYSTEM_LOGS || 0, icon: 'fa-clock-rotate-left', color: 'primary' },
  ];

  grid.innerHTML = metrics.map(m => `
    <div class="col-6 col-md-4 col-lg-3 col-xl">
      <div class="card border-0 shadow-sm p-3">
        <span class="text-muted small fw-semibold text-truncate d-block">${m.label}</span>
        <h4 class="fw-bold mb-0 text-${m.color} mt-1">${m.count}</h4>
      </div>
    </div>
  `).join('');
}

async function downloadDatabaseBackup(button) {
  if (button) {
    button.disabled = true;
    button.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-2"></i>Exporting DB Tables...`;
  }

  try {
    const res = await fetch(`${api.baseUrl}/api/admin/backup`, {
      headers: { Authorization: `Bearer ${api.getToken()}` }
    });
    if (!res.ok) throw new Error('Failed to generate database snapshot.');

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oracle-library-backup-${new Date().toISOString().substring(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showSettingsMessage('Partial operational-data snapshot exported. This file is not a complete or restorable Oracle backup.', 'warning');
  } catch (err) {
    showSettingsMessage(err.message || 'Backup failed.', 'danger');
  } finally {
    if (button) {
      button.disabled = false;
      button.innerHTML = `<i class="fa-solid fa-download me-2"></i>Export Partial Data Snapshot (JSON)`;
    }
  }
}

function showSettingsMessage(msg, type = 'info') {
  if (!settingsMessage) return;
  settingsMessage.innerHTML = `<div class="alert alert-${type} alert-dismissible fade show py-2 mb-0" role="alert">
    ${escapeHtml(msg)}
    <button type="button" class="btn-close py-2" data-bs-dismiss="alert"></button>
  </div>`;
}

function showPermMessage(msg, type = 'info') {
  if (!permissionsMessage) return;
  permissionsMessage.innerHTML = `<span class="badge bg-${type} p-2">${escapeHtml(msg)}</span>`;
  setTimeout(() => { if (permissionsMessage) permissionsMessage.innerHTML = ''; }, 4000);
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
