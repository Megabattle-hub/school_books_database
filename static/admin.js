// ============================================================
// ЧИСЛОВЫЕ КОНСТАНТЫ ЛОГИКИ АДМИН-СТРАНИЦЫ — ЗДЕСЬ.
// Константы вёрстки — в admin.css :root.
// ============================================================
const CONFIG = {
  pageSize: 20,
  tokenKey: 'admin_token',
  apiBase: '/api/books',
  deleteConfirm: 'Удалить книгу? Это действие необратимо.',
  bulkDeleteConfirm: (n) => `Удалить ${n} книг(и)? Это действие необратимо.`,
  exportPrefix: 'books-export-',
  filterDebounceMs: 150,
};

// Поля формы (для валидации и отправки)
const FORM_FIELDS = [
  'title', 'author', 'grade', 'subject', 'year',
  'pages', 'isbn', 'image', 'download',
];
const REQUIRED_FIELDS = ['title', 'author', 'grade', 'subject', 'year', 'isbn'];

// Колонки таблицы (в порядке отображения).
// Добавление новой колонки = одна строка + CSS-правило --ratio.
const COLUMNS = [
  { field: 'select',  label: '',         sortable: false },
  { field: 'id',      label: 'ID',       sortable: true  },
  { field: 'title',   label: 'Название', sortable: true  },
  { field: 'author',  label: 'Автор',    sortable: true  },
  { field: 'grade',   label: 'Класс',    sortable: true  },
  { field: 'subject', label: 'Предмет',  sortable: true  },
  { field: 'year',    label: 'Год',      sortable: true  },
  { field: 'pages',   label: 'Стр.',     sortable: true  },
  { field: 'isbn',    label: 'ISBN',     sortable: false },
  { field: 'rating',  label: 'Рейтинг',  sortable: true  },
  { field: 'actions', label: 'Действия', sortable: false },
];

// Числовые поля (для сортировки)
const NUMERIC_FIELDS = new Set(['id', 'grade', 'year', 'pages', 'rating']);

// ============================================================
// Утилиты
// ============================================================
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const $  = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// ============================================================
// Состояние
// ============================================================
const state = {
  token: null,
  books: [],
  sortField: null,
  sortDir: 'asc',
  currentPage: 1,
  filters: {
    search: '',
    grade: '',
    subject: '',
    yearFrom: '',
    yearTo: '',
    ratingMin: '',
  },
  selected: new Set(),   // ID выбранных книг (для bulk-операций)
};

// ============================================================
// DOM-ссылки
// ============================================================
const els = {
  // auth
  authSection:    $('#auth-section'),
  adminMain:      $('#admin-main'),
  tokenInput:     $('#admin-token-input'),
  loginBtn:       $('#admin-login-btn'),
  authError:      $('#auth-error'),
  // toolbar
  logoutBtn:      $('#logout-btn'),
  exportBtn:      $('#export-btn'),
  importBtn:      $('#import-btn'),
  importFile:     $('#import-file'),
  addToggle:      $('#add-book-toggle'),
  refreshBtn:     $('#refresh-btn'),
  reviewBtn:      $('#review-btn'),
  toolbarStatus:  $('#toolbar-status'),
  // filters
  filterSearch:   $('#filter-search'),
  filterGrade:    $('#filter-grade'),
  filterSubject:  $('#filter-subject'),
  filterYearFrom: $('#filter-year-from'),
  filterYearTo:   $('#filter-year-to'),
  filterRating:   $('#filter-rating-min'),
  filterReset:    $('#filter-reset'),
  filterInfo:     $('#filter-info'),
  // bulk
  bulkBar:        $('#bulk-bar'),
  bulkCount:      $('#bulk-count'),
  bulkDelete:     $('#bulk-delete'),
  bulkClear:      $('#bulk-clear'),
  // add form
  addWrapper:     $('#add-book-form-wrapper'),
  addForm:        $('#add-book-form'),
  addCancel:      $('#add-book-cancel'),
  addError:       $('#add-book-error'),
  // table
  tableHeader:    $('#admin-table-header'),
  tableBody:      $('#admin-table-body'),
  paginationInfo: $('#admin-pagination-info'),
  prevPageBtn:    $('#admin-prev-page'),
  nextPageBtn:    $('#admin-next-page'),
  // edit modal
  editModal:      $('#edit-modal'),
  editForm:       $('#edit-book-form'),
  editCancel:     $('#edit-book-cancel'),
  editError:      $('#edit-book-error'),
  // panel
  panelToggle:    $('#panel-toggle'),
};

