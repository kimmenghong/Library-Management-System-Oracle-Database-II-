/**
 * Barcode Management Module - Semester 2 Upgrade
 * Features:
 * - Scans physical copy barcodes or ISBN numbers
 * - Full book cover with professional fallbacks
 * - Live inventory, condition, shelf location, and active borrow/reservation details
 * - High-resolution barcode label generation with JsBarcode
 * - Barcode label printing and PNG image download
 */

protectPage();
renderLogout();

let currentScannedData = null;
let searchInFlight = false;
let lastSearchedQuery = '';
let lastSearchedAt = 0;

const barcodeForm = document.getElementById('barcodeForm');
const barcodeInput = document.getElementById('barcode');
const barcodeMessage = document.getElementById('barcodeMessage');
const barcodeDetailsCard = document.getElementById('barcodeDetailsCard');

document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  checkUrlParams();
  if (!new URLSearchParams(window.location.search).has('barcode')) barcodeInput?.focus();
});

function checkUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('barcode');
  if (code && barcodeInput) {
    barcodeInput.value = code;
    performSearch(code);
  }
}

function setupEventListeners() {
  // Sample buttons
  document.querySelectorAll('.sample-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.code;
      if (barcodeInput) {
        barcodeInput.value = code;
        performSearch(code);
      }
    });
  });

  // Search submit
  barcodeForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = barcodeInput?.value.trim();
    if (val) performSearch(val);
  });

  // Print label
  document.getElementById('printLabelBtn')?.addEventListener('click', () => {
    if (!currentScannedData || barcodeDetailsCard?.classList.contains('d-none')) return;
    window.print();
  });

  // Download Barcode PNG
  document.getElementById('downloadBarcodeBtn')?.addEventListener('click', downloadBarcodeImage);
}

async function performSearch(query) {
  const normalized = String(query || '').trim().toUpperCase();
  const now = Date.now();
  if (!normalized || searchInFlight) return;
  if (normalized === lastSearchedQuery && (now - lastSearchedAt) < 700) return;
  lastSearchedQuery = normalized;
  lastSearchedAt = now;
  searchInFlight = true;

  const searchBtn = document.getElementById('searchBarcodeBtn');
  if (searchBtn) {
    searchBtn.disabled = true;
    searchBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-2"></i>Searching...`;
  }
  showBarcodeMessage('Querying Oracle inventory records...', 'info');

  try {
    const cleanQuery = query.toUpperCase().trim();
    const response = await api.get(`/api/barcode/book/${encodeURIComponent(cleanQuery)}`);

    if (response && (response.ITEM_BARCODE || response.BOOK_ID)) {
      currentScannedData = response;
      showBarcodeMessage('', '');
      await renderBarcodeDetails(response);
    } else {
      currentScannedData = null;
      barcodeDetailsCard?.classList.add('d-none');
      showBarcodeMessage(response.message || 'No physical copy or book found for this barcode or ISBN.', 'warning');
    }
  } catch (err) {
    currentScannedData = null;
    barcodeDetailsCard?.classList.add('d-none');
    showBarcodeMessage(err.message || 'Search failed. Please verify database connection.', 'danger');
  } finally {
    searchInFlight = false;
    if (searchBtn) {
      searchBtn.disabled = false;
      searchBtn.innerHTML = `<i class="fa-solid fa-magnifying-glass me-2"></i>Search`;
    }
  }
}

async function renderBarcodeDetails(data) {
  if (!barcodeDetailsCard) return;
  barcodeDetailsCard.classList.remove('d-none');

  const cleanBarcode = String(data.ITEM_BARCODE || data.BOOK_BARCODE || '').replace(/^(COPY|BOOK)-/i, '');

  // Book title and metadata
  document.getElementById('barcodeBookTitle').textContent = data.TITLE || 'Untitled Book';
  document.getElementById('barcodeBookAuthor').textContent = `By ${data.AUTHOR_NAME || 'Unknown Author'} • Published in Catalog`;
  document.getElementById('detCopyBarcode').textContent = cleanBarcode;
  document.getElementById('detIsbn').textContent = data.ISBN || 'N/A';
  document.getElementById('detCategory').textContent = data.CATEGORY_NAME || 'General';
  document.getElementById('detShelf').textContent = data.SHELF_LOCATION || 'General Stack';
  document.getElementById('detStock').textContent = `${data.AVAILABLE_QTY ?? 0} available / ${data.TOTAL_QTY ?? 0} total copies`;
  document.getElementById('detBookId').textContent = `#${data.BOOK_ID}`;

  // Cover Image
  renderBookCover(data);

  // Status & Condition Badges
  renderStatusBadges(data);

  // Generate SVG Barcode
  if (window.JsBarcode && cleanBarcode) {
    try {
      JsBarcode('#barcodeSvg', cleanBarcode, {
        format: 'CODE128',
        width: 2,
        height: 60,
        displayValue: true,
        fontSize: 14,
        margin: 5
      });
    } catch (e) {
      console.warn('JsBarcode render error:', e);
    }
  }

  // Label text
  document.getElementById('labelBookTitle').textContent = data.TITLE || 'Book';
  document.getElementById('labelShelfLocation').textContent = `Shelf: ${data.SHELF_LOCATION || 'General'}`;

  // Circulation notices & actions
  const user = api.getUser();
  const permissions = normalizeRole(user?.role) === 'admin' ? {} : await fetchUserPermissions();
  renderCirculationStatus(data, cleanBarcode, permissions, normalizeRole(user?.role) === 'admin');
}

