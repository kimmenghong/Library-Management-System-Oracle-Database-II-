const api = {
  baseUrl: '',
  getToken() {
    return localStorage.getItem('library_token');
  },
  getUser() {
    const savedUser = localStorage.getItem('library_user');
    if (savedUser) {
      try {
        return JSON.parse(savedUser);
      } catch (err) {
        localStorage.removeItem('library_user');
      }
    }
    return decodeToken(this.getToken());
  },
  async request(path, method = 'GET', data = null) {
    const headers = { 'Content-Type': 'application/json' };
    const token = this.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const config = { method, headers };
    if (data) config.body = JSON.stringify(data);
    try {
      const res = await fetch(this.baseUrl + path, config);
      const body = await res.json().catch(() => ({}));
      if (res.status === 401 && path !== '/api/auth/login') {
        clearSession();
        window.location.href = 'login.html';
        return body || { message: 'Unauthorized' };
      }
      if (!res.ok) {
        if (!body.error && body.message) body.error = body.message;
        body.statusCode = res.status;
        return body;
      }
      return body;
    } catch (err) {
      console.error('API request failed:', err);
      return { message: 'Network connection failed', error: 'Network error' };
    }
  },
  get(path) { return this.request(path, 'GET'); },
  post(path, data) { return this.request(path, 'POST', data); },
  put(path, data) { return this.request(path, 'PUT', data); },
  delete(path) { return this.request(path, 'DELETE'); },
  assetUrl(path) {
    return path && path.startsWith('/') ? this.baseUrl + path : path;
  },
  getBookCoverUrl(book, preferThumbnail = false) {
    if (!book) return '';
    let imageUrl = book.IMAGE_URL || book.image_url;
    if (!imageUrl) return '';
    if (imageUrl.startsWith('/uploads/')) {
      const parts = imageUrl.split('/');
      const filename = parts.pop();
      if (preferThumbnail) {
        const thumbName = filename.startsWith('thumb_') ? filename : 'thumb_' + filename;
        return this.baseUrl + '/uploads/' + thumbName;
      }
      return this.baseUrl + imageUrl;
    }
    return imageUrl;
  },
  async upload(path, formData) {
    const headers = {};
    const token = this.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      const res = await fetch(this.baseUrl + path, { method: 'POST', headers, body: formData });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) {
        clearSession();
        window.location.href = 'login.html';
        return { message: 'Unauthorized' };
      }
      if (!res.ok) return { ...body, error: body.message || 'Cover upload failed' };
      return body;
    } catch (err) {
      console.error('File upload failed:', err);
      return { message: 'Upload network error', error: 'Upload network error' };
    }
  },
};

function getBookCoverUrl(book, preferThumbnail = false) {
  return api.getBookCoverUrl(book, preferThumbnail);
}

function getBookCoverMarkup(url, title = 'Book', localFallbackUrl = '') {
  const cleanTitle = escapeHtml(title || 'Book');
  if (url && typeof url === 'string' && url.trim().length > 0) {
    const escapedUrl = escapeHtml(url);
    const escapedFallbackUrl = escapeHtml(localFallbackUrl || '');
    return `<div class="book-cover-wrap"><img src="${escapedUrl}" alt="${cleanTitle}" data-local-fallback="${escapedFallbackUrl}" class="book-cover-img" onerror="if(this.dataset.localFallback && !this.dataset.localFallbackUsed){this.dataset.localFallbackUsed='1';this.src=this.dataset.localFallback}else{this.onerror=null;this.parentElement.outerHTML=renderFallbackCover(this.alt)}" loading="lazy"></div>`;
  }
  if (localFallbackUrl) {
    return `<div class="book-cover-wrap"><img src="${escapeHtml(localFallbackUrl)}" alt="${cleanTitle}" class="book-cover-img" onerror="this.onerror=null;this.parentElement.outerHTML=renderFallbackCover(this.alt)" loading="lazy"></div>`;
  }
  return renderFallbackCover(cleanTitle);
}

function renderFallbackCover(title) {
  const shortTitle = String(title || 'Book').substring(0, 16);
  return `<div class="book-cover-fallback" title="${escapeHtml(title)}"><i class="fa-solid fa-book"></i><span>${escapeHtml(shortTitle)}</span></div>`;
}

