protectPage();
renderLogout();

let currentPage = 1;
const pageLimit = 10;
let totalPages = 1;

let currentActiveBookIdForCopies = null;

const booksTableBody = document.querySelector('#booksTable tbody');
const bookMessage = document.getElementById('bookMessage');
const authorSelect = document.getElementById('author_id');
const categorySelect = document.getElementById('category_id');
const filterCategory = document.getElementById('filterCategory');
const filterAuthor = document.getElementById('filterAuthor');
const filterAvailability = document.getElementById('filterAvailability');
const filterCondition = document.getElementById('filterCondition');
const bookSearch = document.getElementById('bookSearch');
const resetFiltersBtn = document.getElementById('resetFiltersBtn');

async function initBooksPage() {
  await Promise.all([loadAuthors(), loadCategories()]);
  await loadBooks(1);
  setupCoverPreviews();
}

async function loadAuthors() {
  try {
    const authors = await api.get('/api/authors');
    if (Array.isArray(authors)) {
      const opts = '<option value="">-- Select Author --</option>' + authors.map(a => `<option value="${a.AUTHOR_ID}">${escapeHtml(a.AUTHOR_NAME)}</option>`).join('');
      if (authorSelect) authorSelect.innerHTML = opts;
      const editSelect = document.getElementById('edit_author_id');
      if (editSelect) editSelect.innerHTML = opts;

      if (filterAuthor) {
        filterAuthor.innerHTML = '<option value="">All Authors</option>' + authors.map(a => `<option value="${a.AUTHOR_ID}">${escapeHtml(a.AUTHOR_NAME)}</option>`).join('');
      }
    }
  } catch (e) {
    console.warn('Failed to load authors:', e);
  }
}

async function loadCategories() {
  try {
    const categories = await api.get('/api/categories');
    if (Array.isArray(categories)) {
      const opts = '<option value="">-- Select Category --</option>' + categories.map(c => `<option value="${c.CATEGORY_ID}">${escapeHtml(c.CATEGORY_NAME)}</option>`).join('');
      if (categorySelect) categorySelect.innerHTML = opts;
      const editSelect = document.getElementById('edit_category_id');
      if (editSelect) editSelect.innerHTML = opts;

      if (filterCategory) {
        filterCategory.innerHTML = '<option value="">All Categories</option>' + categories.map(c => `<option value="${c.CATEGORY_ID}">${escapeHtml(c.CATEGORY_NAME)}</option>`).join('');
      }
    }
  } catch (e) {
    console.warn('Failed to load categories:', e);
  }
}