function renderBookCover(data) {
  const imgEl = document.getElementById('barcodeCover');
  const fallbackEl = document.getElementById('barcodeCoverFallback');
  const coverUrl = api.getBookCoverUrl(data, false);

  if (coverUrl) {
    imgEl.src = coverUrl;
    imgEl.classList.remove('d-none');
    fallbackEl.classList.add('d-none');
    imgEl.onerror = () => {
      imgEl.classList.add('d-none');
      fallbackEl.classList.remove('d-none');
    };
  } else {
    imgEl.classList.add('d-none');
    fallbackEl.classList.remove('d-none');
  }
}

function renderStatusBadges(data) {
  const statusEl = document.getElementById('badgeCopyStatus');
  const condEl = document.getElementById('badgeCondition');

  const status = String(data.ITEM_STATUS || 'Available');
  const condition = String(data.BOOK_CONDITION || 'Good');

  condEl.textContent = `Condition: ${condition}`;

  let statusClass = 'bg-success';
  let statusIcon = 'fa-circle-check';

  if (status === 'Borrowed') {
    statusClass = 'bg-primary';
    statusIcon = 'fa-book-reader';
  } else if (status === 'Reserved') {
    statusClass = 'bg-info text-dark';
    statusIcon = 'fa-bookmark';
  } else if (status === 'Damaged') {
    statusClass = 'bg-warning text-dark';
    statusIcon = 'fa-triangle-exclamation';
  } else if (status === 'Lost') {
    statusClass = 'bg-danger';
    statusIcon = 'fa-circle-xmark';
  }

  statusEl.className = `badge px-3 py-2 fs-6 ${statusClass}`;
  statusEl.innerHTML = `<i class="fa-solid ${statusIcon} me-1"></i>${status}`;
}