// ============================================================
// Левая панель (общая логика)
// ============================================================
if (els.panelToggle) {
  els.panelToggle.addEventListener('click', () => {
    const open = document.body.classList.toggle('panel-open');
    els.panelToggle.textContent = open ? '<' : '>';
  });
}

// ============================================================
// Статус-сообщения
// ============================================================
const Status = {
  show(text, type = 'info', autoHideMs = 5000) {
    els.toolbarStatus.textContent = text;
    els.toolbarStatus.className = 'toolbar-status' + (type !== 'info' ? ` status-${type}` : '');
    clearTimeout(Status._timer);
    if (text && autoHideMs) {
      Status._timer = setTimeout(() => Status.clear(), autoHideMs);
    }
  },
  clear() {
    els.toolbarStatus.textContent = '';
    els.toolbarStatus.className = 'toolbar-status';
  },
};

// ============================================================
// Auth
// ============================================================
const Auth = {
  load() {
    try { state.token = localStorage.getItem(CONFIG.tokenKey); }
    catch { state.token = null; }
  },
  save(token) {
    state.token = token;
    try { localStorage.setItem(CONFIG.tokenKey, token); } catch {}
  },
  clear() {
    state.token = null;
    try { localStorage.removeItem(CONFIG.tokenKey); } catch {}
  },
  headers() {
    return state.token ? { 'X-Admin-Token': state.token } : {};
  },
  async verify(token) {
    const res = await fetch(`${CONFIG.apiBase}/-1`, {
      method: 'DELETE',
      headers: { 'X-Admin-Token': token },
    });
    return res.status !== 401;
  },
  showLogin() { els.authSection.hidden = false; els.adminMain.hidden = true; },
  showMain()  { els.authSection.hidden = true;  els.adminMain.hidden = false; },
};

// ============================================================
// Data
// ============================================================
const Data = {
  async load() {
    Table.showLoading();
    try {
      const res = await fetch(CONFIG.apiBase);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      state.books = await res.json();
      Filter.populateSelects();
      Table.render();
    } catch (e) {
      Table.showError('Не удалось загрузить книги: ' + e.message);
    }
  },
  async add(payload) {
    const res = await fetch(CONFIG.apiBase, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...Auth.headers() },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  },
  async edit(id, payload) {
    const res = await fetch(`${CONFIG.apiBase}/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...Auth.headers() },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  },
  async remove(id) {
    const res = await fetch(`${CONFIG.apiBase}/${id}`, {
      method: 'DELETE',
      headers: Auth.headers(),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return true;
  },
  async bulkAdd(books) {
    const res = await fetch(`${CONFIG.apiBase}/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...Auth.headers() },
      body: JSON.stringify(books),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data; // { added, skipped, errors }
  },
  async bulkDelete(ids) {
    const res = await fetch(`${CONFIG.apiBase}/bulk-delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...Auth.headers() },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data; // { deleted }
  },
};

// ============================================================
// Валидация формы
// ============================================================
function collectForm(form) {
  const fd = new FormData(form);
  const obj = {};
  for (const f of FORM_FIELDS) obj[f] = (fd.get(f) ?? '').toString().trim();
  return obj;
}
function validateForm(obj) {
  for (const f of REQUIRED_FIELDS) {
    if (!obj[f]) return `Поле «${f}» обязательно`;
  }
  if (isNaN(Number(obj.grade)) || Number(obj.grade) < 1 || Number(obj.grade) > 11) {
    return 'Класс должен быть числом от 1 до 11';
  }
  if (isNaN(Number(obj.year))) return 'Год должен быть числом';
  if (obj.pages && isNaN(Number(obj.pages))) return 'Страниц должно быть числом';
  return null;
}
function toPayload(obj) {
  return {
    title: obj.title,
    author: obj.author,
    grade: Number(obj.grade),
    subject: obj.subject,
    year: Number(obj.year),
    pages: obj.pages ? Number(obj.pages) : 0,
    isbn: obj.isbn,
    image: obj.image || '',
    download: obj.download || '',
  };
}

// ============================================================
// Filter
// ============================================================
const Filter = {
  populateSelects() {
    const grades = new Set();
    const subjects = new Set();
    for (const b of state.books) {
      if (b.grade != null) grades.add(Number(b.grade));
      if (b.subject) subjects.add(String(b.subject));
    }
    const sortedGrades = Array.from(grades).sort((a, b) => a - b);
    const sortedSubjects = Array.from(subjects).sort((a, b) => a.localeCompare(b, 'ru'));

    els.filterGrade.innerHTML = '<option value="">Все классы</option>' +
      sortedGrades.map(g => `<option value="${g}">${g}</option>`).join('');

    els.filterSubject.innerHTML = '<option value="">Все предметы</option>' +
      sortedSubjects.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');

    // Восстанавливаем выбранные значения (если фильтр был активен)
    els.filterGrade.value   = state.filters.grade;
    els.filterSubject.value = state.filters.subject;
  },

  reset() {
    state.filters = { search: '', grade: '', subject: '', yearFrom: '', yearTo: '', ratingMin: '' };
    els.filterSearch.value   = '';
    els.filterGrade.value    = '';
    els.filterSubject.value  = '';
    els.filterYearFrom.value = '';
    els.filterYearTo.value   = '';
    els.filterRating.value   = '';
    state.selected.clear();
    state.currentPage = 1;
    Table.render();
  },

  apply() {
    state.filters.search    = els.filterSearch.value.trim();
    state.filters.grade     = els.filterGrade.value;
    state.filters.subject   = els.filterSubject.value;
    state.filters.yearFrom  = els.filterYearFrom.value.trim();
    state.filters.yearTo    = els.filterYearTo.value.trim();
    state.filters.ratingMin = els.filterRating.value.trim();

    state.selected.clear();   // смена фильтра — сбрасываем выделение
    state.currentPage = 1;
    Table.render();
  },

  isActive() {
    const f = state.filters;
    return !!(f.search || f.grade || f.subject || f.yearFrom || f.yearTo || f.ratingMin);
  },

  applyToBooks(list) {
    const f = state.filters;
    const search = f.search.toLowerCase();
    const yFrom = f.yearFrom === '' ? null : Number(f.yearFrom);
    const yTo   = f.yearTo   === '' ? null : Number(f.yearTo);
    const rMin  = f.ratingMin === '' ? null : Number(f.ratingMin);

    return list.filter(b => {
      if (search) {
        const hay = `${b.title ?? ''} ${b.author ?? ''} ${b.isbn ?? ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (f.grade !== '' && String(b.grade) !== String(f.grade)) return false;
      if (f.subject !== '' && b.subject !== f.subject) return false;
      if (yFrom !== null && Number(b.year) < yFrom) return false;
      if (yTo !== null && Number(b.year) > yTo) return false;
      if (rMin !== null && Number(b.rating || 0) < rMin) return false;
      return true;
    });
  },
};

