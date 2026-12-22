const PUBLIC_CATALOG_API = '/api/catalog';
const PUBLIC_PAGE_SIZE = 12;
let catalogRequestSequence = 0;

function publicValue(object, ...keys) {
  for (const key of keys) {
    if (object && object[key] !== undefined && object[key] !== null) return object[key];
  }
  return '';
}

function publicEscape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function publicNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toLocaleString() : '0';
}

function publicBookId(book) {
  return publicValue(book, 'BOOK_ID', 'book_id');
}

function publicCoverUrl(book) {
  const image = String(publicValue(book, 'IMAGE_URL', 'image_url') || '').trim();
  if (!image) return '';
  if (image.startsWith('/uploads/')) return image;
  try {
    const url = new URL(image, window.location.origin);
    if (url.pathname.startsWith('/uploads/')) return `${url.pathname}${url.search}`;
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

function publicLocalCoverUrl(book) {
  const id = String(publicBookId(book));
  const cover = String(publicValue(book, 'LOCAL_COVER_URL', 'local_cover_url') || '').trim();
  return /^\d+$/.test(id) && cover === `/uploads/cover_${id}.jpg` ? cover : '';
}

function publicCoverTheme(category = '') {
  const name = String(category).toLowerCase();
  if (/artificial intelligence|\bai\b/.test(name)) return 'ai';
  if (/computer|technology|database|engineering/.test(name)) return 'computer';
  if (/fantasy|fiction|novel/.test(name)) return 'fantasy';
  if (/history/.test(name)) return 'history';
  if (/science fiction/.test(name)) return 'scifi';
  return 'library';
}

function publicFallbackCover(title, author = '', category = '', compact = false) {
  const safeTitle = String(title || 'Book');
  const safeCategory = String(category || 'Library collection');
  const icon = publicCoverTheme(safeCategory) === 'ai' ? 'fa-brain'
    : publicCoverTheme(safeCategory) === 'computer' ? 'fa-microchip'
      : publicCoverTheme(safeCategory) === 'fantasy' ? 'fa-wand-magic-sparkles'
        : publicCoverTheme(safeCategory) === 'history' ? 'fa-landmark'
          : publicCoverTheme(safeCategory) === 'scifi' ? 'fa-rocket' : 'fa-book-open';
  return `<div class="public-cover-fallback theme-${publicCoverTheme(safeCategory)}${compact ? ' is-compact' : ''}" role="img" aria-label="Catalog cover for ${publicEscape(safeTitle)} by ${publicEscape(author || 'author not listed')}">
    <span class="fallback-cover-kicker">Advanced University Library</span>
    <span class="fallback-cover-art" aria-hidden="true"><i class="fa-solid ${icon}"></i></span>
    <strong class="fallback-cover-title">${publicEscape(safeTitle)}</strong>
    <span class="fallback-cover-author">${publicEscape(author || 'Author not listed')}</span>
    <span class="fallback-cover-category">${publicEscape(safeCategory)}</span>
    <span class="fallback-cover-note">Cover art unavailable</span>
  </div>`;
}

function publicBookCard(book) {
  const id = publicBookId(book);
  const title = publicValue(book, 'TITLE', 'title') || 'Untitled';
  const author = publicValue(book, 'AUTHOR_NAME', 'author_name') || 'Author not listed';
  const category = publicValue(book, 'CATEGORY_NAME', 'category_name') || 'Uncategorized';
  const available = Number(publicValue(book, 'AVAILABLE_QTY', 'available_qty') || 0);
  const availability = String(publicValue(book, 'AVAILABILITY', 'availability') || (available > 0 ? 'Available' : 'Unavailable'));
  const isAvailable = availability.toLowerCase() === 'available' && available > 0;
  const availabilityClass = isAvailable ? (available <= 2 ? 'is-limited' : 'is-available') : 'is-unavailable';
  const availabilityIcon = isAvailable ? (available <= 2 ? 'fa-triangle-exclamation' : 'fa-circle-check') : 'fa-circle-minus';
  const localCover = publicLocalCoverUrl(book);
  const cover = publicCoverUrl(book) || localCover;
  const coverMarkup = cover
    ? `<div class="public-book-cover"><img data-public-cover data-cover-author="${publicEscape(author)}" data-cover-category="${publicEscape(category)}" data-public-local-cover="${publicEscape(localCover)}" src="${publicEscape(cover)}" alt="Cover of ${publicEscape(title)}" loading="lazy"></div>`
    : `<div class="public-book-cover">${publicFallbackCover(title, author, category)}</div>`;
  const query = encodeURIComponent(id);

  return `
    <article class="public-book-card">
      <a class="public-book-card-cover" href="book-details.html?id=${query}" aria-label="View ${publicEscape(title)} details">${coverMarkup}</a>
      <div class="public-book-card-body">
        <span class="public-book-category">${publicEscape(category)}</span>
        <h3><a href="book-details.html?id=${query}">${publicEscape(title)}</a></h3>
        <p class="public-book-author">${publicEscape(author)}</p>
        <div class="public-book-card-bottom">
          <span class="public-availability ${availabilityClass}">
            <i class="fa-solid ${availabilityIcon}" aria-hidden="true"></i>
            ${isAvailable ? `${publicNumber(available)} available` : 'Unavailable'}
          </span>
          <a class="public-details-link" href="book-details.html?id=${query}">View Details <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
        </div>
      </div>
    </article>
  `;
}

function attachPublicCoverFallbacks(root = document) {
  root.querySelectorAll('img[data-public-cover]').forEach(image => {
    const handleError = () => {
      const localCover = image.dataset.publicLocalCover;
      const currentPath = new URL(image.src, window.location.origin).pathname;
      if (localCover && currentPath !== localCover && image.dataset.localCoverTried !== 'true') {
        image.dataset.localCoverTried = 'true';
        image.src = localCover;
        return;
      }
      const wrapper = image.closest('.public-book-cover, .public-details-cover');
      if (wrapper) wrapper.innerHTML = publicFallbackCover(image.alt.replace(/^Cover of /, ''), image.dataset.coverAuthor, image.dataset.coverCategory);
      image.removeEventListener('error', handleError);
    };
    image.addEventListener('error', handleError);
    if (image.complete && image.naturalWidth === 0) handleError();
  });
}

async function publicRequest(path) {
  let response;
  try {
    response = await fetch(`${PUBLIC_CATALOG_API}${path}`, {
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new Error('Unable to connect to the library backend. Check that the server is running and try again.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = response.status >= 500
      ? 'The Oracle database could not complete this request. Please try again shortly.'
      : body?.message || 'The library service could not complete this request.';
    throw new Error(message);
  }
  if (body === null) throw new Error('The library service returned an invalid response. Please try again.');
  return body;
}

function renderBookCollection(element, books, emptyMessage) {
  if (!element) return;
  if (!Array.isArray(books) || books.length === 0) {
    element.innerHTML = `<p class="public-empty-state">${publicEscape(emptyMessage)}</p>`;
    return;
  }
  element.classList.toggle('public-book-grid-compact', books.length <= 2);
  element.innerHTML = books.map(publicBookCard).join('');
  attachPublicCoverFallbacks(element);
}

function showPublicError(element, error, fallback, retry) {
  if (!element) return;
  const message = error?.message || fallback;
  element.innerHTML = `<div class="public-empty-state public-error-state public-retry-state">
    <span>${publicEscape(message)}</span>
    ${retry ? '<button class="public-retry-button" type="button">Retry</button>' : ''}
  </div>`;
  if (retry) element.querySelector('.public-retry-button')?.addEventListener('click', retry);
}

function publicSafeExternalUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function applyPublicLibraryName(name) {
  const libraryName = name || 'Advanced University Library';
  document.querySelectorAll('#publicLibraryName, #footerLibraryName, #copyrightLibraryName')
    .forEach(element => {
      element.textContent = libraryName;
    });
}

async function loadPublicBranding() {
  try {
    const info = await publicRequest('/library-info');
    applyPublicLibraryName(info.name);
  } catch (error) {
    console.error('Unable to load public library branding:', error);
  }
}

function categoryIcon(categoryName) {
  const name = String(categoryName || '').toLowerCase();
  if (/artificial intelligence|\bai\b/.test(name)) return 'fa-brain';
  if (/science fiction/.test(name)) return 'fa-rocket';
  if (/fantasy/.test(name)) return 'fa-wand-magic-sparkles';
  if (/science|technology|computer|engineering/.test(name)) return 'fa-microchip';
  if (/history|culture|geography/.test(name)) return 'fa-landmark';
  if (/art|design|music/.test(name)) return 'fa-palette';
  if (/business|econom|management/.test(name)) return 'fa-chart-line';
  if (/fiction|novel|literature|poetry/.test(name)) return 'fa-feather-pointed';
  if (/education|language|reference/.test(name)) return 'fa-graduation-cap';
  return 'fa-book-open';
}

async function loadHomePage() {
  const searchForm = document.getElementById('homeSearchForm');
  searchForm?.addEventListener('submit', event => {
    event.preventDefault();
    const search = document.getElementById('homeSearch')?.value.trim();
    const target = new URL('catalog.html', window.location.href);
    if (search) target.searchParams.set('search', search);
    window.location.href = target.href;
  });

  const loadStats = async () => {
    const message = document.getElementById('publicStatsMessage');
    try {
      const stats = await publicRequest('/stats');
      document.getElementById('statTitles').textContent = publicNumber(publicValue(stats, 'TOTAL_TITLES', 'total_titles'));
      document.getElementById('statCopies').textContent = publicNumber(publicValue(stats, 'AVAILABLE_COPIES', 'available_copies'));
      document.getElementById('statCategories').textContent = publicNumber(publicValue(stats, 'CATEGORY_COUNT', 'category_count'));
      message.replaceChildren();
    } catch (error) {
      ['statTitles', 'statCopies', 'statCategories'].forEach(id => {
        const node = document.getElementById(id);
        if (node) node.textContent = 'Unavailable';
      });
      showPublicError(message, error, 'Library statistics could not be loaded.', loadStats);
    }
  };

  const loadCategories = async () => {
    const grid = document.getElementById('categoryGrid');
    try {
      const result = await publicRequest('/categories');
      const categories = result.data || [];
      if (!categories.length) {
        grid.innerHTML = '<p class="public-empty-state">No book categories are currently listed.</p>';
        return;
      }
      grid.innerHTML = categories.map(category => {
        const id = publicValue(category, 'CATEGORY_ID', 'category_id');
        const name = publicValue(category, 'CATEGORY_NAME', 'category_name');
        const count = publicValue(category, 'TITLE_COUNT', 'title_count');
        return `<a class="public-category-card" href="catalog.html?category_id=${encodeURIComponent(id)}">
          <span class="public-category-icon"><i class="fa-solid ${categoryIcon(name)}" aria-hidden="true"></i></span>
          <span class="public-category-copy"><strong>${publicEscape(name)}</strong><small>${publicNumber(count)} ${Number(count) === 1 ? 'title' : 'titles'}</small></span>
          <i class="fa-solid fa-arrow-right public-category-arrow" aria-hidden="true"></i>
        </a>`;
      }).join('');
    } catch (error) {
      showPublicError(grid, error, 'Categories could not be loaded.', loadCategories);
    }
  };

  const loadArrivals = async () => {
    const grid = document.getElementById('newArrivalsGrid');
    try {
      const result = await publicRequest('/new-arrivals?limit=8');
      renderBookCollection(grid, result.data, 'No recent titles are available yet.');
    } catch (error) {
      showPublicError(grid, error, 'New arrivals could not be loaded.', loadArrivals);
    }
  };

  const loadPopular = async () => {
    const section = document.getElementById('popularSection');
    try {
      const result = await publicRequest('/popular');
      const books = result.data || [];
      if (!books.length) {
        section.hidden = true;
        return;
      }
      section.hidden = false;
      renderBookCollection(document.getElementById('popularBooksGrid'), books, 'Borrowing history is not available yet.');
    } catch (error) {
      section.hidden = true;
      console.error('Unable to load popular books:', error);
    }
  };

  const loadContact = async () => {
    const contact = document.getElementById('libraryContact');
    try {
      const info = await publicRequest('/library-info');
      let hours = {};
      try {
        hours = await publicRequest('/library-hours');
      } catch (hoursError) {
        console.warn('Library hours are temporarily unavailable:', hoursError);
        hours = {
          weekly_hours: null,
          opening_status: { status: 'Hours unavailable', message: 'Opening hours could not be retrieved. Please try again later.' },
          upcoming_holidays: null,
        };
      }
      Object.assign(info, hours);
      applyPublicLibraryName(info.name);
      const rows = [
        ['address', 'fa-location-dot'],
        ['email', 'fa-envelope'],
        ['phone', 'fa-phone'],
      ].filter(([key]) => info[key]);
      const locationUrl = publicSafeExternalUrl(info.location_url);
      const intro = document.getElementById('libraryContactIntro');
      if (intro && rows.length) {
        intro.textContent = 'Use the details below to contact the library or check its opening hours.';
      }
      const contactActions = [];
      if (info.email) {
        const email = String(info.email).trim();
        contactActions.push(`<a class="btn btn-light public-contact-action" href="mailto:${publicEscape(email)}"><i class="fa-solid fa-envelope" aria-hidden="true"></i><span>Email the Library</span></a>`);
      }
      if (info.phone) {
        const phone = String(info.phone).trim();
        contactActions.push(`<a class="btn btn-outline-light public-contact-action" href="tel:${publicEscape(phone)}"><i class="fa-solid fa-phone" aria-hidden="true"></i><span>Call the Library</span></a>`);
      }
      const detailLabels = {
        address: 'Address',
        email: 'Email address',
        phone: 'Telephone',
        opening_hours: 'Opening hours',
      };
      const contactDetails = rows.map(([key, icon]) => {
        const value = String(info[key]);
        const content = `<span class="public-contact-icon"><i class="fa-solid ${icon}" aria-hidden="true"></i></span><span class="public-contact-value"><small>${detailLabels[key]}</small><strong>${publicEscape(value)}</strong></span>`;
        const itemClass = `public-contact-item public-contact-item-${key}`;
        if (key === 'email') return `<a class="${itemClass}" href="mailto:${publicEscape(value)}">${content}</a>`;
        if (key === 'phone') return `<a class="${itemClass}" href="tel:${publicEscape(value)}">${content}</a>`;
        return `<div class="${itemClass}"><span class="public-contact-icon"><i class="fa-solid ${icon}" aria-hidden="true"></i></span><span class="public-contact-value"><small>${detailLabels[key]}</small><strong>${publicEscape(value)}</strong></span></div>`;
      }).join('') + (locationUrl && !info.address ? `<a class="public-text-link" href="${publicEscape(locationUrl)}" target="_blank" rel="noopener noreferrer">Get Directions <i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>` : '');
      const schedule = info.weekly_hours || null;
      const scheduleDays = [
        ['Monday', 'Mon'], ['Tuesday', 'Tue'], ['Wednesday', 'Wed'], ['Thursday', 'Thu'],
        ['Friday', 'Fri'], ['Saturday', 'Sat'], ['Sunday', 'Sun'],
      ];
      const scheduleGroups = schedule ? scheduleDays.reduce((groups, [day, shortDay]) => {
        const item = schedule[day] || { is_open: false };
        const isOpen = item.is_open === true || item.is_open === 1 || item.is_open === 'true';
        const label = isOpen ? `${formatPublicTime(item.open_time)} – ${formatPublicTime(item.close_time)}` : 'Closed';
        const last = groups[groups.length - 1];
        if (last && last.label === label) last.days.push(shortDay);
        else groups.push({ days: [shortDay], label, isOpen });
        return groups;
      }, []) : [];
      const scheduleMarkup = schedule ? `<div class="public-hours-grid">${scheduleGroups.map(group => {
        const dayLabel = group.days.length > 1 ? `${group.days[0]}–${group.days[group.days.length - 1]}` : group.days[0];
        return `<div class="public-hours-row ${group.isOpen ? 'is-day-open' : 'is-day-closed'}"><span>${publicEscape(dayLabel)}</span><strong>${publicEscape(group.label)}</strong></div>`;
      }).join('')}</div>` : '<p class="public-hours-unavailable">Weekly opening hours are temporarily unavailable.</p>';
      const openingStatus = info.opening_status || {};
      // Limit this summary only; the API retains all closures for opening calculations.
      const todayParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Phnom_Penh', year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(new Date());
      const datePart = type => todayParts.find(part => part.type === type).value;
      const today = Date.parse(`${datePart('year')}-${datePart('month')}-${datePart('day')}T00:00:00+07:00`);
      const cutoff = today + 30 * 24 * 60 * 60 * 1000;
      const holidays = Array.isArray(info.upcoming_holidays) ? info.upcoming_holidays
        .filter(holiday => {
          const date = Date.parse(`${holiday.holiday_date}T00:00:00+07:00`);
          return date >= today && date <= cutoff;
        })
        .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
        .slice(0, 1) : null;
      const holidayMarkup = holidays === null
        ? '<li class="public-holidays-unavailable">Holiday schedule could not be retrieved. Please try again later.</li>'
        : holidays.length ? holidays.map(holiday => {
        const date = new Date(`${holiday.holiday_date}T00:00:00+07:00`);
        const dateText = Number.isNaN(date.getTime()) ? holiday.holiday_date : new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Phnom_Penh', day: 'numeric', month: 'short', year: 'numeric' }).format(date);
        return `<li><span class="public-holiday-name"><strong>${publicEscape(holiday.holiday_name)}</strong><small class="public-holiday-closure">Library Closed</small>${holiday.description ? `<span>${publicEscape(holiday.description)}</span>` : ''}</span><span class="public-holiday-date">${publicEscape(holiday.day_of_week || '')}, ${publicEscape(dateText)}</span></li>`;
      }).join('') : '<li class="public-no-holidays">No public holidays in the next 30 days.</li>';
      const directions = locationUrl ? `<a class="btn btn-outline-light public-contact-action" href="${publicEscape(locationUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-diamond-turn-right" aria-hidden="true"></i><span>Get Directions</span></a>` : '';
      const statusClass = openingStatus.is_open_now ? 'is-open' : (openingStatus.is_holiday ? 'is-holiday' : (openingStatus.status === 'Hours unavailable' ? 'is-unavailable' : 'is-closed'));
      const openingAnnouncement = openingStatus.announcement || openingStatus.status || 'Hours configured';
      contact.innerHTML = `<div class="public-contact-card-heading"><span class="public-contact-card-mark"><i class="fa-solid fa-book-open" aria-hidden="true"></i></span><div><span>CONTACT DETAILS</span><h3>${publicEscape(info.name || 'Library Desk')}</h3></div></div>`
        + `<div class="public-contact-list">${contactDetails}</div>`
        + `<div class="public-opening-status ${statusClass}" role="status"><span class="status-dot" aria-hidden="true"></span><div class="public-opening-status-copy"><strong>${publicEscape(openingAnnouncement)}</strong><span>${publicEscape(openingStatus.message || openingStatus.status || '')}</span></div>${openingStatus.is_holiday ? '<span class="public-holiday-closed-badge">Holiday closure</span>' : ''}</div>`
        + `<section class="public-contact-schedule" aria-label="Library Opening Hours"><h4><i class="fa-regular fa-clock" aria-hidden="true"></i> Library Opening Hours</h4>${scheduleMarkup}</section>`
        + `<section class="public-contact-holidays" aria-label="Upcoming public holidays"><h4><i class="fa-regular fa-calendar-xmark" aria-hidden="true"></i> Upcoming Public Holidays &amp; Library Closures</h4><ul>${holidayMarkup}</ul></section>`
        + ((contactActions.length || directions) ? `<div class="public-contact-actions">${contactActions.join('')}${directions}</div>` : '');
    } catch (error) {
      showPublicError(contact, error, 'Library information could not be loaded.', loadContact);
    }
  };

  await Promise.allSettled([loadStats(), loadCategories(), loadArrivals(), loadPopular(), loadContact()]);
}

function formatPublicTime(value) {
  const [hours, minutes] = String(value || '').split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return String(value || '');
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

function setCatalogUrl(params) {
  const url = new URL(window.location.href);
  ['search', 'category_id', 'author_id', 'availability', 'sort'].forEach(key => {
    if (params.get(key) && !(key === 'sort' && params.get(key) === 'title')) url.searchParams.set(key, params.get(key));
    else url.searchParams.delete(key);
  });
  if (params.get('page') && params.get('page') !== '1') url.searchParams.set('page', params.get('page'));
  else url.searchParams.delete('page');
  window.history.replaceState({}, '', url);
}

function renderCatalogPagination(pagination, onPageChange) {
  const controls = document.getElementById('catalogPagination');
  if (!controls) return;
  controls.innerHTML = '';
  if (pagination.totalPages <= 1) return;

  const addButton = (label, page, disabled = false, active = false, ariaLabel = '') => {
    const item = document.createElement('li');
    item.className = `page-item${disabled ? ' disabled' : ''}${active ? ' active' : ''}`;
    const button = document.createElement('button');
    button.className = 'page-link';
    button.type = 'button';
    button.textContent = label;
    button.disabled = disabled;
    if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
    if (active) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => onPageChange(page));
    item.appendChild(button);
    controls.appendChild(item);
  };

  const first = Math.max(1, pagination.page - 2);
  const last = Math.min(pagination.totalPages, pagination.page + 2);
  addButton('Previous', pagination.page - 1, pagination.page <= 1, false, 'Previous page');
  for (let page = first; page <= last; page += 1) addButton(String(page), page, false, page === pagination.page);
  addButton('Next', pagination.page + 1, pagination.page >= pagination.totalPages, false, 'Next page');
}

async function loadCatalogPage(page = 1, form) {
  const requestSequence = ++catalogRequestSequence;
  const grid = document.getElementById('catalogBookGrid');
  const message = document.getElementById('catalogMessage');
  const summary = document.getElementById('catalogResultSummary');
  grid.innerHTML = '<p class="public-loading">Loading books from the library catalog...</p>';
  message.hidden = true;

  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(PUBLIC_PAGE_SIZE));
  const values = {
    search: form.elements.search.value.trim(),
    category_id: document.getElementById('categoryFilter').value,
    author_id: document.getElementById('authorFilter').value,
    availability: document.getElementById('availabilityFilter').value,
    sort: document.getElementById('sortFilter').value,
  };
  Object.entries(values).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  setCatalogUrl(params);

  try {
    const result = await publicRequest(`/books?${params.toString()}`);
    if (requestSequence !== catalogRequestSequence) return;
    const items = result.data || [];
    const pagination = result.pagination || { total: 0, page: 1, limit: PUBLIC_PAGE_SIZE, totalPages: 1 };
    const start = pagination.total ? (pagination.page - 1) * pagination.limit + 1 : 0;
    const end = Math.min(pagination.page * pagination.limit, pagination.total);
    summary.textContent = `Showing ${publicNumber(start)} to ${publicNumber(end)} of ${publicNumber(pagination.total)} books`;
    renderBookCollection(grid, items, 'No books matched these filters. Try changing your search.');
    renderCatalogPagination(pagination, nextPage => loadCatalogPage(nextPage, form));
  } catch (error) {
    if (requestSequence !== catalogRequestSequence) return;
    summary.textContent = 'Catalog unavailable';
    grid.innerHTML = '';
    message.hidden = false;
    showPublicError(message, error, 'The catalog could not be loaded.', () => loadCatalogPage(page, form));
  }
}

async function loadCatalogOptions(path, select, idKey, nameKey) {
  try {
    const result = await publicRequest(path);
    for (const item of result.data || []) {
      const option = document.createElement('option');
      option.value = publicValue(item, idKey.toUpperCase(), idKey);
      option.textContent = publicValue(item, nameKey.toUpperCase(), nameKey);
      select.appendChild(option);
    }
    return { loaded: true };
  } catch (error) {
    return { loaded: false, error };
  }
}

async function loadCatalogPageView() {
  const form = document.getElementById('catalogFilterForm');
  const category = document.getElementById('categoryFilter');
  const author = document.getElementById('authorFilter');
  const params = new URLSearchParams(window.location.search);
  form.elements.search.value = params.get('search') || '';
  document.getElementById('availabilityFilter').value = params.get('availability') || '';
  document.getElementById('sortFilter').value = ['title', 'title_desc', 'newest'].includes(params.get('sort')) ? params.get('sort') : 'title';

  const optionsMessage = document.getElementById('catalogOptionsMessage');
  const loadOptions = async (refreshCatalog = false) => {
    category.replaceChildren(new Option('All categories', ''));
    author.replaceChildren(new Option('All authors', ''));
    const [categories, authors] = await Promise.all([
      loadCatalogOptions('/categories', category, 'category_id', 'category_name'),
      loadCatalogOptions('/authors', author, 'author_id', 'author_name'),
    ]);
    category.disabled = !categories.loaded;
    author.disabled = !authors.loaded;
    if (!categories.loaded || !authors.loaded) {
      optionsMessage.hidden = false;
      showPublicError(
        optionsMessage,
        categories.error || authors.error,
        'Some catalog filters could not be loaded.',
        () => loadOptions(true)
      );
      return;
    }
    optionsMessage.hidden = true;
    category.value = params.get('category_id') || '';
    author.value = params.get('author_id') || '';
    if (refreshCatalog) await loadCatalogPage(1, form);
  };
  await loadOptions();
  const requestedPage = Number(params.get('page'));
  const initialPage = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  await loadCatalogPage(initialPage, form);

  let searchTimer;
  form.elements.search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadCatalogPage(1, form), 250);
  });
  [category, author, document.getElementById('availabilityFilter'), document.getElementById('sortFilter')]
    .forEach(select => select.addEventListener('change', () => loadCatalogPage(1, form)));
  document.getElementById('clearCatalogFilters').addEventListener('click', () => {
    form.reset();
    category.value = '';
    author.value = '';
    document.getElementById('availabilityFilter').value = '';
    document.getElementById('sortFilter').value = 'title';
    loadCatalogPage(1, form);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    loadCatalogPage(1, form);
  });
}

function showDetailsMessage(message, type = 'info', retry) {
  const element = document.getElementById('bookDetailsMessage');
  element.className = `public-inline-message is-${type}`;
  element.replaceChildren(document.createTextNode(message));
  if (retry) {
    const button = document.createElement('button');
    button.className = 'public-retry-button';
    button.type = 'button';
    button.textContent = 'Retry';
    button.addEventListener('click', retry);
    element.append(' ', button);
  }
  element.hidden = false;
}

function renderBookDetails(book) {
  const id = publicBookId(book);
  const title = publicValue(book, 'TITLE', 'title') || 'Untitled';
  const author = publicValue(book, 'AUTHOR_NAME', 'author_name') || 'Author not listed';
  const category = publicValue(book, 'CATEGORY_NAME', 'category_name') || 'Uncategorized';
  const total = Number(publicValue(book, 'TOTAL_QTY', 'total_qty') || 0);
  const available = Number(publicValue(book, 'AVAILABLE_QTY', 'available_qty') || 0);
  const availability = String(publicValue(book, 'AVAILABILITY', 'availability') || (available > 0 ? 'Available' : 'Unavailable'));
  const isAvailable = availability.toLowerCase() === 'available' && available > 0;
  const availabilityClass = isAvailable ? (available <= 2 ? 'is-limited' : 'is-available') : 'is-unavailable';
  const availabilityIcon = isAvailable ? (available <= 2 ? 'fa-triangle-exclamation' : 'fa-circle-check') : 'fa-circle-minus';
  const localCover = publicLocalCoverUrl(book);
  const image = publicCoverUrl(book) || localCover;
  const cover = image
    ? `<div class="public-details-cover"><img data-public-cover data-cover-author="${publicEscape(author)}" data-cover-category="${publicEscape(category)}" data-public-local-cover="${publicEscape(localCover)}" src="${publicEscape(image)}" alt="Cover of ${publicEscape(title)}"></div>`
    : `<div class="public-details-cover">${publicFallbackCover(title, author, category)}</div>`;
  const publishYear = publicValue(book, 'PUBLISH_YEAR', 'publish_year');
  const description = publicValue(book, 'DESCRIPTION', 'description');
  const shelf = publicValue(book, 'SHELF_LOCATION', 'shelf_location');
  const isbn = publicValue(book, 'ISBN', 'isbn');
  const publisher = publicValue(book, 'PUBLISHER', 'publisher');

  document.title = `${title} | Book Details`;
  document.getElementById('bookDetailsContent').innerHTML = `
    <div class="public-details-layout">
      ${cover}
      <div class="public-details-copy">
        <span class="public-book-category">${publicEscape(category)}</span>
        <h1>${publicEscape(title)}</h1>
        <p class="public-details-author">by ${publicEscape(author)}</p>
        <span class="public-availability public-details-availability ${availabilityClass}">
          <i class="fa-solid ${availabilityIcon}" aria-hidden="true"></i>
          ${isAvailable ? `${publicNumber(available)} ${available === 1 ? 'copy' : 'copies'} available` : 'Currently unavailable'}
        </span>
        <div class="public-details-description"><h2>About this book</h2><p>${description ? publicEscape(description) : 'A description has not been provided for this title.'}</p></div>
        <dl class="public-book-metadata">
          <div><dt>ISBN</dt><dd>${publicEscape(isbn || 'Not listed')}</dd></div>
          <div><dt>Publisher</dt><dd>${publicEscape(publisher || 'Not listed')}</dd></div>
          <div><dt>Publication year</dt><dd>${publicEscape(publishYear || 'Not listed')}</dd></div>
          <div><dt>Total copies</dt><dd>${publicNumber(total)}</dd></div>
          <div><dt>Available copies</dt><dd>${publicNumber(available)}</dd></div>
          <div><dt>Shelf location</dt><dd>${publicEscape(shelf || 'Not listed')}</dd></div>
        </dl>
        <div class="public-details-actions">
          <a class="btn btn-primary" href="index.html#contact">Contact the Library Desk</a>
          <a class="btn btn-outline-secondary" href="catalog.html">Back to Catalog</a>
        </div>
        <p class="public-reservation-note">Borrowing and reservations are arranged through authorized library staff. Please contact the library desk for assistance.</p>
      </div>
    </div>`;
  attachPublicCoverFallbacks(document.getElementById('bookDetailsContent'));

  if (publicValue(book, 'CATEGORY_ID', 'category_id')) {
    publicRequest(`/books?category_id=${encodeURIComponent(publicValue(book, 'CATEGORY_ID', 'category_id'))}&exclude_id=${encodeURIComponent(id)}&limit=4`)
      .then(result => {
        if (!(result.data || []).length) return;
        document.getElementById('relatedSection').hidden = false;
        renderBookCollection(document.getElementById('relatedBooksGrid'), result.data, 'No related titles are available.');
      })
      .catch(error => console.error('Unable to load related titles:', error));
  }
}

async function loadBookDetailsPage() {
  const id = new URLSearchParams(window.location.search).get('id');
  if (!id || !/^\d+$/.test(id) || Number(id) < 1) {
    document.getElementById('bookDetailsContent').innerHTML = '<p class="public-empty-state">A valid book was not selected. Return to the catalog to choose a title.</p>';
    return;
  }

  try {
    const book = await publicRequest(`/books/${encodeURIComponent(id)}`);
    renderBookDetails(book);
  } catch (error) {
    document.getElementById('bookDetailsContent').innerHTML = '';
    showDetailsMessage(
      error.message || 'Book details could not be loaded.',
      'danger',
      loadBookDetailsPage
    );
  }
}

// Native datalist keeps suggestions lightweight and supports keyboard selection.
function attachPublicSuggestions(input) {
  if (!input) return;
  const list = document.createElement('datalist');
  list.id = `${input.id || 'catalogSearch'}Suggestions`;
  input.setAttribute('list', list.id);
  input.setAttribute('autocomplete', 'off');
  input.maxLength = 100;
  input.after(list);
  let timer;
  let sequence = 0;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const current = ++sequence;
    const search = input.value.trim();
    list.replaceChildren();
    if (search.length < 2) return;
    timer = setTimeout(async () => {
      try {
        const result = await publicRequest(`/books?search=${encodeURIComponent(search)}&limit=5`);
        if (current !== sequence) return;
        list.replaceChildren(...(result.data || []).map(book => {
          const option = document.createElement('option');
          option.value = publicValue(book, 'TITLE', 'title');
          option.label = publicValue(book, 'AUTHOR_NAME', 'author_name');
          return option;
        }));
      } catch { /* Search submission remains available if suggestions fail. */ }
    }, 250);
  });
}

function setPublicCopyrightYear() {
  document.querySelectorAll('.copyrightYear, #copyrightYear').forEach(element => {
    element.textContent = String(new Date().getFullYear());
  });
}

document.addEventListener('DOMContentLoaded', () => {
  setPublicCopyrightYear();
  attachPublicSuggestions(document.querySelector('#homeSearch, #catalogFilterForm input[name="search"]'));
  const page = document.body.dataset.page;
  if (page === 'home') loadHomePage();
  if (page !== 'home') loadPublicBranding();
  if (page === 'catalog') loadCatalogPageView();
  if (page === 'details') loadBookDetailsPage();
});