function renderCirculationStatus(data, cleanBarcode, permissions, isAdmin) {
  const alertBox = document.getElementById('circulationStateAlert');
  const actionsBox = document.getElementById('quickCirculationActions');
  const titleEl = document.getElementById('circAlertTitle');
  const msgEl = document.getElementById('circAlertMessage');
  const actBtnEl = document.getElementById('circAlertAction');

  if (!alertBox || !actionsBox) return;

  actionsBox.innerHTML = '';
  alertBox.classList.add('d-none');

  if (data.ITEM_STATUS === 'Borrowed' && data.borrow_info) {
    const b = data.borrow_info;
    const isLate = Number(b.LATE_DAYS || 0) > 0;

    alertBox.className = `alert ${isLate ? 'alert-danger border-danger' : 'alert-primary border-primary'} mb-0`;
    titleEl.innerHTML = `<i class="fa-solid fa-book-reader me-2"></i>Book Copy is Currently Borrowed`;
    msgEl.innerHTML = `Borrowed by <strong>${escapeHtml(b.MEMBER_NAME)}</strong> (${b.MEMBER_CODE}). Due date: <strong>${formatDate(b.DUE_DATE)}</strong> ${isLate ? `&bull; <span class="text-danger fw-bold">Overdue by ${b.LATE_DAYS} days</span>` : ''}`;

    actBtnEl.innerHTML = isAdmin || permissions.RETURN_BOOK === 1
      ? `<a href="return.html?barcode=${encodeURIComponent(cleanBarcode)}" class="btn btn-sm btn-primary">
          <i class="fa-solid fa-rotate-left me-1"></i>Process Return
        </a>`
      : '';
    alertBox.classList.remove('d-none');

  } else if (data.ITEM_STATUS === 'Reserved' && data.reservation_info) {
    const r = data.reservation_info;
    alertBox.className = 'alert alert-info border-info mb-0';
    titleEl.innerHTML = `<i class="fa-solid fa-calendar-check me-2"></i>Book Copy is Currently Reserved`;
    msgEl.innerHTML = `Reserved for member <strong>${escapeHtml(r.MEMBER_NAME)}</strong> (${r.MEMBER_CODE}). Hold expires: <strong>${formatDate(r.EXPIRATION_DATE)}</strong>.`;

    actBtnEl.innerHTML = isAdmin || permissions.VIEW_RESERVATIONS === 1
      ? `<a href="reservations.html" class="btn btn-sm btn-info text-dark">
          <i class="fa-solid fa-eye me-1"></i>Manage Reservations
        </a>`
      : '';
    alertBox.classList.remove('d-none');

  } else if (data.ITEM_STATUS === 'Available') {
    actionsBox.innerHTML = [
      isAdmin || permissions.BORROW_BOOK === 1
        ? `<a href="borrow.html" class="btn btn-sm btn-success"><i class="fa-solid fa-hand-holding-hand me-1"></i>Issue Loan</a>`
        : '',
      isAdmin || permissions.VIEW_RESERVATIONS === 1
        ? `<a href="reservations.html" class="btn btn-sm btn-outline-primary"><i class="fa-solid fa-bookmark me-1"></i>Reservations</a>`
        : '',
      isAdmin || permissions.VIEW_BOOKS === 1
        ? `<a href="books.html?search=${encodeURIComponent(cleanBarcode)}" class="btn btn-sm btn-outline-secondary"><i class="fa-solid fa-eye me-1"></i>View Book Details</a>`
        : '',
    ].filter(Boolean).join('');
  }
}