// Categorized sidebar sections (clean Staff & Admin views)
const sidebarSections = [
  {
    title: 'OVERVIEW',
    links: [
      { href: 'dashboard.html', icon: 'fa-chart-line', label: 'Dashboard', perm: 'DASHBOARD' }
    ]
  },
  {
    title: 'CATALOG MANAGEMENT',
    links: [
      { href: 'books.html', icon: 'fa-book', label: 'Books', perm: 'VIEW_BOOKS' },
      { href: 'authors.html', icon: 'fa-feather-pointed', label: 'Authors', perm: 'VIEW_BOOKS', adminOnly: true },
      { href: 'categories.html', icon: 'fa-layer-group', label: 'Categories', perm: 'VIEW_BOOKS', adminOnly: true },
      { href: 'members.html', icon: 'fa-user-group', label: 'Members', perm: 'VIEW_MEMBERS' }
    ]
  },
  {
    title: 'LIBRARY OPERATIONS',
    links: [
      { href: 'borrow.html', icon: 'fa-arrow-right-arrow-left', label: 'Borrow', perm: 'BORROW_BOOK' },
      { href: 'return.html', icon: 'fa-rotate-left', label: 'Return', perm: 'RETURN_BOOK' },
      { href: 'reservations.html', icon: 'fa-calendar-check', label: 'Reservations', perm: 'VIEW_RESERVATIONS' },
      { href: 'fines.html', icon: 'fa-receipt', label: 'Fines & Payments', perm: 'MANAGE_PAYMENTS' },
      { href: 'barcode.html', icon: 'fa-barcode', label: 'Barcode', perm: 'BARCODE_SEARCH' }
    ]
  },
  {
    title: 'ADMINISTRATION',
    staffTitle: 'REPORTS',
    links: [
      { href: 'reports.html', icon: 'fa-file-lines', label: 'Reports', perm: 'VIEW_REPORTS' },
      { href: 'users.html', icon: 'fa-users-gear', label: 'Users', perm: 'MANAGE_STAFF', adminOnly: true },
      { href: 'activity.html', icon: 'fa-clock-rotate-left', label: 'Activity Logs', perm: 'MANAGE_STAFF', adminOnly: true },
      { href: 'settings.html', icon: 'fa-sliders', label: 'Settings', perm: 'SETTINGS', adminOnly: true }
    ]
  }
];

const pageAccess = {
  'authors.html': ['Admin'],
  'categories.html': ['Admin'],
  'users.html': ['Admin'],
  'settings.html': ['Admin'],
  'activity.html': ['Admin'],
};

const pagePermissions = {
  'dashboard.html': 'DASHBOARD',
  'books.html': 'VIEW_BOOKS',
  'members.html': 'VIEW_MEMBERS',
  'borrow.html': 'BORROW_BOOK',
  'return.html': 'RETURN_BOOK',
  'reservations.html': 'VIEW_RESERVATIONS',
  'fines.html': 'MANAGE_PAYMENTS',
  'barcode.html': 'BARCODE_SEARCH',
  'reports.html': 'VIEW_REPORTS',
};

function protectPage(allowedRoles = null) {
  if (!api.getToken()) {
    window.location.href = 'login.html';
    return false;
  }
  const user = api.getUser();
  if (!user || !user.role) {
    clearSession();
    window.location.href = 'login.html';
    return false;
  }
  const pageName = getPageName(window.location.pathname) || 'dashboard.html';
  const roles = allowedRoles || pageAccess[pageName];
  if (roles && !roles.map(normalizeRole).includes(normalizeRole(user.role))) {
    window.location.href = 'dashboard.html?access=denied';
    return false;
  }
  return true;
}

let userProfilePromise = null;
let userPermissionsCache = null;
let userProfileCache = null;

async function fetchAuthProfile() {
  if (userProfilePromise) return userProfilePromise;
  const token = api.getToken();
  if (!token) return { user: null, permissions: {} };

  userProfilePromise = (async () => {
    try {
      const res = await api.get('/api/auth/me');
      if (res && res.user) {
        userProfileCache = res.user;
        localStorage.setItem('library_user', JSON.stringify(res.user));
      }
      if (res && res.permissions) {
        userPermissionsCache = res.permissions;
      }
      return { user: userProfileCache || api.getUser(), permissions: userPermissionsCache || {} };
    } catch (e) {
      return { user: api.getUser(), permissions: {} };
    }
  })();

  return userProfilePromise;
}