async function loadBooks(page = 1) {
  currentPage = page;
  booksTableBody.innerHTML = `<tr><td colspan="10" class="text-center py-4 text-muted"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading books catalog...</td></tr>`;

  const search = bookSearch?.value.trim() || '';
  const categoryId = filterCategory?.value || '';
  const authorId = filterAuthor?.value || '';
  const status = filterAvailability?.value || 'ALL';
  const condition = filterCondition?.value || 'ALL';

  const queryParams = new URLSearchParams({
    page,
    limit: pageLimit,
    search,
    category_id: categoryId,
    author_id: authorId,
    status,
    condition,
  });

  try {
    const res = await api.get(`/api/books?${queryParams.toString()}`);
    const items = res.data || (Array.isArray(res) ? res : []);
    const pagination = res.pagination || { total: items.length, page: 1, limit: pageLimit, totalPages: 1 };
    totalPages = pagination.totalPages;

    updateBooksPaginationUI(pagination);

    if (!items.length) {
      booksTableBody.innerHTML = `<tr><td colspan="10" class="text-center py-4 text-muted"><i class="fa-regular fa-folder-open fs-3 d-block mb-2 text-secondary"></i>No books found matching your filters.</td></tr>`;
      return;
    }

    const currentUser = api.getUser();
    const isAdmin = normalizeRole(currentUser?.role) === 'admin';
    const perms = isAdmin ? {} : await fetchUserPermissions();
    const canEdit = isAdmin || perms.EDIT_BOOK === 1;
    const canDelete = isAdmin || perms.DELETE_BOOK === 1;
    const canManageInventory = isAdmin || perms.MANAGE_INVENTORY === 1;

    booksTableBody.innerHTML = items.map(b => {
      const coverUrl = b.IMAGE_URL ? api.assetUrl(b.IMAGE_URL) : '';
      const localCoverUrl = b.LOCAL_COVER_URL ? api.assetUrl(b.LOCAL_COVER_URL) : '';
      const coverMarkup = getBookCoverMarkup(coverUrl, b.TITLE, localCoverUrl);
      const totalQty = Number(b.TOTAL_QTY || 0);
      const availableQty = Number(b.AVAILABLE_QTY || 0);

      // Status pill
      let statusBadge = `<span class="badge bg-success-subtle text-success border border-success-subtle">Available</span>`;
      if (b.STATUS === 'Archived') {
        statusBadge = `<span class="badge bg-secondary">Archived</span>`;
      } else if (availableQty <= 0) {
        statusBadge = `<span class="badge bg-danger-subtle text-danger border border-danger-subtle">Out of Stock</span>`;
      }

      // Actions: View Details, Inventory Copies, Edit, Delete (next to each other)
      let actionsHtml = `
        <button type="button" class="btn btn-outline-secondary btn-sm book-view-btn" data-id="${b.BOOK_ID}" title="View Details">
          <i class="fa-solid fa-eye"></i>
        </button>
      `;

      if (canManageInventory) {
        actionsHtml += `
          <button type="button" class="btn btn-outline-info btn-sm book-copies-btn" data-id="${b.BOOK_ID}" data-title="${escapeHtml(b.TITLE)}" data-total="${totalQty}" data-available="${availableQty}" title="Manage Copies & Inventory">
            <i class="fa-solid fa-boxes-stacked me-1"></i>Copies
          </button>
        `;
      }

      if (canEdit) {
        actionsHtml += `
          <button type="button" class="btn btn-outline-primary btn-sm book-edit-btn" data-id="${b.BOOK_ID}" title="Edit Book">
            <i class="fa-solid fa-pen-to-square"></i>
          </button>
        `;
      }

      if (canDelete) {
        actionsHtml += `
          <button type="button" class="btn btn-outline-danger btn-sm book-delete-btn" data-id="${b.BOOK_ID}" title="Delete Book">
            <i class="fa-solid fa-trash"></i>
          </button>
        `;
      }

      return `
        <tr data-id="${b.BOOK_ID}">
          <td><span class="badge bg-light text-dark border">#${b.BOOK_ID}</span></td>
          <td><div style="width: 44px; height: 58px;">${coverMarkup}</div></td>
          <td>
            <div class="fw-semibold text-dark text-truncate" style="max-width: 240px;" title="${escapeHtml(b.TITLE)}">${escapeHtml(b.TITLE)}</div>
            <div class="small text-muted">${escapeHtml(b.AUTHOR_NAME || 'Unknown Author')}</div>
          </td>
          <td>
            <div class="small fw-semibold">ISBN: ${escapeHtml(b.ISBN || '-')}</div>
            <div class="small text-muted">Barcode: <code>${escapeHtml(b.BARCODE || '-')}</code></div>
          </td>
          <td><span class="badge bg-light text-dark border small">${escapeHtml(b.CATEGORY_NAME || 'General')}</span></td>
          <td><span class="small text-muted">${escapeHtml(b.SHELF_LOCATION || '-')}</span></td>
          <td><span class="badge bg-light text-dark border">${totalQty}</span></td>
          <td><span class="badge bg-${availableQty > 0 ? 'success' : 'danger'}">${availableQty}</span></td>
          <td>${statusBadge}</td>
          <td class="text-end">
            <div class="action-buttons-group justify-content-end">${actionsHtml}</div>
          </td>
        </tr>
      `;
    }).join('');

    attachBookActionHandlers();
  } catch (err) {
    console.error('Error loading books:', err);
    booksTableBody.innerHTML = `<tr><td colspan="10" class="text-center py-4 text-danger">Failed to load books from Oracle database.</td></tr>`;
  }
}

function updateBooksPaginationUI(p) {
  const info = document.getElementById('booksPaginationInfo');
  const controls = document.getElementById('booksPaginationControls');
  if (!info || !controls) return;

  const startRecord = p.total === 0 ? 0 : (p.page - 1) * p.limit + 1;
  const endRecord = Math.min(p.page * p.limit, p.total);
  info.textContent = `Showing ${startRecord} to ${endRecord} of ${p.total} books`;

  if (p.totalPages <= 1) {
    controls.innerHTML = '';
    return;
  }

  let html = `
    <li class="page-item ${p.page <= 1 ? 'disabled' : ''}">
      <a class="page-link" href="#" data-page="${p.page - 1}">&laquo;</a>
    </li>
  `;

  for (let i = 1; i <= p.totalPages; i++) {
    html += `
      <li class="page-item ${i === p.page ? 'active' : ''}">
        <a class="page-link" href="#" data-page="${i}">${i}</a>
      </li>
    `;
  }

  html += `
    <li class="page-item ${p.page >= p.totalPages ? 'disabled' : ''}">
      <a class="page-link" href="#" data-page="${p.page + 1}">&raquo;</a>
    </li>
  `;

  controls.innerHTML = html;

  controls.querySelectorAll('a.page-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const targetPage = Number(link.dataset.page);
      if (targetPage >= 1 && targetPage <= p.totalPages && targetPage !== p.page) {
        loadBooks(targetPage);
      }
    });
  });
}

