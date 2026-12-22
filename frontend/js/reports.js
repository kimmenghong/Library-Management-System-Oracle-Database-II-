/**
 * Reports & Export Center - Semester 2 Upgrade
 * Features:
 * - 9 Oracle database reports with interactive live preview
 * - Custom date range, status, and category filtering
 * - Filtered PDF report generation using server-side PDFKit
 * - Excel CSV export with UTF-8 BOM encoding
 */

protectPage();
renderLogout();

let currentReportType = 'category-report';
let categoriesList = [];

const reportMessage = document.getElementById('reportMessage');
const previewThead = document.getElementById('previewReportThead');
const previewTbody = document.getElementById('previewReportTbody');
const previewTitle = document.getElementById('previewReportTitle');
const previewRecordCount = document.getElementById('previewRecordCount');
const startDateInput = document.getElementById('reportStartDate');
const endDateInput = document.getElementById('reportEndDate');
const statusSelect = document.getElementById('reportStatusFilter');
const categorySelect = document.getElementById('reportCategoryFilter');

document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  await loadCategories();
  updateFilterVisibility();
  await loadActiveReport();
});

async function loadCategories() {
  try {
    const cats = await api.get('/api/categories');
    if (Array.isArray(cats) && categorySelect) {
      categoriesList = cats;
      categorySelect.innerHTML = '<option value="">All Categories</option>' +
        cats.map(c => `<option value="${c.CATEGORY_ID}">${escapeHtml(c.CATEGORY_NAME)}</option>`).join('');
    }
  } catch (e) {
    console.warn('Could not load categories for report filter:', e);
  }
}