async function fetchUserPermissions() {
  const { permissions } = await fetchAuthProfile();
  return permissions || {};
}

const permissionRoutePriority = [
  ['DASHBOARD', 'dashboard.html'],
  ['VIEW_BOOKS', 'books.html'],
  ['BORROW_BOOK', 'borrow.html'],
  ['RETURN_BOOK', 'return.html'],
  ['VIEW_RESERVATIONS', 'reservations.html'],
  ['VIEW_MEMBERS', 'members.html'],
  ['MANAGE_PAYMENTS', 'fines.html'],
  ['BARCODE_SEARCH', 'barcode.html'],
  ['VIEW_REPORTS', 'reports.html'],
];

function getFirstPermittedPage(permissions = {}, fallback = 'dashboard.html') {
  for (const [permKey, pageHref] of permissionRoutePriority) {
    if (Number(permissions?.[permKey]) === 1) return pageHref;
  }
  return fallback;
}

let enforcePermissionPromise = null;

async function enforcePagePermission() {
  if (enforcePermissionPromise) return enforcePermissionPromise;

  enforcePermissionPromise = (async () => {
    const user = api.getUser();
    if (!user || normalizeRole(user.role) === 'admin') return true;

    const pageName = getPageName(window.location.pathname) || 'dashboard.html';
    const requiredPerm = pagePermissions[pageName];
    if (!requiredPerm) return true;

    const perms = await fetchUserPermissions();
    if (perms[requiredPerm] === 1) return true;

    const fallbackPage = getFirstPermittedPage(perms, '');
    if (fallbackPage && fallbackPage !== pageName) {
      window.location.href = `${fallbackPage}?access=denied`;
      return false;
    }

    const main = document.querySelector('main.main-content');
    if (main) {
      main.innerHTML = `
        <div class="container py-5">
          <div class="card border-0 shadow-sm mx-auto" style="max-width: 540px;">
            <div class="card-body p-4 text-center">
              <div class="text-danger mb-3"><i class="fa-solid fa-shield-halved fa-3x"></i></div>
              <h3 class="h5 fw-bold text-dark mb-2">Access Restricted</h3>
              <p class="text-secondary small mb-3">
                Your staff account does not currently have the <code>${escapeHtml(requiredPerm)}</code> permission required for this page.
                Please contact your Library Administrator to request access.
              </p>
              <div class="d-flex justify-content-center gap-2 flex-wrap">
                <button type="button" class="btn btn-outline-danger btn-sm" id="deniedLogoutBtn">
                  <i class="fa-solid fa-right-from-bracket me-1"></i>Logout
                </button>
              </div>
            </div>
          </div>
        </div>
      `;
      document.getElementById('deniedLogoutBtn')?.addEventListener('click', () => {
        clearSession();
        window.location.href = 'login.html';
      });
    }
    return false;
  })();

  return enforcePermissionPromise;
}

async function renderRoleNavigation() {
  const nav = document.querySelector('.sidebar-nav');
  if (!nav) return;

  const user = api.getUser();
  const isAdmin = normalizeRole(user?.role) === 'admin';
  const perms = isAdmin ? {} : await fetchUserPermissions();
  const currentPage = getPageName(window.location.pathname) || 'dashboard.html';

  let html = '';
  sidebarSections.forEach(section => {
    const visibleLinks = section.links.filter(link => {
      if (isAdmin) return true;
      if (link.adminOnly) return false;
      if (pageAccess[link.href] && !pageAccess[link.href].map(normalizeRole).includes('staff')) {
        return false;
      }
      return perms[link.perm] === 1;
    });

    if (visibleLinks.length > 0) {
      const sectionLabel = (!isAdmin && section.staffTitle) ? section.staffTitle : section.title;
      html += `<div class="sidebar-section-title">${sectionLabel}</div>`;
      visibleLinks.forEach(link => {
        const isActive = link.href === currentPage;
        html += `
          <a class="nav-link ${isActive ? 'active' : ''}" href="${link.href}">
            <i class="fa-solid ${link.icon} sidebar-icon"></i>
            <span>${link.label}</span>
          </a>
        `;
      });
    }
  });

  nav.innerHTML = html;
}