// ============================================================
// Bulk (массовые операции)
// ============================================================
const Bulk = {
  updateBar() {
    const n = state.selected.size;
    els.bulkBar.hidden = n === 0;
    els.bulkCount.textContent = `Выбрано: ${n}`;
  },

  clear() {
    state.selected.clear();
    this.updateBar();
    Table.render();
  },

  async deleteSelected() {
    const n = state.selected.size;
    if (n === 0) return;
    if (!window.confirm(CONFIG.bulkDeleteConfirm(n))) return;

    const ids = Array.from(state.selected);
    els.bulkDelete.disabled = true;
    Status.show(`Удаление ${n} книг…`, 'info', 0);
    try {
      const res = await Data.bulkDelete(ids);
      const deleted = res.deleted || 0;
      state.books = state.books.filter(b => !state.selected.has(b.id));
      state.selected.clear();
      Status.show(`Удалено книг: ${deleted}`, 'success');
      Table.render();
    } catch (e) {
      Status.show('Ошибка удаления: ' + e.message, 'error', 8000);
    } finally {
      els.bulkDelete.disabled = false;
    }
  },
};

// ============================================================
// ImportExport
// ============================================================
const ImportExport = {
  doExport() {
    const data = state.books.map(b => ({
      title: b.title,
      author: b.author,
      grade: b.grade,
      subject: b.subject,
      year: b.year,
      pages: b.pages,
      isbn: b.isbn,
      image: b.image,
      download: b.download,
    }));
    if (data.length === 0) {
      Status.show('Нечего экспортировать', 'warning');
      return;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${CONFIG.exportPrefix}${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    Status.show(`Экспортировано книг: ${data.length}`, 'success');
  },

  async doImport(file) {
    Status.show('Чтение файла…', 'info', 0);
    let parsed;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch (e) {
      Status.show('Не удалось прочитать JSON: ' + e.message, 'error', 8000);
      return;
    }

    // Поддерживаем форматы: [...] и { books: [...] } / { data: [...] }
    const arr = Array.isArray(parsed)
      ? parsed
      : (Array.isArray(parsed?.books) ? parsed.books
        : (Array.isArray(parsed?.data) ? parsed.data : null));

    if (!arr || arr.length === 0) {
      Status.show('Файл не содержит массива книг', 'error', 8000);
      return;
    }

    Status.show(`Импорт: ${arr.length} книг…`, 'info', 0);
    els.importBtn.disabled = true;
    try {
      const res = await Data.bulkAdd(arr);
      const parts = [`добавлено: ${res.added}`];
      if (res.skipped && res.skipped.length) parts.push(`пропущено дубликатов: ${res.skipped.length}`);
      if (res.errors && res.errors.length) parts.push(`ошибок: ${res.errors.length}`);
      Status.show('Импорт завершён — ' + parts.join(', '),
        res.errors && res.errors.length ? 'warning' : 'success', 10000);
      await Data.load();
    } catch (e) {
      Status.show('Ошибка импорта: ' + e.message, 'error', 8000);
    } finally {
      els.importBtn.disabled = false;
    }
  },
};

// ============================================================
// Table
// ============================================================
const Table = {
  _visibleIds: [],

  showLoading() {
    els.tableBody.innerHTML = '<div class="admin-loading">Загрузка…</div>';
  },
  showError(msg) {
    els.tableBody.innerHTML = `<div class="admin-loading">${esc(msg)}</div>`;
  },

  // Применяет фильтр + сортировку
  visibleBooks() {
    let list = Filter.applyToBooks(state.books);
    if (state.sortField) {
      const f = state.sortField;
      const dir = state.sortDir === 'asc' ? 1 : -1;
      list = [...list].sort((a, b) => {
        if (NUMERIC_FIELDS.has(f)) return (Number(a[f]) - Number(b[f])) * dir;
        return String(a[f] ?? '').localeCompare(String(b[f] ?? ''), 'ru') * dir;
      });
    }
    return list;
  },

  renderHeader() {
    els.tableHeader.innerHTML = COLUMNS.map(col => {
      if (col.field === 'select') {
        return `<div class="admin-cell" data-field="select">
          <input type="checkbox" id="select-all-page" class="admin-checkbox" title="Выбрать все на странице">
        </div>`;
      }
      const arrow = col.sortable && state.sortField === col.field
        ? (state.sortDir === 'asc' ? ' ▲' : ' ▼') : '';
      return `<div class="admin-cell" data-field="${col.field}">${esc(col.label)}${arrow}</div>`;
    }).join('');

    els.tableHeader.querySelectorAll('.admin-cell').forEach(cell => {
      const field = cell.dataset.field;
      const col = COLUMNS.find(c => c.field === field);
      if (col && col.sortable) {
        cell.addEventListener('click', () => this.sort(field));
      }
    });

    const selectAll = $('#select-all-page');
    if (selectAll) {
      selectAll.addEventListener('change', () => this.toggleAllVisible(selectAll.checked));
    }
  },

  sort(field) {
    if (state.sortField === field) {
      state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      state.sortField = field;
      state.sortDir = 'asc';
    }
    state.currentPage = 1;
    this.render();
  },

  toggleAllVisible(checked) {
    for (const id of this._visibleIds) {
      if (checked) state.selected.add(id);
      else state.selected.delete(id);
    }
    Bulk.updateBar();
    this.render();
  },

  updateSelectAllState() {
    const cb = $('#select-all-page');
    if (!cb) return;
    const vis = this._visibleIds;
    const selCount = vis.filter(id => state.selected.has(id)).length;
    if (vis.length === 0 || selCount === 0) {
      cb.checked = false;
      cb.indeterminate = false;
    } else if (selCount === vis.length) {
      cb.checked = true;
      cb.indeterminate = false;
    } else {
      cb.checked = false;
      cb.indeterminate = true;
    }
  },

  renderRow(book) {
    const row = document.createElement('div');
    row.className = 'admin-row' + (state.selected.has(book.id) ? ' selected' : '');
    row.dataset.id = book.id;

    for (const col of COLUMNS) {
      const cell = document.createElement('div');
      cell.className = 'admin-cell';
      cell.dataset.field = col.field;

      if (col.field === 'select') {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'admin-checkbox';
        cb.checked = state.selected.has(book.id);
        cb.addEventListener('change', () => {
          if (cb.checked) state.selected.add(book.id);
          else state.selected.delete(book.id);
          row.classList.toggle('selected', cb.checked);
          Bulk.updateBar();
          this.updateSelectAllState();
        });
        cell.appendChild(cb);
      } else if (col.field === 'actions') {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'admin-btn admin-btn-sm';
        editBtn.textContent = 'Изменить';
        editBtn.addEventListener('click', () => EditModal.open(book));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'admin-btn admin-btn-sm admin-btn-danger';
        delBtn.textContent = 'Удалить';
        delBtn.addEventListener('click', () => Delete.confirm(book));

        cell.append(editBtn, delBtn);
      } else if (col.field === 'rating') {
        cell.textContent = Number(book.rating || 0).toFixed(1);
      } else {
        cell.textContent = book[col.field] ?? '';
      }
      row.appendChild(cell);
    }
    return row;
  },

  render() {
    this.renderHeader();

    const visible = this.visibleBooks();
    const total = visible.length;
    const totalPages = Math.max(1, Math.ceil(total / CONFIG.pageSize));
    if (state.currentPage > totalPages) state.currentPage = totalPages;

    const start = (state.currentPage - 1) * CONFIG.pageSize;
    const slice = visible.slice(start, start + CONFIG.pageSize);

    this._visibleIds = slice.map(b => b.id);

    els.tableBody.innerHTML = '';
    if (slice.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'admin-empty';
      empty.textContent = Filter.isActive() ? 'Ничего не найдено (проверьте фильтры)' : 'Книг нет';
      els.tableBody.appendChild(empty);
    } else {
      for (const book of slice) {
        els.tableBody.appendChild(this.renderRow(book));
      }
    }

    // Информация о фильтрации
    if (Filter.isActive()) {
      els.filterInfo.textContent = `Показано ${total} из ${state.books.length}`;
    } else {
      els.filterInfo.textContent = '';
    }

    // Пагинация
    const from = total === 0 ? 0 : start + 1;
    const to   = Math.min(start + CONFIG.pageSize, total);
    els.paginationInfo.textContent =
      total === 0 ? 'Нет записей' : `Показаны ${from}–${to} из ${total}`;
    els.prevPageBtn.textContent = `< стр. ${Math.max(1, state.currentPage - 1)}`;
    els.nextPageBtn.textContent = `> стр. ${Math.min(totalPages, state.currentPage + 1)}`;
    els.prevPageBtn.disabled = state.currentPage <= 1;
    els.nextPageBtn.disabled = state.currentPage >= totalPages;

    // Синхронизация чекбоксов
    this.updateSelectAllState();
    Bulk.updateBar();
  },
};

// ============================================================
// AddForm
// ============================================================
const AddForm = {
  toggle(show) {
    const willShow = show === undefined ? els.addWrapper.hidden : show;
    els.addWrapper.hidden = !willShow;
    if (willShow) {
      els.addError.textContent = '';
      els.addForm.reset();
      const first = els.addForm.querySelector('input');
      if (first) first.focus();
    }
  },

  async submit(e) {
    e.preventDefault();
    els.addError.textContent = '';

    const obj = collectForm(els.addForm);
    const err = validateForm(obj);
    if (err) { els.addError.textContent = err; return; }

    const btn = els.addForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const created = await Data.add(toPayload(obj));
      state.books.push({ ...toPayload(obj), id: created.id, rating: 0 });
      this.toggle(false);
      Filter.populateSelects();
      Table.render();
      Status.show('Книга добавлена', 'success');
    } catch (ex) {
      els.addError.textContent = 'Ошибка: ' + ex.message;
    } finally {
      btn.disabled = false;
    }
  },
};

// ============================================================
// EditModal
// ============================================================
const EditModal = {
  currentId: null,

  open(book) {
    this.currentId = book.id;
    els.editError.textContent = '';
    const form = els.editForm;
    form.elements.id.value = book.id;
    for (const f of FORM_FIELDS) {
      const el = form.elements[f];
      if (!el) continue;
      el.value = book[f] ?? '';
    }
    els.editModal.hidden = false;
    const first = form.querySelector('input:not([type="hidden"])');
    if (first) first.focus();
  },

  close() {
    els.editModal.hidden = true;
    this.currentId = null;
    els.editError.textContent = '';
  },

  async submit(e) {
    e.preventDefault();
    els.editError.textContent = '';

    const obj = collectForm(els.editForm);
    const err = validateForm(obj);
    if (err) { els.editError.textContent = err; return; }

    const id = this.currentId;
    if (!id) return;

    const btn = els.editForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await Data.edit(id, toPayload(obj));
      const idx = state.books.findIndex(b => b.id === id);
      if (idx !== -1) state.books[idx] = { ...state.books[idx], ...toPayload(obj) };
      this.close();
      Filter.populateSelects();
      Table.render();
      Status.show('Изменения сохранены', 'success');
    } catch (ex) {
      els.editError.textContent = 'Ошибка: ' + ex.message;
    } finally {
      btn.disabled = false;
    }
  },
};