function attachBookActionHandlers() {
  // View Details
  document.querySelectorAll('.book-view-btn').forEach(btn => {
    btn.addEventListener('click', () => openBookDetailsModal(btn.dataset.id));
  });

  // Copies / Inventory Manager
  document.querySelectorAll('.book-copies-btn').forEach(btn => {
    btn.addEventListener('click', () => openCopiesModal(btn.dataset.id, btn.dataset.title, btn.dataset.total, btn.dataset.available));
  });

  // Edit Book
  document.querySelectorAll('.book-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => openEditBookModal(btn.dataset.id));
  });

  // Delete Book
  document.querySelectorAll('.book-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => deleteBook(btn.dataset.id));
  });
}

async function openBookDetailsModal(id) {
  const modal = new bootstrap.Modal(document.getElementById('bookModal'));
  modal.show();

  try {
    const b = await api.get(`/api/books/${id}`);
    document.getElementById('modalBookTitle').textContent = b.TITLE || '';
    document.getElementById('modalAuthor').textContent = b.AUTHOR_NAME || 'Unknown';
    document.getElementById('modalCategory').textContent = b.CATEGORY_NAME || '-';
    document.getElementById('modalISBN').textContent = b.ISBN || '-';
    document.getElementById('modalBarcode').textContent = b.BARCODE || '-';
    document.getElementById('modalPublisher').textContent = b.PUBLISHER || '-';
    document.getElementById('modalYear').textContent = b.PUBLISH_YEAR || '-';
    document.getElementById('modalPrice').textContent = b.PRICE ? '$' + Number(b.PRICE).toFixed(2) : '-';
    document.getElementById('modalShelf').textContent = b.SHELF_LOCATION || '-';
    document.getElementById('modalAvailable').innerHTML = `<span class="badge bg-${Number(b.AVAILABLE_QTY) > 0 ? 'success' : 'danger'}">${b.AVAILABLE_QTY} of ${b.TOTAL_QTY} copies available</span>`;

    const coverUrl = b.IMAGE_URL ? api.assetUrl(b.IMAGE_URL) : '';
    const localCoverUrl = b.LOCAL_COVER_URL ? api.assetUrl(b.LOCAL_COVER_URL) : '';
    document.getElementById('modalCoverContainer').innerHTML = getBookCoverMarkup(coverUrl, b.TITLE, localCoverUrl);
  } catch (err) {
    console.error('Failed to load book details:', err);
  }
}

// Manage Copies (BOOK_ITEMS)
async function openCopiesModal(bookId, title, total, available) {
  currentActiveBookIdForCopies = bookId;
  document.getElementById('copiesBookTitle').textContent = title;
  document.getElementById('copiesBookMeta').textContent = `Total Copies: ${total} | Available Copies: ${available}`;
  document.getElementById('addCopyInlineForm').classList.add('d-none');
  document.getElementById('copiesMessage').innerHTML = '';

  const modal = new bootstrap.Modal(document.getElementById('copiesModal'));
  modal.show();

  await loadCopiesForBook(bookId);
}