function renderProfileDropdown() {
  const user = api.getUser();
  const logoutBtn = document.getElementById('logoutBtn');
  if (!user || !logoutBtn) return;
  if (document.getElementById('userProfileDropdown')) return;

  const isAdmin = normalizeRole(user.role) === 'admin';
  const roleLabel = isAdmin ? 'ADMIN' : 'STAFF';
  const displayName = user.full_name || user.username || 'User';

  const wrapper = document.createElement('div');
  wrapper.className = 'dropdown';
  wrapper.id = 'userProfileDropdown';
  wrapper.innerHTML = `
    <button class="btn btn-light border btn-sm dropdown-toggle d-inline-flex align-items-center gap-2 profile-dropdown-btn"
            type="button" id="profileMenuBtn" data-bs-toggle="dropdown" aria-expanded="false">
      <i class="fa-solid ${isAdmin ? 'fa-user-shield text-primary' : 'fa-user-tie text-success'}"></i>
      <span class="fw-semibold text-dark" id="headerProfileName">${escapeHtml(displayName)}</span>
      <span class="badge ${isAdmin ? 'bg-primary-subtle text-primary' : 'bg-success-subtle text-success'} text-uppercase" style="font-size: 0.65rem;">${roleLabel}</span>
    </button>
    <ul class="dropdown-menu dropdown-menu-end shadow-sm border" aria-labelledby="profileMenuBtn" style="min-width: 210px;">
      <li class="px-3 py-2 border-bottom bg-light">
        <div class="small fw-bold text-dark" id="dropdownFullName">${escapeHtml(displayName)}</div>
        <div class="text-muted" style="font-size: 0.72rem;">@${escapeHtml(user.username || '')} &bull; ${roleLabel}</div>
      </li>
      <li>
        <button type="button" class="dropdown-item small py-2" id="openMyProfileBtn">
          <i class="fa-regular fa-id-card me-2 text-primary"></i>My Profile
        </button>
      </li>
      <li>
        <button type="button" class="dropdown-item small py-2" id="openChangePassBtn">
          <i class="fa-solid fa-key me-2 text-warning"></i>Change Password
        </button>
      </li>
      <li><hr class="dropdown-divider my-1"></li>
      <li>
        <button type="button" class="dropdown-item small py-2 text-danger" id="dropdownLogoutBtn">
          <i class="fa-solid fa-right-from-bracket me-2"></i>Logout
        </button>
      </li>
    </ul>
  `;

  logoutBtn.replaceWith(wrapper);
  injectProfileModals();

  document.getElementById('openMyProfileBtn')?.addEventListener('click', openMyProfileModal);
  document.getElementById('openChangePassBtn')?.addEventListener('click', openChangePasswordModal);
  document.getElementById('dropdownLogoutBtn')?.addEventListener('click', () => {
    document.body.classList.add('page-loading');
    clearSession();
    window.location.href = 'login.html';
  });

  // Update with fresh /api/auth/me profile
  fetchAuthProfile().then(({ user: freshUser }) => {
    if (!freshUser) return;
    const nameEl = document.getElementById('headerProfileName');
    const ddEl = document.getElementById('dropdownFullName');
    if (nameEl) nameEl.textContent = freshUser.full_name || freshUser.username || displayName;
    if (ddEl) ddEl.textContent = freshUser.full_name || freshUser.username || displayName;
  });
}