// ============================================================
// Delete (одиночное)
// ============================================================
const Delete = {
  async confirm(book) {
    if (!window.confirm(`${CONFIG.deleteConfirm}\n\n«${book.title}» (ID ${book.id})`)) return;
    try {
      await Data.remove(book.id);
      state.books = state.books.filter(b => b.id !== book.id);
      state.selected.delete(book.id);
      Table.render();
      Status.show('Книга удалена', 'success');
    } catch (ex) {
      window.alert('Не удалось удалить: ' + ex.message);
    }
  },
};

// ============================================================
// Обработчики событий
// ============================================================
// Авторизация
els.loginBtn.addEventListener('click', async () => {
  const token = els.tokenInput.value.trim();
  if (!token) { els.authError.textContent = 'Введите токен'; return; }
  els.authError.textContent = '';
  els.loginBtn.disabled = true;
  try {
    const ok = await Auth.verify(token);
    if (!ok) { els.authError.textContent = 'Неверный токен'; return; }
    Auth.save(token);
    Auth.showMain();
    Data.load();
  } catch (e) {
    els.authError.textContent = 'Ошибка проверки: ' + e.message;
  } finally {
    els.loginBtn.disabled = false;
  }
});
els.tokenInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') els.loginBtn.click();
});

els.logoutBtn.addEventListener('click', () => {
  Auth.clear();
  state.books = [];
  state.selected.clear();
  Auth.showLogin();
  els.tokenInput.value = '';
  Status.clear();
});