function setupEventListeners() {
  // Report selector buttons
  document.querySelectorAll('.report-selector-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      document.querySelectorAll('.report-selector-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentReportType = btn.dataset.report;
      updateFilterVisibility();
      await loadActiveReport();
    });
  });

  // Apply filters
  document.getElementById('applyReportFilterBtn')?.addEventListener('click', async () => {
    await loadActiveReport();
  });

  // Download PDF button
  document.getElementById('downloadPdfBtn')?.addEventListener('click', async (e) => {
    await downloadFile('pdf', e.currentTarget);
  });

  // Export CSV / Excel button
  document.getElementById('downloadCsvBtn')?.addEventListener('click', async (e) => {
    await downloadFile('csv', e.currentTarget);
  });
  document.getElementById('printReportBtn')?.addEventListener('click', () => window.print());
  document.querySelectorAll('[data-preview-report]').forEach(button => button.addEventListener('click', async () => {
    currentReportType = button.dataset.previewReport;
    document.querySelectorAll('.report-selector-btn').forEach(item => item.classList.toggle('active', item.dataset.report === currentReportType));
    updateFilterVisibility();
    await loadActiveReport();
    document.getElementById('previewReportTable')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  document.querySelectorAll('[data-download-report]').forEach(button => button.addEventListener('click', async () => {
    currentReportType = button.dataset.downloadReport;
    document.querySelectorAll('.report-selector-btn').forEach(item => item.classList.toggle('active', item.dataset.report === currentReportType));
    updateFilterVisibility();
    await downloadFile('pdf', button);
  }));
  document.querySelectorAll('[data-export-report]').forEach(button => button.addEventListener('click', async () => {
    await downloadFile('csv', button, button.dataset.exportReport);
  }));
}

function updateFilterVisibility() {
  const catCol = document.getElementById('filterCategoryCol');
  const statusCol = document.getElementById('filterStatusCol');
  const startCol = document.getElementById('filterStartDateCol');
  const endCol = document.getElementById('filterEndDateCol');

  // Categories only applies to book-stock
  if (catCol) catCol.style.display = (currentReportType === 'book-stock') ? 'block' : 'none';

  // Customize status options per report
  if (statusSelect && statusCol) {
    if (currentReportType === 'book-stock') {
      statusCol.style.display = 'block';
      statusSelect.innerHTML = `
        <option value="ALL">All Statuses</option>
        <option value="Active">Active Catalog</option>
        <option value="Inactive">Inactive Catalog</option>
      `;
    } else if (currentReportType === 'members') {
      statusCol.style.display = 'block';
      statusSelect.innerHTML = `
        <option value="ALL">All Statuses</option>
        <option value="Active">Active Members</option>
        <option value="Inactive">Inactive Members</option>
      `;
    } else if (currentReportType === 'borrowing') {
      statusCol.style.display = 'block';
      statusSelect.innerHTML = `
        <option value="ALL">All Statuses</option>
        <option value="Borrowed">Currently Borrowed</option>
        <option value="Returned">Returned Loans</option>
        <option value="Overdue">Overdue Loans</option>
      `;
    } else if (currentReportType === 'reservations') {
      statusCol.style.display = 'block';
      statusSelect.innerHTML = `
        <option value="ALL">All Statuses</option>
        <option value="Pending">Pending</option>
        <option value="Approved">Approved</option>
        <option value="Completed">Completed</option>
        <option value="Cancelled">Cancelled</option>
        <option value="Expired">Expired</option>
      `;
    } else {
      statusCol.style.display = 'none';
    }
  }

  // Date ranges
  const dateApplicable = ['members', 'borrowing', 'returns', 'payment-collection', 'reservations'].includes(currentReportType);
  if (startCol) startCol.style.display = dateApplicable ? 'block' : 'none';
  if (endCol) endCol.style.display = dateApplicable ? 'block' : 'none';
}

function buildQueryString(reportType = currentReportType) {
  const params = new URLSearchParams();
  if (startDateInput?.value) params.append('startDate', startDateInput.value);
  if (endDateInput?.value) params.append('endDate', endDateInput.value);
  if (statusSelect?.value && statusSelect.value !== 'ALL') params.append('status', statusSelect.value);
  if (categorySelect?.value && reportType === 'book-stock') params.append('categoryId', categorySelect.value);
  return params.toString();
}

async function loadActiveReport() {
  if (!previewTbody || !previewThead) return;

  previewTbody.innerHTML = `<tr><td class="text-center py-5 text-muted"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading live Oracle report...</td></tr>`;

  try {
    const qs = buildQueryString();
    const url = `/api/reports/data/${currentReportType}${qs ? `?${qs}` : ''}`;
    const res = await api.get(url);

    if (res && res.data) {
      if (previewTitle) previewTitle.textContent = res.title || 'Library Report';
      if (previewRecordCount) previewRecordCount.textContent = `${res.total_records || res.data.length} records`;
      renderReportTable(res.columns, res.data);
      renderReportSummary(res.summary);
    } else {
      renderReportSummary(null);
      previewTbody.innerHTML = `<tr><td class="text-center py-4 text-warning">Could not load report data.</td></tr>`;
    }
  } catch (err) {
    console.error('Error fetching report:', err);
    renderReportSummary(null);
    previewTbody.innerHTML = `<tr><td class="text-center py-4 text-danger">Failed to load report: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function renderReportSummary(summary) {
  const container = document.getElementById('previewReportSummary');
  if (!container) return;
  if (!summary || !Object.keys(summary).length) { container.hidden = true; container.innerHTML = ''; return; }
  container.hidden = false;
  container.innerHTML = `<div class="row g-2 mb-3">${Object.entries(summary).map(([label, value]) => `<div class="col-6 col-md-4 col-xl"><div class="rounded-3 border bg-light-subtle p-2 h-100"><small class="text-secondary d-block">${escapeHtml(label)}</small><strong class="text-primary fs-5">${escapeHtml(String(value ?? 0))}</strong></div></div>`).join('')}</div>`;
}

function renderReportTable(columns, rows) {
  if (!previewThead || !previewTbody) return;

  if (!columns || columns.length === 0) {
    previewThead.innerHTML = '<tr><th class="ps-3">Data</th></tr>';
    previewTbody.innerHTML = '<tr><td class="text-center py-4 text-muted">No schema columns available.</td></tr>';
    return;
  }

  previewThead.innerHTML = `<tr>${columns.map((col, idx) => `<th class="${idx === 0 ? 'ps-3' : ''}">${escapeHtml(col.label)}</th>`).join('')}</tr>`;

  if (!rows || rows.length === 0) {
    previewTbody.innerHTML = `<tr><td colspan="${columns.length}" class="text-center py-5 text-muted">
      <i class="fa-solid fa-file-circle-xmark fa-2x mb-2 d-block text-secondary"></i>No records found matching the specified report filters.
    </td></tr>`;
    return;
  }

  previewTbody.innerHTML = rows.map(row => {
    return `<tr>${columns.map((col, idx) => {
      const val = row[col.key];
      let formatted = escapeHtml(val !== null && val !== undefined ? String(val) : '-');

      // Nicer styling for currency or status
      if (col.key.includes('FINE') || col.key.includes('AMOUNT')) {
        formatted = `<strong class="text-dark">$${Number(val || 0).toFixed(2)}</strong>`;
      } else if (col.key === 'STATUS' || col.key === 'FINE_STATUS') {
        const str = String(val || '');
        if (str === 'Active' || str === 'Paid' || str === 'Approved' || str === 'Available') {
          formatted = `<span class="badge bg-success">${str}</span>`;
        } else if (str === 'Overdue' || str === 'Unpaid' || str === 'Rejected' || str === 'Expired') {
          formatted = `<span class="badge bg-danger">${str}</span>`;
        } else if (str === 'Pending' || str === 'Damaged') {
          formatted = `<span class="badge bg-warning text-dark">${str}</span>`;
        } else {
          formatted = `<span class="badge bg-secondary">${str}</span>`;
        }
      } else if (col.key.includes('BARCODE') || col.key.includes('ISBN') || col.key.includes('CODE')) {
        formatted = `<span class="font-monospace small">${formatted}</span>`;
      }

      return `<td class="${idx === 0 ? 'ps-3' : ''}">${formatted}</td>`;
    }).join('')}</tr>`;
  }).join('');
}

async function downloadFile(format, button, reportType = currentReportType) {
  if (button) {
    button.disabled = true;
    button.classList.add('is-loading');
  }
  showReportMessage(`Generating ${format.toUpperCase()} report from Oracle Database...`, 'info');

  try {
    const qs = buildQueryString(reportType);
    const endpoint = format === 'pdf' ? `/api/reports/pdf/${reportType}` : `/api/reports/export/${reportType}`;
    const url = `${api.baseUrl}${endpoint}${qs ? `?${qs}` : ''}`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${api.getToken()}` }
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      showReportMessage(errJson.message || `Failed to download ${format.toUpperCase()} report.`, 'danger');
      return;
    }

    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    const reportFileNames = { 'category-report': 'category-count-report', 'inventory-report': 'complete-book-inventory-report' };
    a.download = `${reportFileNames[reportType] || `${reportType}-report`}.${format === 'pdf' ? 'pdf' : 'csv'}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(blobUrl);

    showReportMessage(`${format.toUpperCase()} report exported successfully.`, 'success');
  } catch (err) {
    showReportMessage(`Export error: ${err.message}`, 'danger');
  } finally {
    if (button) {
      button.disabled = false;
      button.classList.remove('is-loading');
    }
  }
}

function showReportMessage(msg, type = 'info') {
  if (!reportMessage) return;
  if (!msg) {
    reportMessage.innerHTML = '';
    return;
  }
  reportMessage.innerHTML = `<div class="alert alert-${type} alert-dismissible fade show py-2 mb-0" role="alert">
    ${escapeHtml(msg)}
    <button type="button" class="btn-close py-2" data-bs-dismiss="alert"></button>
  </div>`;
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