function injectProfileModals() {
  if (document.getElementById('sharedProfileModal')) return;

  const modalHtml = `
    <!-- My Profile Modal -->
    <div class="modal fade" id="sharedProfileModal" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow">
          <div class="modal-header bg-light">
            <h5 class="modal-title fs-6 fw-bold"><i class="fa-solid fa-id-badge text-primary me-2"></i>Account Profile</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body p-4">
            <div class="row g-3 small">
              <div class="col-6">
                <span class="text-muted d-block">Username</span>
                <strong class="text-dark fs-6" id="profUsername">-</strong>
              </div>
              <div class="col-6">
                <span class="text-muted d-block">Role</span>
                <span id="profRole">-</span>
              </div>
              <div class="col-6">
                <span class="text-muted d-block">Display Name</span>
                <strong class="text-dark" id="profFullName">-</strong>
              </div>
              <div class="col-6">
                <span class="text-muted d-block">Account Status</span>
                <span id="profStatus">-</span>
              </div>
              <div class="col-6">
                <span class="text-muted d-block">Email</span>
                <span class="text-dark" id="profEmail">-</span>
              </div>
              <div class="col-6">
                <span class="text-muted d-block">Last Login</span>
                <span class="text-dark" id="profLastLogin">-</span>
              </div>
            </div>
            <div class="alert alert-light border mt-3 mb-0 small text-muted">
              <i class="fa-solid fa-lock me-1"></i>Role, permissions, and account status are managed by the System Administrator.
            </div>
          </div>
          <div class="modal-footer bg-light">
            <button type="button" class="btn btn-outline-primary btn-sm" id="switchToChangePwdBtn">
              <i class="fa-solid fa-key me-1"></i>Change Password
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Change Password Modal -->
    <div class="modal fade" id="sharedChangePasswordModal" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content border-0 shadow">
          <form id="sharedChangePasswordForm">
            <div class="modal-header bg-light">
              <h5 class="modal-title fs-6 fw-bold"><i class="fa-solid fa-key text-warning me-2"></i>Change Password</h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div class="modal-body p-4">
              <div class="mb-3">
                <label class="form-label small fw-semibold" for="curPwdInput">Current Password <span class="text-danger">*</span></label>
                <input type="password" id="curPwdInput" class="form-control form-control-sm" autocomplete="current-password" required>
              </div>
              <div class="mb-3">
                <label class="form-label small fw-semibold" for="newPwdInput">New Password <span class="text-danger">*</span></label>
                <input type="password" id="newPwdInput" class="form-control form-control-sm" minlength="12" autocomplete="new-password" required>
                <div class="form-text small">Use at least 12 characters.</div>
              </div>
              <div class="mb-2">
                <label class="form-label small fw-semibold" for="confirmPwdInput">Confirm New Password <span class="text-danger">*</span></label>
                <input type="password" id="confirmPwdInput" class="form-control form-control-sm" minlength="6" autocomplete="new-password" required>
              </div>
              <div id="changePwdMessage" class="mt-3"></div>
            </div>
            <div class="modal-footer bg-light">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
              <button type="submit" class="btn btn-primary btn-sm" id="saveChangedPwdBtn">
                <i class="fa-solid fa-check me-1"></i>Update Password
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);

  document.getElementById('switchToChangePwdBtn')?.addEventListener('click', () => {
    const profModal = bootstrap.Modal.getInstance(document.getElementById('sharedProfileModal'));
    if (profModal) profModal.hide();
    openChangePasswordModal();
  });

  document.getElementById('sharedChangePasswordForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const current_password = document.getElementById('curPwdInput').value;
    const new_password = document.getElementById('newPwdInput').value;
    const confirm_password = document.getElementById('confirmPwdInput').value;
    const msgEl = document.getElementById('changePwdMessage');
    const saveBtn = document.getElementById('saveChangedPwdBtn');

    if (new_password !== confirm_password) {
      msgEl.innerHTML = `<div class="alert alert-danger py-2 small mb-0">New password and confirmation do not match.</div>`;
      return;
    }

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-1"></i>Updating...`;
    }
    msgEl.innerHTML = '';

    try {
      const res = await api.post('/api/auth/change-password', {
        current_password,
        new_password,
        confirm_password,
      });

      if (res.error || (res.statusCode && res.statusCode >= 400)) {
        msgEl.innerHTML = `<div class="alert alert-danger py-2 small mb-0">${escapeHtml(res.error || res.message || 'Password update failed.')}</div>`;
      } else {
        msgEl.innerHTML = `<div class="alert alert-success py-2 small mb-0"><i class="fa-solid fa-circle-check me-1"></i>${escapeHtml(res.message)}</div>`;
        e.target.reset();
        setTimeout(() => {
          bootstrap.Modal.getInstance(document.getElementById('sharedChangePasswordModal'))?.hide();
        }, 1200);
      }
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = `<i class="fa-solid fa-check me-1"></i>Update Password`;
      }
    }
  });
}