async function loadCopiesForBook(bookId) {
  const tbody = document.querySelector('#copiesTable tbody');
  tbody.innerHTML = `<tr><td colspan="6" class="text-center py-3 text-muted"><i class="fa-solid fa-spinner fa-spin me-2"></i>Loading physical copies...</td></tr>`;

  try {
    const currentUser = api.getUser();
    const isAdmin = normalizeRole(currentUser?.role) === 'admin';
    const perms = isAdmin ? {} : await fetchUserPermissions();
    const canManageInventory = isAdmin || perms.MANAGE_INVENTORY === 1;

    const copies = await api.get(`/api/books/${bookId}/copies`);
    if (!Array.isArray(copies) || !copies.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-3 text-muted">No individual copy records found for this title.</td></tr>`;
      return;
    }

    tbody.innerHTML = copies.map(c => {
      let statusClass = 'bg-success';
      if (c.ITEM_STATUS === 'Borrowed') statusClass = 'bg-primary';
      if (c.ITEM_STATUS === 'Reserved') statusClass = 'bg-warning text-dark';
      if (c.ITEM_STATUS === 'Damaged' || c.ITEM_STATUS === 'Lost') statusClass = 'bg-danger';
      const statusLocked = !canManageInventory || c.ITEM_STATUS === 'Borrowed' || c.ITEM_STATUS === 'Reserved';

      return `
        <tr>
          <td><span class="badge bg-light text-dark border">#${c.ITEM_ID}</span></td>
          <td><code>${escapeHtml(c.ITEM_BARCODE)}</code></td>
          <td>${escapeHtml(c.SHELF_LOCATION || '-')}</td>
          <td>
            <select class="form-select form-select-sm copy-condition-select" data-id="${c.ITEM_ID}" style="width: 105px;" ${!canManageInventory ? 'disabled' : ''}>
              <option value="New" ${c.BOOK_CONDITION === 'New' ? 'selected' : ''}>New</option>
              <option value="Good" ${c.BOOK_CONDITION === 'Good' ? 'selected' : ''}>Good</option>
              <option value="Fair" ${c.BOOK_CONDITION === 'Fair' ? 'selected' : ''}>Fair</option>
              <option value="Damaged" ${c.BOOK_CONDITION === 'Damaged' ? 'selected' : ''}>Damaged</option>
            </select>
          </td>
          <td>
            <select class="form-select form-select-sm copy-status-select" data-id="${c.ITEM_ID}" style="width: 110px;" ${statusLocked ? 'disabled' : ''}>
              <option value="Available" ${c.ITEM_STATUS === 'Available' ? 'selected' : ''}>Available</option>
              <option value="Borrowed" ${c.ITEM_STATUS === 'Borrowed' ? 'selected' : ''} disabled>Borrowed</option>
              <option value="Reserved" ${c.ITEM_STATUS === 'Reserved' ? 'selected' : ''} disabled>Reserved</option>
              <option value="Damaged" ${c.ITEM_STATUS === 'Damaged' ? 'selected' : ''}>Damaged</option>
              <option value="Lost" ${c.ITEM_STATUS === 'Lost' ? 'selected' : ''}>Lost</option>
            </select>
          </td>
          <td class="text-end">
            ${canManageInventory ? `
              <button type="button" class="btn btn-outline-danger btn-sm copy-delete-btn" data-id="${c.ITEM_ID}" ${c.ITEM_STATUS === 'Borrowed' || c.ITEM_STATUS === 'Reserved' ? 'disabled' : ''} title="Remove Copy">
                <i class="fa-solid fa-trash"></i>
              </button>
            ` : '<span class="text-muted small">Read Only</span>'}
          </td>
        </tr>
      `;
    }).join('');

    // Attach copy row event listeners
    tbody.querySelectorAll('.copy-condition-select').forEach(select => {
      select.addEventListener('change', () => updateCopyItem(select.dataset.id, { book_condition: select.value }));
    });

    tbody.querySelectorAll('.copy-status-select').forEach(select => {
      select.addEventListener('change', () => updateCopyItem(select.dataset.id, { item_status: select.value }));
    });

    tbody.querySelectorAll('.copy-delete-btn').forEach(btn => {
      btn.addEventListener('click', () => deleteCopyItem(btn.dataset.id));
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-3 text-danger">Failed to load copies.</td></tr>`;
  }
}

async function updateCopyItem(itemId, payload) {
  try {
    const res = await api.put(`/api/books/copies/${itemId}`, payload);
    if (res.error) {
      alert(res.message || res.error);
    } else {
      showToast(res.message || 'Copy updated.');
      await loadCopiesForBook(currentActiveBookIdForCopies);
      await loadBooks(currentPage);
    }
  } catch (err) {
    alert('Failed to update copy.');
  }
}

async function deleteCopyItem(itemId) {
  if (!confirm('Remove this physical book copy from inventory?')) return;
  try {
    const res = await api.delete(`/api/books/copies/${itemId}`);
    if (res.error) {
      alert(res.message || res.error);
    } else {
      showToast(res.message || 'Copy removed.');
      await loadCopiesForBook(currentActiveBookIdForCopies);
      await loadBooks(currentPage);
    }
  } catch (err) {
    alert('Failed to remove copy.');
  }
}

// Add Copy Form Handlers
document.getElementById('openAddCopyFormBtn')?.addEventListener('click', () => {
  document.getElementById('addCopyInlineForm').classList.toggle('d-none');
});

document.getElementById('cancelAddCopyBtn')?.addEventListener('click', () => {
  document.getElementById('addCopyInlineForm').classList.add('d-none');
});

document.getElementById('newCopyForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const shelf = document.getElementById('newCopyShelf').value.trim();
  const cond = document.getElementById('newCopyCondition').value;

  const res = await api.post(`/api/books/${currentActiveBookIdForCopies}/copies`, {
    shelf_location: shelf,
    book_condition: cond,
  });

  if (res.error) {
    alert(res.message || res.error);
  } else {
    showToast(res.message || 'New copy added.');
    document.getElementById('newCopyForm').reset();
    document.getElementById('addCopyInlineForm').classList.add('d-none');
    await loadCopiesForBook(currentActiveBookIdForCopies);
    await loadBooks(currentPage);
  }
});

// Edit Book Modal
async function openEditBookModal(id) {
  const modal = new bootstrap.Modal(document.getElementById('editBookModal'));
  document.getElementById('editBookMessage').innerHTML = '';

  try {
    const b = await api.get(`/api/books/${id}`);
    document.getElementById('edit_book_id').value = b.BOOK_ID;
    document.getElementById('edit_isbn').value = b.ISBN || '';
    document.getElementById('edit_title').value = b.TITLE || '';
    document.getElementById('edit_publisher').value = b.PUBLISHER || '';
    document.getElementById('edit_description').value = b.DESCRIPTION || '';
    document.getElementById('edit_cover_image').value = '';
    document.getElementById('edit_publish_year').value = b.PUBLISH_YEAR || '';
    document.getElementById('edit_price').value = b.PRICE || '';
    document.getElementById('edit_total_qty').value = b.TOTAL_QTY || 0;
    document.getElementById('edit_borrowed_qty').value = Math.max(0, (b.TOTAL_QTY || 0) - (b.AVAILABLE_QTY || 0));
    document.getElementById('edit_available_qty').value = b.AVAILABLE_QTY || 0;
    document.getElementById('edit_shelf_location').value = b.SHELF_LOCATION || '';
    document.getElementById('edit_status').value = b.STATUS || 'Available';
    document.getElementById('edit_author_id').value = b.AUTHOR_ID || '';
    document.getElementById('edit_category_id').value = b.CATEGORY_ID || '';

    const coverUrl = b.IMAGE_URL ? api.assetUrl(b.IMAGE_URL) : '';
    const localCoverUrl = b.LOCAL_COVER_URL ? api.assetUrl(b.LOCAL_COVER_URL) : '';
    document.getElementById('editCoverPreviewContainer').innerHTML = getBookCoverMarkup(coverUrl, b.TITLE, localCoverUrl);

    modal.show();
  } catch (err) {
    alert('Failed to load book data for editing.');
  }
}

document.getElementById('editBookForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('edit_book_id').value;
  const msgEl = document.getElementById('editBookMessage');
  msgEl.innerHTML = `<span class="text-muted"><i class="fa-solid fa-spinner fa-spin me-1"></i> Saving changes...</span>`;

  const payload = {
    isbn: document.getElementById('edit_isbn').value.trim(),
    title: document.getElementById('edit_title').value.trim(),
    publisher: document.getElementById('edit_publisher').value.trim(),
    description: document.getElementById('edit_description').value.trim(),
    publish_year: Number(document.getElementById('edit_publish_year').value) || null,
    price: Number(document.getElementById('edit_price').value) || null,
    total_qty: Number(document.getElementById('edit_total_qty').value),
    shelf_location: document.getElementById('edit_shelf_location').value.trim(),
    status: document.getElementById('edit_status').value,
    author_id: Number(document.getElementById('edit_author_id').value),
    category_id: Number(document.getElementById('edit_category_id').value),
  };

  const res = await api.put(`/api/books/${id}`, payload);
  if (res.error) {
    msgEl.innerHTML = `<div class="alert alert-danger py-2 px-3 small">${escapeHtml(res.message || res.error)}</div>`;
    return;
  }

  // Handle cover image upload if selected
  const fileInput = document.getElementById('edit_cover_image');
  if (fileInput?.files?.length > 0) {
    msgEl.innerHTML = `<span class="text-muted"><i class="fa-solid fa-spinner fa-spin me-1"></i> Uploading cover image...</span>`;
    const formData = new FormData();
    formData.append('cover_image', fileInput.files[0]);
    const upload = await api.upload(`/api/books/${id}/image`, formData);
    if (upload.error) {
      msgEl.innerHTML = `<div class="alert alert-warning">Book details saved, but cover upload failed: ${escapeHtml(upload.message || upload.error)}</div>`;
      return;
    }
  }

  showToast('Book updated successfully.');
  bootstrap.Modal.getInstance(document.getElementById('editBookModal'))?.hide();
  await loadBooks(currentPage);
});

