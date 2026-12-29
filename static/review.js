// ============================================================
// Логика страницы проверки предложений
// ============================================================
const CONFIG = {
  pageSize: 20,
  tokenKey: 'admin_token',
  apiBase: '/api/proposals',
  rejectConfirm: 'Отклонить предложение? Это действие удалит его безвозвратно.',
  bulkRejectConfirm: (n) => `Отклонить ${n} предложений? Это действие удалит их безвозвратно.`,
  filterDebounceMs: 150,
};

const FORM_FIELDS = ['title', 'author', 'grade', 'subject', 'year',
  'pages', 'isbn', 'image', 'download'];
const REQUIRED_FIELDS = ['title', 'author', 'grade', 'subject', 'year', 'isbn'];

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
  { field: 'actions', label: 'Действия', sortable: false },
];

const NUMERIC_FIELDS = new Set(['id', 'grade', 'year', 'pages']);

// ---------- Утилиты ----------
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

// ---------- Состояние ----------
const state = {
  token: null,
  proposals: [],
  sortField: null,
  sortDir: 'asc',
  currentPage: 1,
  filters: { search: '', grade: '', subject: '', yearFrom: '', yearTo: '' },
  selected: new Set(),
};

// ---------- DOM ----------
const els = {
  authSection:    $('#auth-section'),
  reviewMain:     $('#review-main'),
  tokenInput:     $('#admin-token-input'),
  loginBtn:       $('#admin-login-btn'),
  authError:      $('#auth-error'),
  logoutBtn:      $('#logout-btn'),
  backBtn:        $('#back-btn'),
  refreshBtn:     $('#refresh-btn'),
  toolbarStatus:  $('#toolbar-status'),
  filterSearch:   $('#filter-search'),
  filterGrade:    $('#filter-grade'),
  filterSubject:  $('#filter-subject'),
  filterYearFrom: $('#filter-year-from'),
  filterYearTo:   $('#filter-year-to'),
  filterReset:    $('#filter-reset'),
  filterInfo:     $('#filter-info'),
  bulkBar:        $('#bulk-bar'),
  bulkCount:      $('#bulk-count'),
  bulkApprove:    $('#bulk-approve'),
  bulkReject:     $('#bulk-reject'),
  bulkClear:      $('#bulk-clear'),
  tableHeader:    $('#admin-table-header'),
  tableBody:      $('#admin-table-body'),
  paginationInfo: $('#admin-pagination-info'),
  prevPageBtn:    $('#admin-prev-page'),
  nextPageBtn:    $('#admin-next-page'),
  editModal:      $('#edit-modal'),
  editForm:       $('#edit-form'),
  editCancel:     $('#edit-cancel'),
  editError:      $('#edit-error'),
  panelToggle:    $('#panel-toggle'),
};

// ---------- Левая панель ----------
if (els.panelToggle) {
  els.panelToggle.addEventListener('click', () => {
    const open = document.body.classList.toggle('panel-open');
    els.panelToggle.textContent = open ? '<' : '>';
  });
}

// ---------- Статус ----------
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

// ---------- Auth ----------
const Auth = {
  load() { try { state.token = localStorage.getItem(CONFIG.tokenKey); } catch { state.token = null; } },
  save(t) { state.token = t; try { localStorage.setItem(CONFIG.tokenKey, t); } catch {} },
  clear() { state.token = null; try { localStorage.removeItem(CONFIG.tokenKey); } catch {} },
  headers() { return state.token ? { 'X-Admin-Token': state.token } : {}; },
  showLogin() { els.authSection.hidden = false; els.reviewMain.hidden = true; },
  showMain()  { els.authSection.hidden = true;  els.reviewMain.hidden = false; },
};