async function openMyProfileModal() {
  if (typeof bootstrap === 'undefined') return;
  const modal = new bootstrap.Modal(document.getElementById('sharedProfileModal'));
  modal.show();

  const { user } = await fetchAuthProfile();
  if (!user) return;
  document.getElementById('profUsername').textContent = user.username || '-';
  document.getElementById('profFullName').textContent = user.full_name || user.username || '-';
  document.getElementById('profRole').innerHTML = `<span class="badge bg-${normalizeRole(user.role) === 'admin' ? 'primary' : 'success'}">${escapeHtml(user.role || 'Staff')}</span>`;
  document.getElementById('profStatus').innerHTML = `<span class="badge bg-${String(user.status || 'Active').toLowerCase() === 'active' ? 'success' : 'secondary'}">${escapeHtml(user.status || 'Active')}</span>`;
  document.getElementById('profEmail').textContent = user.email || 'Not configured';
  document.getElementById('profLastLogin').textContent = user.last_login ? formatDateTime(user.last_login) : 'Current session';
}

function openChangePasswordModal() {
  if (typeof bootstrap === 'undefined') return;
  const form = document.getElementById('sharedChangePasswordForm');
  const msgEl = document.getElementById('changePwdMessage');
  if (form) form.reset();
  if (msgEl) msgEl.innerHTML = '';
  const modal = new bootstrap.Modal(document.getElementById('sharedChangePasswordModal'));
  modal.show();
}

async function applyRoleVisibility() {
  const user = api.getUser();
  const isAdmin = normalizeRole(user?.role) === 'admin';
  document.body.classList.toggle('staff-session', !isAdmin);
  document.body.classList.toggle('admin-session', isAdmin);

  document.querySelectorAll('[data-admin-only]').forEach(element => {
    element.classList.toggle('d-none', !isAdmin);
  });

  document.querySelectorAll('[data-staff-only]').forEach(element => {
    element.classList.toggle('d-none', isAdmin);
  });

  if (!isAdmin) {
    const perms = await fetchUserPermissions();
    document.querySelectorAll('[data-permission]').forEach(element => {
      const requiredKey = element.dataset.permission;
      if (requiredKey && perms[requiredKey] !== 1) {
        element.classList.add('d-none');
      } else if (requiredKey && perms[requiredKey] === 1) {
        element.classList.remove('d-none');
      }
    });
  }
}

function renderLogout() {
  renderProfileDropdown();
  applyRoleVisibility();
}