// Delete Book
async function deleteBook(id) {
  if (!confirm('Are you sure you want to delete this book? Only books that have never been borrowed and have no active reservations can be deleted.')) return;
  try {
    const res = await api.delete(`/api/books/${id}`);
    if (res.error) {
      alert(res.message || res.error);
    } else {
      showToast(res.message || 'Book deleted.');
      await loadBooks(currentPage);
    }
  } catch (err) {
    alert('Delete request failed.');
  }
}

// Add Book Form Handler
document.getElementById('bookForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-1"></i> Saving...`;
  bookMessage.innerHTML = '';

  const payload = {
    isbn: document.getElementById('isbn').value.trim(),
    title: document.getElementById('title').value.trim(),
    publisher: document.getElementById('publisher').value.trim(),
    description: document.getElementById('description').value.trim(),
    publish_year: Number(document.getElementById('publish_year').value) || null,
    price: Number(document.getElementById('price').value) || null,
    total_qty: Number(document.getElementById('total_qty').value),
    shelf_location: document.getElementById('shelf_location').value.trim(),
    author_id: Number(document.getElementById('author_id').value),
    category_id: Number(document.getElementById('category_id').value),
  };

  const res = await api.post('/api/books', payload);
  if (res.error) {
    bookMessage.innerHTML = `<div class="alert alert-danger py-2 px-3 small">${escapeHtml(res.message || res.error)}</div>`;
    submitBtn.disabled = false;
    submitBtn.innerHTML = `<i class="fa-solid fa-plus me-1"></i>Save Book`;
    return;
  }

  // Upload image if selected
  const fileInput = document.getElementById('cover_image');
  if (fileInput?.files?.length > 0 && res.book_id) {
    const formData = new FormData();
    formData.append('cover_image', fileInput.files[0]);
    const upload = await api.upload(`/api/books/${res.book_id}/image`, formData);
    if (upload.error) {
      bookMessage.innerHTML = `<div class="alert alert-warning">Book created, but cover upload failed. Use Edit Book to retry: ${escapeHtml(upload.message || upload.error)}</div>`;
      submitBtn.disabled = false;
      submitBtn.innerHTML = 'Save Book';
      e.target.reset();
      await loadBooks(1);
      return;
    }
  }

  submitBtn.disabled = false;
  submitBtn.innerHTML = `<i class="fa-solid fa-plus me-1"></i>Save Book`;
  showToast('Book added successfully to catalog.');
  e.target.reset();
  document.getElementById('addCoverPreviewBox').style.display = 'none';
  await loadBooks(1);
});

// Setup cover image preview before uploading
function setupCoverPreviews() {
  const addFileInput = document.getElementById('cover_image');
  const addPreviewImg = document.getElementById('coverPreview');
  const addPreviewBox = document.getElementById('addCoverPreviewBox');

  addFileInput?.addEventListener('change', () => {
    const file = addFileInput.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        addPreviewImg.src = e.target.result;
        addPreviewBox.style.display = 'block';
      };
      reader.readAsDataURL(file);
    } else {
      addPreviewBox.style.display = 'none';
    }
  });
}

// Search & filter listeners
let searchTimeout;
bookSearch?.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => loadBooks(1), 300);
});

filterCategory?.addEventListener('change', () => loadBooks(1));
filterAuthor?.addEventListener('change', () => loadBooks(1));
filterAvailability?.addEventListener('change', () => loadBooks(1));
filterCondition?.addEventListener('change', () => loadBooks(1));

resetFiltersBtn?.addEventListener('click', () => {
  bookSearch.value = '';
  filterCategory.value = '';
  filterAuthor.value = '';
  filterAvailability.value = 'ALL';
  filterCondition.value = 'ALL';
  loadBooks(1);
});

document.addEventListener('DOMContentLoaded', initBooksPage);