// Тулбар
els.addToggle.addEventListener('click', () => AddForm.toggle());
els.addCancel.addEventListener('click', () => AddForm.toggle(false));
els.addForm.addEventListener('submit', (e) => AddForm.submit(e));
els.refreshBtn.addEventListener('click', () => Data.load());
els.reviewBtn?.addEventListener('click', () => { location.href = '/review'; });

// Экспорт / Импорт
els.exportBtn.addEventListener('click', () => ImportExport.doExport());
els.importBtn.addEventListener('click', () => els.importFile.click());
els.importFile.addEventListener('change', async () => {
  const file = els.importFile.files[0];
  if (!file) return;
  try {
    await ImportExport.doImport(file);
  } finally {
    els.importFile.value = ''; // чтобы тот же файл можно было выбрать повторно
  }
});

// Фильтры
const applyFiltersDebounced = debounce(() => Filter.apply(), CONFIG.filterDebounceMs);
els.filterSearch.addEventListener('input', applyFiltersDebounced);
els.filterGrade.addEventListener('change', () => Filter.apply());
els.filterSubject.addEventListener('change', () => Filter.apply());
els.filterYearFrom.addEventListener('input', applyFiltersDebounced);
els.filterYearTo.addEventListener('input', applyFiltersDebounced);
els.filterRating.addEventListener('input', applyFiltersDebounced);
els.filterReset.addEventListener('click', () => Filter.reset());

// Bulk
els.bulkDelete.addEventListener('click', () => Bulk.deleteSelected());
els.bulkClear.addEventListener('click', () => Bulk.clear());

// Пагинация
els.prevPageBtn.addEventListener('click', () => {
  if (state.currentPage > 1) { state.currentPage--; Table.render(); }
});
els.nextPageBtn.addEventListener('click', () => {
  const visible = Table.visibleBooks();
  const totalPages = Math.max(1, Math.ceil(visible.length / CONFIG.pageSize));
  if (state.currentPage < totalPages) { state.currentPage++; Table.render(); }
});

// Модальное окно
els.editForm.addEventListener('submit', (e) => EditModal.submit(e));
els.editCancel.addEventListener('click', () => EditModal.close());
els.editModal.addEventListener('click', (e) => {
  if (e.target.dataset.close) EditModal.close();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.editModal.hidden) EditModal.close();
});

// ============================================================
// Старт
// ============================================================
Auth.load();
if (state.token) {
  Auth.showMain();
  Data.load();
} else {
  Auth.showLogin();
}