// Notification Center Header Component
async function initNotificationCenter() {
  let bell = document.getElementById('notificationBell') || document.getElementById('resetNotificationBell');
  if (!bell) return;

  const user = api.getUser();
  const isAdmin = normalizeRole(user?.role) === 'admin';
  if (!isAdmin) {
    const perms = await fetchUserPermissions();
    if (perms.VIEW_NOTIFICATIONS !== 1) {
      bell.classList.add('d-none');
      return;
    }
  }

  bell.classList.remove('d-none');
  bell.classList.add('notification-bell-btn');
  bell.innerHTML = `
    <i class="fa-solid fa-bell"></i>
    <span class="notification-badge d-none" id="globalNotifBadge">0</span>
  `;
  bell.setAttribute('aria-haspopup', 'dialog');
  bell.setAttribute('aria-expanded', 'false');

  let dropdown = document.getElementById('notificationDropdown');
  if (!dropdown) {
    dropdown = document.createElement('div');
    dropdown.id = 'notificationDropdown';
    dropdown.className = 'notification-dropdown d-none';
    dropdown.setAttribute('role', 'region');
    dropdown.setAttribute('aria-label', 'Notification Center');
    dropdown.innerHTML = `
      <div class="notif-header">
        <div class="d-flex align-items-center gap-2">
          <i class="fa-solid fa-bell text-primary"></i>
          <strong>Notification Center</strong>
        </div>
        <button type="button" class="btn btn-sm btn-link text-decoration-none p-0 text-muted" id="markAllReadBtn">Mark all as read</button>
      </div>
      <div class="notif-list" id="notifList" tabindex="0" aria-label="Notifications">
        <div class="p-3 text-center text-muted"><i class="fa-solid fa-spinner fa-spin me-1"></i> Loading notifications...</div>
      </div>
      <div class="notif-footer">
        <a href="dashboard.html" class="small text-decoration-none">View operational desk <i class="fa-solid fa-arrow-right ms-1"></i></a>
      </div>
    `;
  }
  document.body.appendChild(dropdown);
  bell.setAttribute('aria-controls', dropdown.id);

  function positionDropdown() {
    const bellBounds = bell.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight;
    const padding = 8;
    const gap = 8;
    const width = Math.max(0, Math.min(400, viewportWidth - padding * 2));
    const left = Math.max(padding, Math.min(bellBounds.right - width, viewportWidth - width - padding));
    const belowSpace = viewportHeight - bellBounds.bottom - gap - padding;
    const aboveSpace = bellBounds.top - gap - padding;
    const placeAbove = belowSpace < 220 && aboveSpace > belowSpace;
    const availableSpace = placeAbove ? aboveSpace : belowSpace;

    dropdown.style.width = `${width}px`;
    dropdown.style.maxHeight = `${Math.max(0, Math.min(450, availableSpace))}px`;
    dropdown.style.left = `${left}px`;
    dropdown.style.right = 'auto';
    if (placeAbove) {
      dropdown.style.top = 'auto';
      dropdown.style.bottom = `${viewportHeight - bellBounds.top + gap}px`;
    } else {
      dropdown.style.top = `${bellBounds.bottom + gap}px`;
      dropdown.style.bottom = 'auto';
    }
  }

  function repositionIfOpen() {
    if (!dropdown.classList.contains('d-none')) positionDropdown();
  }

  bell.addEventListener('click', (e) => {
    e.stopPropagation();
    const isVisible = !dropdown.classList.contains('d-none');
    closeAllDropdowns();
    if (!isVisible) {
      dropdown.classList.remove('d-none');
      bell.setAttribute('aria-expanded', 'true');
      positionDropdown();
      loadNotifications();
    }
  });

  document.addEventListener('click', (e) => {
    if (!dropdown.contains(e.target) && !bell.contains(e.target)) {
      closeAllDropdowns();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !dropdown.classList.contains('d-none')) {
      closeAllDropdowns();
      bell.focus();
    }
  });

  window.addEventListener('resize', repositionIfOpen);
  window.addEventListener('scroll', repositionIfOpen, { passive: true });

  document.getElementById('markAllReadBtn')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    await api.put('/api/notifications/read-all');
    await loadNotifications();
  });

  loadNotifications(true);
}

function closeAllDropdowns() {
  document.querySelectorAll('.notification-dropdown').forEach(d => d.classList.add('d-none'));
  document.querySelectorAll('#notificationBell, #resetNotificationBell').forEach(bell => {
    bell.setAttribute('aria-expanded', 'false');
  });
}