async function downloadBarcodeImage() {
  const svg = document.getElementById('barcodeSvg');
  if (!svg || !currentScannedData) return;
  const button = document.getElementById('downloadBarcodeBtn');
  if (button) button.disabled = true;

  const loadImage = (source) => new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not load image for PNG export.'));
    image.src = source;
  });

  try {
    const barcodeBlob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' });
    const barcodeUrl = URL.createObjectURL(barcodeBlob);
    let barcodeImage;
    try {
      barcodeImage = await loadImage(barcodeUrl);
    } finally {
      URL.revokeObjectURL(barcodeUrl);
    }

    const coverElement = document.getElementById('barcodeCover');
    let coverImage = null;
    if (coverElement && !coverElement.classList.contains('d-none') && coverElement.src) {
      try {
        coverImage = await loadImage(coverElement.src);
      } catch (error) {
        throw new Error('The book cover could not be included. Please reload the cover and try Download PNG again.');
      }
    }

    const canvas = document.getElementById('barcodeCanvas');
    const ctx = canvas.getContext('2d');
    const width = 640;
    // Measure text with the same font and width used for the exported profile.
    const linesFor = (text, maxWidth, font) => {
      ctx.font = font;
      const lines = [];
      let line = '';
      for (const character of String(text || '-')) {
        if (line && ctx.measureText(line + character).width > maxWidth) {
          lines.push(line.trimEnd());
          line = '';
        }
        line += character;
      }
      lines.push(line.trimEnd());
      return lines;
    };
    const text = (id) => document.getElementById(id)?.textContent || '-';
    const titleFont = 'bold 26px Arial, sans-serif';
    const bodyFont = '14px Arial, sans-serif';
    const boldFont = 'bold 14px Arial, sans-serif';
    const titleLines = linesFor(text('barcodeBookTitle'), 544, titleFont);
    const authorLines = linesFor(text('barcodeBookAuthor'), 544, boldFont);
    const fields = [
      ['Copy Barcode:', 'detCopyBarcode'], ['ISBN:', 'detIsbn'],
      ['Category:', 'detCategory'], ['Shelf Location:', 'detShelf'],
      ['Inventory Stock:', 'detStock'], ['Catalog Book ID:', 'detBookId']
    ].map(([label, id]) => ({ label, id, lines: linesFor(text(id), 280, bodyFont) }));
    const labelTitleLines = linesFor(text('labelBookTitle'), 460, boldFont);
    const shelfLines = linesFor(text('labelShelfLocation'), 460, bodyFont);
    const detailsTop = 378 + titleLines.length * 32 + authorLines.length * 20;
    const fieldsHeight = fields.reduce((height, field) => height + Math.max(30, field.lines.length * 20 + 10), 0);
    const barcodeWidth = Math.min(320, barcodeImage.naturalWidth);
    const barcodeHeight = barcodeImage.naturalHeight * barcodeWidth / barcodeImage.naturalWidth;
    const detailsHeight = 40 + fieldsHeight + 42 + labelTitleLines.length * 20 + barcodeHeight + shelfLines.length * 20 + 34;
    const height = detailsTop + detailsHeight + 40;
    canvas.width = width * 2;
    canvas.height = height * 2;
    ctx.scale(2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, '#2563eb');
    gradient.addColorStop(1, '#10b981');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, 5);
    ctx.fillStyle = '#24272a';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.fillText('Scanned Book Copy Profile', 28, 40);
    ctx.strokeStyle = '#e5e7eb';
    ctx.beginPath(); ctx.moveTo(0, 62); ctx.lineTo(width, 62); ctx.stroke();

    if (coverImage) {
      const ratio = Math.min(180 / coverImage.naturalWidth, 250 / coverImage.naturalHeight);
      const coverWidth = coverImage.naturalWidth * ratio;
      const coverHeight = coverImage.naturalHeight * ratio;
      ctx.drawImage(coverImage, (width - coverWidth) / 2, 86, coverWidth, coverHeight);
    } else {
      ctx.fillStyle = '#f3f4f6'; ctx.fillRect(230, 86, 180, 250);
      ctx.fillStyle = '#6b7280'; ctx.font = boldFont; ctx.textAlign = 'center';
      ctx.fillText('No Cover', width / 2, 215); ctx.textAlign = 'left';
    }

    let y = 374;
    ctx.fillStyle = '#24272a'; ctx.font = titleFont;
    titleLines.forEach(line => { ctx.fillText(line, 32, y); y += 32; });
    ctx.fillStyle = '#6b7280'; ctx.font = boldFont;
    authorLines.forEach(line => { ctx.fillText(line, 32, y); y += 20; });

    ctx.fillStyle = '#f7f8fa'; ctx.strokeStyle = '#d8dde3';
    ctx.beginPath(); ctx.roundRect(28, detailsTop, 584, detailsHeight, 7); ctx.fill(); ctx.stroke();
    y = detailsTop + 32;
    for (const field of fields) {
      ctx.fillStyle = '#5c5e60'; ctx.font = boldFont;
      ctx.fillText(field.label, 48, y);
      ctx.fillStyle = field.id === 'detShelf' ? '#2563eb' : '#111827';
      ctx.font = ['detCopyBarcode', 'detIsbn', 'detBookId'].includes(field.id) ? '14px monospace' : boldFont;
      field.lines.forEach((line, index) => ctx.fillText(line, 272, y + index * 20));
      y += Math.max(30, field.lines.length * 20 + 10);
    }

    y += 28;
    ctx.textAlign = 'center'; ctx.fillStyle = '#24272a'; ctx.font = boldFont;
    ctx.fillText('UNIVERSITY LIBRARY', width / 2, y);
    y += 24; ctx.fillStyle = '#6b7280';
    labelTitleLines.forEach(line => { ctx.fillText(line, width / 2, y); y += 20; });
    ctx.drawImage(barcodeImage, (width - barcodeWidth) / 2, y, barcodeWidth, barcodeHeight);
    y += barcodeHeight + 24;
    ctx.font = '14px monospace';
    shelfLines.forEach(line => { ctx.fillText(line, width / 2, y); y += 20; });

    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('Could not create the book profile PNG.');
    const pngUrl = URL.createObjectURL(png);
    const link = document.createElement('a');
    link.download = `book-profile-${String(currentScannedData.ITEM_BARCODE || currentScannedData.BOOK_ID).replace(/[^a-z0-9_-]/gi, '_')}.png`;
    link.href = pngUrl;
    link.click();
    setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
  } catch (error) {
    showBarcodeMessage(error.message || 'Could not download the book profile PNG.', 'danger');
  } finally {
    if (button) button.disabled = false;
  }
}

function showBarcodeMessage(msg, type = 'info') {
  if (!barcodeMessage) return;
  if (!msg) {
    barcodeMessage.innerHTML = '';
    return;
  }
  barcodeMessage.innerHTML = `
    <div class="alert alert-${type} alert-dismissible fade show py-2 mb-0" role="alert">
      ${escapeHtml(msg)}
      <button type="button" class="btn-close py-2" data-bs-dismiss="alert"></button>
    </div>
  `;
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