// ---------- Data ----------
const Data = {
  async load() {
    Table.showLoading();
    try {
      const res = await fetch(CONFIG.apiBase, { headers: Auth.headers() });
      if (res.status === 401) { Auth.clear(); Auth.showLogin(); return; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      state.proposals = await res.json();
      Filter.populateSelects();
      Table.render();
    } catch (e) {
      Table.showError('Не удалось загрузить предложения: ' + e.message);
    }
  },
  async approve(pid, payload) {
    const res = await fetch(`${CONFIG.apiBase}/${pid}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...Auth.headers() },
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  },
  async reject(pid) {
    const res = await fetch(`${CONFIG.apiBase}/${pid}`, {
      method: 'DELETE', headers: Auth.headers(),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || ('HTTP ' + res.status));
    }
    return true;
  },
  async bulk(action, ids) {
    const res = await fetch(`${CONFIG.apiBase}/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...Auth.headers() },
      body: JSON.stringify({ action, ids }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  },
};

// ---------- Валидация формы ----------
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

// ---------- Filter ----------
const Filter = {
  populateSelects() {
    const grades = new Set();
    const subjects = new Set();
    for (const p of state.proposals) {
      if (p.grade != null) grades.add(Number(p.grade));
      if (p.subject) subjects.add(String(p.subject));
    }
    const sortedGrades = Array.from(grades).sort((a, b) => a - b);
    const sortedSubjects = Array.from(subjects).sort((a, b) => a.localeCompare(b, 'ru'));

    els.filterGrade.innerHTML = '<option value="">Все классы</option>' +
      sortedGrades.map(g => `<option value="${g}">${g}</option>`).join('');
    els.filterSubject.innerHTML = '<option value="">Все предметы</option>' +
      sortedSubjects.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');

    els.filterGrade.value = state.filters.grade;
    els.filterSubject.value = state.filters.subject;
  },

  reset() {
    state.filters = { search: '', grade: '', subject: '', yearFrom: '', yearTo: '' };
    els.filterSearch.value = '';
    els.filterGrade.value = '';
    els.filterSubject.value = '';
    els.filterYearFrom.value = '';
    els.filterYearTo.value = '';
    state.selected.clear();
    state.currentPage = 1;
    Table.render();
  },

  apply() {
    state.filters.search = els.filterSearch.value.trim();
    state.filters.grade = els.filterGrade.value;
    state.filters.subject = els.filterSubject.value;
    state.filters.yearFrom = els.filterYearFrom.value.trim();
    state.filters.yearTo = els.filterYearTo.value.trim();
    state.selected.clear();
    state.currentPage = 1;
    Table.render();
  },

  isActive() {
    const f = state.filters;
    return !!(f.search || f.grade || f.subject || f.yearFrom || f.yearTo);
  },

  applyToBooks(list) {
    const f = state.filters;
    const search = f.search.toLowerCase();
    const yFrom = f.yearFrom === '' ? null : Number(f.yearFrom);
    const yTo   = f.yearTo   === '' ? null : Number(f.yearTo);
    return list.filter(b => {
      if (search) {
        const hay = `${b.title ?? ''} ${b.author ?? ''} ${b.isbn ?? ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (f.grade !== '' && String(b.grade) !== String(f.grade)) return false;
      if (f.subject !== '' && b.subject !== f.subject) return false;
      if (yFrom !== null && Number(b.year) < yFrom) return false;
      if (yTo !== null && Number(b.year) > yTo) return false;
      return true;
    });
  },
};

// ---------- Bulk ----------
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

  async approveSelected() {
    const n = state.selected.size;
    if (n === 0) return;
    if (!window.confirm(`Одобрить ${n} предложений? Они будут добавлены в базу.`)) return;

    const ids = Array.from(state.selected);
    els.bulkApprove.disabled = true;
    els.bulkReject.disabled = true;
    Status.show(`Одобрение ${n} предложений…`, 'info', 0);
    try {
      const res = await Data.bulk('approve', ids);
      const approvedIds = (res.approved || []).map(a => a.proposal_id);
      const errorCount = (res.errors || []).length;
      const approvedSet = new Set(approvedIds);
      state.proposals = state.proposals.filter(p => !approvedSet.has(p.id));
      state.selected.clear();
      const msg = `Одобрено: ${approvedIds.length}` +
        (errorCount ? `, ошибок: ${errorCount}` : '');
      Status.show(msg, errorCount ? 'warning' : 'success', 8000);
      Table.render();
    } catch (e) {
      Status.show('Ошибка: ' + e.message, 'error', 8000);
    } finally {
      els.bulkApprove.disabled = false;
      els.bulkReject.disabled = false;
    }
  },

  async rejectSelected() {
    const n = state.selected.size;
    if (n === 0) return;
    if (!window.confirm(CONFIG.bulkRejectConfirm(n))) return;

    const ids = Array.from(state.selected);
    const idSet = new Set(ids);
    els.bulkApprove.disabled = true;
    els.bulkReject.disabled = true;
    Status.show(`Отклонение ${n} предложений…`, 'info', 0);
    try {
      const res = await Data.bulk('reject', ids);
      const rejected = res.rejected || 0;
      state.proposals = state.proposals.filter(p => !idSet.has(p.id));
      state.selected.clear();
      Status.show(`Отклонено: ${rejected}`, 'success');
      Table.render();
    } catch (e) {
      Status.show('Ошибка: ' + e.message, 'error', 8000);
    } finally {
      els.bulkApprove.disabled = false;
      els.bulkReject.disabled = false;
    }
  },
};

// ---------- Table ----------
const Table = {
  _visibleIds: [],

  showLoading() {
    els.tableBody.innerHTML = '<div class="admin-loading">Загрузка…</div>';
  },
  showError(msg) {
    els.tableBody.innerHTML = `<div class="admin-loading">${esc(msg)}</div>`;
  },

  visibleBooks() {
    let list = Filter.applyToBooks(state.proposals);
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

  renderRow(p) {
    const row = document.createElement('div');
    row.className = 'admin-row' + (state.selected.has(p.id) ? ' selected' : '');
    row.dataset.id = p.id;

    for (const col of COLUMNS) {
      const cell = document.createElement('div');
      cell.className = 'admin-cell';
      cell.dataset.field = col.field;

      if (col.field === 'select') {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'admin-checkbox';
        cb.checked = state.selected.has(p.id);
        cb.addEventListener('change', () => {
          if (cb.checked) state.selected.add(p.id);
          else state.selected.delete(p.id);
          row.classList.toggle('selected', cb.checked);
          Bulk.updateBar();
          this.updateSelectAllState();
        });
        cell.appendChild(cb);
      } else if (col.field === 'actions') {
        const approveBtn = document.createElement('button');
        approveBtn.type = 'button';
        approveBtn.className = 'admin-btn admin-btn-sm admin-btn-success';
        approveBtn.textContent = 'Одобрить';
        approveBtn.addEventListener('click', () => Approve.confirm(p));

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'admin-btn admin-btn-sm';
        editBtn.textContent = 'Изменить';
        editBtn.addEventListener('click', () => EditModal.open(p));

        const rejectBtn = document.createElement('button');
        rejectBtn.type = 'button';
        rejectBtn.className = 'admin-btn admin-btn-sm admin-btn-danger';
        rejectBtn.textContent = 'Отклонить';
        rejectBtn.addEventListener('click', () => Reject.confirm(p));

        cell.append(approveBtn, editBtn, rejectBtn);
      } else {
        cell.textContent = p[col.field] ?? '';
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
      empty.textContent = Filter.isActive()
        ? 'Ничего не найдено (проверьте фильтры)'
        : 'Предложений нет';
      els.tableBody.appendChild(empty);
    } else {
      for (const p of slice) {
        els.tableBody.appendChild(this.renderRow(p));
      }
    }

    if (Filter.isActive()) {
      els.filterInfo.textContent = `Показано ${total} из ${state.proposals.length}`;
    } else {
      els.filterInfo.textContent = '';
    }

    const from = total === 0 ? 0 : start + 1;
    const to = Math.min(start + CONFIG.pageSize, total);
    els.paginationInfo.textContent =
      total === 0 ? 'Нет записей' : `Показаны ${from}–${to} из ${total}`;
    els.prevPageBtn.textContent = `< стр. ${Math.max(1, state.currentPage - 1)}`;
    els.nextPageBtn.textContent = `> стр. ${Math.min(totalPages, state.currentPage + 1)}`;
    els.prevPageBtn.disabled = state.currentPage <= 1;
    els.nextPageBtn.disabled = state.currentPage >= totalPages;

    this.updateSelectAllState();
    Bulk.updateBar();
  },
};

// ---------- Approve (одиночное, без изменений) ----------
const Approve = {
  async confirm(p) {
    if (!window.confirm(`Одобрить учебник «${p.title}»? Он будет добавлен в базу.`)) return;
    try {
      await Data.approve(p.id, {});
      state.proposals = state.proposals.filter(x => x.id !== p.id);
      state.selected.delete(p.id);
      Table.render();
      Status.show('Учебник одобрен и добавлен в базу', 'success');
    } catch (ex) {
      window.alert('Не удалось одобрить: ' + ex.message);
    }
  },
};

// ---------- Reject (одиночное) ----------
const Reject = {
  async confirm(p) {
    if (!window.confirm(`${CONFIG.rejectConfirm}\n\n«${p.title}» (ID ${p.id})`)) return;
    try {
      await Data.reject(p.id);
      state.proposals = state.proposals.filter(x => x.id !== p.id);
      state.selected.delete(p.id);
      Table.render();
      Status.show('Предложение отклонено', 'success');
    } catch (ex) {
      window.alert('Не удалось отклонить: ' + ex.message);
    }
  },
};

// ---------- EditModal (редактирование + одобрение) ----------
const EditModal = {
  currentId: null,

  open(p) {
    this.currentId = p.id;
    els.editError.textContent = '';
    const form = els.editForm;
    form.elements.id.value = p.id;
    for (const f of FORM_FIELDS) {
      const el = form.elements[f];
      if (!el) continue;
      el.value = p[f] ?? '';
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
      await Data.approve(id, toPayload(obj));
      state.proposals = state.proposals.filter(x => x.id !== id);
      state.selected.delete(id);
      this.close();
      Table.render();
      Status.show('Учебник одобрен с изменениями', 'success');
    } catch (ex) {
      els.editError.textContent = 'Ошибка: ' + ex.message;
    } finally {
      btn.disabled = false;
    }
  },
};

// ============================================================
// Обработчики событий
// ============================================================
els.loginBtn.addEventListener('click', async () => {
  const token = els.tokenInput.value.trim();
  if (!token) { els.authError.textContent = 'Введите токен'; return; }
  els.authError.textContent = '';
  els.loginBtn.disabled = true;
  try {
    const res = await fetch(CONFIG.apiBase, { headers: { 'X-Admin-Token': token } });
    if (res.status === 401) { els.authError.textContent = 'Неверный токен'; return; }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    Auth.save(token);
    Auth.showMain();
    state.proposals = await res.json();
    Filter.populateSelects();
    Table.render();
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
  location.href = '/admin';
});

els.backBtn.addEventListener('click', () => { location.href = '/admin'; });
els.refreshBtn.addEventListener('click', () => Data.load());

// Фильтры
const applyFiltersDebounced = debounce(() => Filter.apply(), CONFIG.filterDebounceMs);
els.filterSearch.addEventListener('input', applyFiltersDebounced);
els.filterGrade.addEventListener('change', () => Filter.apply());
els.filterSubject.addEventListener('change', () => Filter.apply());
els.filterYearFrom.addEventListener('input', applyFiltersDebounced);
els.filterYearTo.addEventListener('input', applyFiltersDebounced);
els.filterReset.addEventListener('click', () => Filter.reset());

// Bulk
els.bulkApprove.addEventListener('click', () => Bulk.approveSelected());
els.bulkReject.addEventListener('click', () => Bulk.rejectSelected());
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