async function loadNotifications(countOnly = false) {
  try {
    const res = await api.get('/api/notifications');
    if (res.statusCode === 403) return;
    const badge = document.getElementById('globalNotifBadge') || document.getElementById('resetNotificationBadge');
    const count = Number(res.unread_count || 0);

    if (badge) {
      if (count > 0) {
        badge.textContent = count > 99 ? '99+' : count;
        badge.classList.remove('d-none');
      } else {
        badge.classList.add('d-none');
      }
    }

    if (countOnly) return;

    const list = document.getElementById('notifList');
    if (!list) return;

    const items = res.notifications || [];
    if (!items.length) {
      list.innerHTML = `<div class="p-4 text-center text-muted small"><i class="fa-solid fa-circle-check text-success fs-4 d-block mb-2"></i>No new notifications</div>`;
      return;
    }

    list.innerHTML = items.map(n => {
      const icon = getNotifIcon(n.NOTIFICATION_TYPE);
      const isUnread = Number(n.IS_READ) === 0;
      const timeStr = formatTimeAgo(n.CREATED_AT);
      return `
        <div class="notif-item ${isUnread ? 'unread' : ''}" data-id="${n.NOTIFICATION_ID}" data-url="${escapeHtml(n.LINK_URL || '')}">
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

    list.querySelectorAll('.notif-item').forEach(item => {
      item.addEventListener('click', async () => {
        const id = item.dataset.id;
        const url = item.dataset.url;
        try {
          await api.put(`/api/notifications/${id}/read`);
        } catch (e) {}
        if (url) {
          window.location.href = url;
        } else {
          await loadNotifications();
        }
      });
    });
  } catch (err) {
    console.warn('Failed to load notifications:', err);
  }
}

function getNotifIcon(type) {
  switch (type) {
    case 'OVERDUE':
      return { name: 'fa-clock', tone: 'danger' };
    case 'DUE_TODAY':
      return { name: 'fa-calendar-day', tone: 'warning' };
    case 'LOW_STOCK':
      return { name: 'fa-triangle-exclamation', tone: 'warning' };
    case 'NEW_RESERVATION':
      return { name: 'fa-calendar-check', tone: 'primary' };
    case 'RESERVATION_EXPIRING':
      return { name: 'fa-hourglass-half', tone: 'warning' };
    case 'PASSWORD_RESET':
      return { name: 'fa-key', tone: 'info' };
    default:
      return { name: 'fa-bell', tone: 'primary' };
  }
}

function formatTimeAgo(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffSec = Math.floor((now - date) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function formatDate(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function formatCurrency(amount) {
  const num = Number(amount || 0);
  return '$' + num.toFixed(2);
}

function getPageName(path) {
  if (!path) return '';
  const cleanPath = path.split('?')[0].split('#')[0];
  return cleanPath.substring(cleanPath.lastIndexOf('/') + 1);
}

function decodeToken(token) {
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const paddedBase64 = base64.padEnd(base64.length + ((4 - base64.length % 4) % 4), '=');
    const decoded = JSON.parse(atob(paddedBase64));
    return {
      user_id: decoded.user_id,
      username: decoded.username,
      role: decoded.role,
    };
  } catch (err) {
    return null;
  }
}

function normalizeRole(role) {
  return String(role || '').toLowerCase();
}

function clearSession() {
  localStorage.removeItem('library_token');
  localStorage.removeItem('library_user');
  userPermissionsCache = null;
  userProfileCache = null;
  userProfilePromise = null;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(message, type = 'success') {
  let toastContainer = document.getElementById('appToastContainer');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'appToastContainer';
    toastContainer.className = 'toast-container position-fixed bottom-0 end-0 p-3';
    toastContainer.style.zIndex = '9999';
    document.body.appendChild(toastContainer);
  }

  const bgClass = type === 'success' ? 'bg-success text-white' : (type === 'danger' ? 'bg-danger text-white' : 'bg-primary text-white');
  const icon = type === 'success' ? 'fa-circle-check' : (type === 'danger' ? 'fa-circle-xmark' : 'fa-circle-info');
  const toastId = 'toast_' + Date.now();

  const toastEl = document.createElement('div');
  toastEl.className = `toast align-items-center border-0 ${bgClass} show`;
  toastEl.id = toastId;
  toastEl.role = 'alert';
  toastEl.innerHTML = `
    <div class="d-flex">
      <div class="toast-body d-flex align-items-center gap-2">
        <i class="fa-solid ${icon}"></i>
        <span>${escapeHtml(message)}</span>
      </div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
    </div>
  `;
  toastContainer.appendChild(toastEl);
  setTimeout(() => {
    toastEl.classList.remove('show');
    setTimeout(() => toastEl.remove(), 300);
  }, 4000);
}

async function initNavigationFeedback() {
  if (!document.querySelector('.sidebar-nav')) return;
  const allowed = await enforcePagePermission();
  if (!allowed) return;
  await renderRoleNavigation();
  renderProfileDropdown();
  await applyRoleVisibility();
  await initNotificationCenter();

  const currentPage = getPageName(window.location.pathname) || 'index.html';
  const sidebarLinks = document.querySelectorAll('.sidebar-nav .nav-link');
  sidebarLinks.forEach(link => {
    const linkPage = getPageName(link.getAttribute('href'));
    link.classList.toggle('active', linkPage === currentPage);
  });
}

document.addEventListener('DOMContentLoaded', initNavigationFeedback);
