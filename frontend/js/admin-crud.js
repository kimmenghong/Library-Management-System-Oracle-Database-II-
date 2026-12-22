protectPage(['Admin']);
renderLogout();

const adminConfigs = {
  authors: {
    endpoint: '/api/authors',
    idKey: 'AUTHOR_ID',
    fields: ['author_name', 'nationality', 'description'],
    columns: ['AUTHOR_ID', 'AUTHOR_NAME', 'NATIONALITY', 'DESCRIPTION'],
  },
  categories: {
    endpoint: '/api/categories',
    idKey: 'CATEGORY_ID',
    fields: ['category_name', 'description'],
    columns: ['CATEGORY_ID', 'CATEGORY_NAME', 'DESCRIPTION'],
  },
  users: {
    endpoint: '/api/users',
    idKey: 'USER_ID',
    fields: ['username', 'password', 'role', 'status'],
    columns: ['USER_ID', 'USERNAME', 'ROLE', 'STATUS'],
  },
};

const pageType = document.body.dataset.adminPage;
const config = adminConfigs[pageType];
const form = document.getElementById('adminCrudForm');
const message = document.getElementById('crudMessage');
const tableBody = document.querySelector('#adminCrudTable tbody');
const recordIdInput = document.getElementById('record_id');
let records = [];

form?.addEventListener('submit', async event => {
  event.preventDefault();
  const payload = buildPayload();
  const recordId = recordIdInput.value;
  const response = recordId
    ? await api.put(`${config.endpoint}/${recordId}`, payload)
    : await api.post(config.endpoint, payload);

  showMessage(response.message || 'Saved', response.message && !response.error ? 'success' : 'danger');
  resetForm();
  await loadRecords();
});

document.getElementById('resetCrudForm')?.addEventListener('click', resetForm);

async function loadRecords() {
  records = await api.get(config.endpoint);
  if (!Array.isArray(records) || records.length === 0) {
    tableBody.innerHTML = `<tr><td colspan="${config.columns.length + 1}" class="empty-state">No records found</td></tr>`;
    return;
  }

  tableBody.innerHTML = records.map(record => `
    <tr>
      ${config.columns.map(column => `<td>${escapeHtml(record[column] ?? '')}</td>`).join('')}
      <td>${renderActions(record)}</td>
    </tr>
  `).join('');
}

function renderActions(record) {
  if (isProtectedAdminUser(record)) {
    return '<span class="text-secondary">Protected admin</span>';
  }

  return `
    <div class="table-actions">
      <button class="btn btn-sm btn-outline-primary" data-action="edit" data-id="${record[config.idKey]}"><i class="fa-solid fa-pen"></i>Edit</button>
      <button class="btn btn-sm btn-outline-danger" data-action="delete" data-id="${record[config.idKey]}"><i class="fa-solid fa-trash"></i>Delete</button>
    </div>
  `;
}

tableBody?.addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const recordId = Number(button.dataset.id);
  const record = records.find(item => Number(item[config.idKey]) === recordId);
  if (!record) return;
  if (isProtectedAdminUser(record)) {
    showMessage('The default admin account cannot be edited or deleted.', 'danger');
    return;
  }

  if (button.dataset.action === 'edit') {
    fillForm(record);
  }

  if (button.dataset.action === 'delete') {
    const confirmed = confirm('Delete this record? This action cannot be undone.');
    if (!confirmed) return;
    const response = await api.delete(`${config.endpoint}/${recordId}`);
    showMessage(response.message || 'Delete completed', response.message && !response.error ? 'success' : 'danger');
    await loadRecords();
  }
});

function buildPayload() {
  return config.fields.reduce((payload, field) => {
    const input = document.getElementById(field);
    if (!input) return payload;
    if (pageType === 'users' && field === 'password' && recordIdInput.value && !input.value) return payload;
    payload[field] = input.value.trim();
    return payload;
  }, {});
}

function fillForm(record) {
  recordIdInput.value = record[config.idKey];
  config.fields.forEach(field => {
    const input = document.getElementById(field);
    if (!input) return;
    if (field === 'password') {
      input.value = '';
      input.placeholder = 'Leave blank to keep password';
      return;
    }
    input.value = record[toColumnName(field)] || '';
  });
}

function resetForm() {
  form.reset();
  recordIdInput.value = '';
  const passwordInput = document.getElementById('password');
  if (passwordInput) passwordInput.placeholder = 'Password';
}

function showMessage(text, tone) {
  if (!message) return;
  message.textContent = text;
  message.className = `mt-3 text-${tone}`;
}

function toColumnName(field) {
  return field.toUpperCase();
}

function isProtectedAdminUser(record) {
  return pageType === 'users'
    && (Number(record.USER_ID) === 1001 || String(record.USERNAME || '').toLowerCase() === 'admin');
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

loadRecords();
