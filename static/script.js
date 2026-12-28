// ============================================================
// ЧИСЛОВЫЕ КОНСТАНТЫ ЛОГИКИ — ЗДЕСЬ.
// Константы вёрстки (размеры, отступы) — в style.css :root.
// ============================================================
const CONFIG = {
  pageSize: 10,
};

// Описание полей для условий поиска
const FIELDS = {
  year:    { label: 'Год',      type: 'number', ops: ['equal','gt','lt','between'] },
  pages:   { label: 'Страницы', type: 'number', ops: ['equal','gt','lt','between'] },
  title:   { label: 'Название', type: 'text',   ops: ['contains','equal','starts'] },
  author:  { label: 'Автор',    type: 'text',   ops: ['contains','equal','starts'] },
  grade:   { label: 'Класс',    type: 'number', ops: ['equal','gt','lt','between'] },
  subject: { label: 'Предмет',  type: 'text',   ops: ['contains','equal','starts'] },
  isbn:    { label: 'ISBN',     type: 'text',   ops: ['contains','equal','starts'] },
  rating:  { label: 'Рейтинг',  type: 'number', ops: ['equal','gt','lt','between'] },
};

const OPERATORS = {
  equal:    'равен',
  gt:       'больше',
  lt:       'меньше',
  between:  'от … до',
  contains: 'содержит',
  starts:   'начинается с',
};

// Столбцы таблицы (все поля БД, кроме ID, переведены на русский)
const COLUMNS = [
  { field: 'title',   label: 'Название' },
  { field: 'author',  label: 'Автор' },
  { field: 'grade',   label: 'Класс' },
  { field: 'subject', label: 'Предмет' },
  { field: 'year',    label: 'Год' },
  { field: 'pages',   label: 'Страниц' },
  { field: 'isbn',    label: 'ISBN' },
  { field: 'rating',  label: 'Рейтинг' },
];

// ============================================================
// Состояние
// ============================================================
let allBooks = [];
let filteredBooks = [];
let currentPage = 1;
let sortField = null;
let sortDir = 'asc';

// ============================================================
// DOM
// ============================================================
const conditionsBox  = document.getElementById('conditions-box');
const logicOp        = document.getElementById('logic-op');
const searchResult   = document.getElementById('search-result');
const tableBody      = document.getElementById('table-body');
const tableHeader    = document.getElementById('table-header');
const panelToggle    = document.getElementById('panel-toggle');
const paginationInfo = document.getElementById('pagination-info');
const prevBtn        = document.getElementById('prev-page');
const nextBtn        = document.getElementById('next-page');

// ============================================================
// Левая панель
// ============================================================
panelToggle.addEventListener('click', () => {
  const open = document.body.classList.toggle('panel-open');
  panelToggle.textContent = open ? '<' : '>';
});

// ============================================================
// Сохранение фильтров в sessionStorage
// ============================================================
const FILTER_KEY = 'list_filters';

function saveFilters() {
  try {
    sessionStorage.setItem(FILTER_KEY, JSON.stringify({
      logic: logicOp.value,
      conditions: readConditions(),
      sortField,
      sortDir,
      currentPage,
    }));
  } catch {}
}

function restoreFilters() {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(FILTER_KEY)); } catch { return false; }
  if (!saved || !Array.isArray(saved.conditions)) return false;

  logicOp.value = saved.logic || 'AND';

  conditionsBox.innerHTML = '';
  if (saved.conditions.length === 0) {
    conditionsBox.appendChild(createConditionRow());
  } else {
    for (const c of saved.conditions) {
      conditionsBox.appendChild(createConditionRow(c));
    }
  }

  sortField = saved.sortField || null;
  sortDir   = saved.sortDir || 'asc';
  currentPage = saved.currentPage || 1;

  const active = saved.conditions.filter(c => c.value !== '');
  if (active.length === 0) {
    filteredBooks = [...allBooks];
  } else if ((saved.logic || 'AND') === 'AND') {
    filteredBooks = allBooks.filter(b => active.every(c => matchCondition(b, c)));
  } else {
    filteredBooks = allBooks.filter(b => active.some(c => matchCondition(b, c)));
  }

  const totalPages = Math.max(1, Math.ceil(filteredBooks.length / CONFIG.pageSize));
  if (currentPage > totalPages) currentPage = totalPages;

  applySort();
  render();
  searchResult.textContent = active.length
    ? `найдено ${filteredBooks.length} результатов`
    : '';
  return true;
}

// Сохраняем при изменении любого поля/селекта в блоке условий (события всплывают)
conditionsBox.addEventListener('change', saveFilters);
conditionsBox.addEventListener('input',  saveFilters);
// ============================================================
// Условия поиска
// ============================================================
function createConditionRow(initial = {}) {
  const row = document.createElement('div');
  row.className = 'condition-row';

  const fieldSel = document.createElement('select');
  fieldSel.className = 'cond-field';
  for (const [key, f] of Object.entries(FIELDS)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = f.label;
    fieldSel.appendChild(opt);
  }
  fieldSel.value = (initial.field && FIELDS[initial.field]) ? initial.field : 'year';

  const opSel = document.createElement('select');
  opSel.className = 'cond-op';

  const valuesDiv = document.createElement('div');
  valuesDiv.className = 'cond-values';

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'cond-remove';
  removeBtn.textContent = '×';

  function rebuildOps() {
    const f = FIELDS[fieldSel.value];
    opSel.innerHTML = '';
    for (const op of f.ops) {
      const opt = document.createElement('option');
      opt.value = op;
      opt.textContent = OPERATORS[op];
      opSel.appendChild(opt);
    }
    if (initial.op && f.ops.includes(initial.op)) {
      opSel.value = initial.op;
    }
    initial.op = null;
    rebuildValues();
  }

  function rebuildValues() {
    const f = FIELDS[fieldSel.value];
    const op = opSel.value;
    const prev = Array.from(valuesDiv.querySelectorAll('.cond-input')).map(i => i.value);
    valuesDiv.innerHTML = '';

    if (op === 'between') {
      const in1 = document.createElement('input');
      in1.className = 'cond-input';
      in1.type = 'text';
      in1.placeholder = 'от';
      in1.value = initial.value ?? prev[0] ?? '';

      const sep = document.createElement('span');
      sep.className = 'cond-sep';
      sep.textContent = '–';

      const in2 = document.createElement('input');
      in2.className = 'cond-input';
      in2.type = 'text';
      in2.placeholder = 'до';
      in2.value = initial.value2 ?? prev[1] ?? '';

      valuesDiv.append(in1, sep, in2);
    } else {
      const inp = document.createElement('input');
      inp.className = 'cond-input';
      inp.type = 'text';
      inp.value = initial.value ?? prev[0] ?? '';
      valuesDiv.appendChild(inp);
    }
    initial.value = null;
    initial.value2 = null;
  }

  fieldSel.addEventListener('change', rebuildOps);
  opSel.addEventListener('change', rebuildValues);
  removeBtn.addEventListener('click', () => { row.remove(); saveFilters(); });

  row.append(fieldSel, opSel, valuesDiv, removeBtn);
  rebuildOps();
  return row;
}

function readConditions() {
  return Array.from(conditionsBox.querySelectorAll('.condition-row')).map(row => {
    const inputs = row.querySelectorAll('.cond-input');
    return {
      field:  row.querySelector('.cond-field').value,
      op:     row.querySelector('.cond-op').value,
      value:  inputs[0] ? inputs[0].value.trim() : '',
      value2: inputs[1] ? inputs[1].value.trim() : '',
    };
  });
}

function validateCondition(c) {
  if (c.value === '') return true;
  const f = FIELDS[c.field];
  if (f.type === 'number') {
    if (isNaN(Number(c.value))) return false;
    if (c.op === 'between') {
      if (c.value2 === '' || isNaN(Number(c.value2))) return false;
    }
  }
  return true;
}

function matchCondition(book, c) {
  if (c.value === '') return true;
  const bv = book[c.field];
  const f = FIELDS[c.field];
  if (f.type === 'number') {
    const v = Number(c.value);
    if (c.op === 'equal') return Number(bv) === v;
    if (c.op === 'gt')    return Number(bv) > v;
    if (c.op === 'lt')    return Number(bv) < v;
    if (c.op === 'between') {
      const v2 = Number(c.value2);
      return Number(bv) >= v && Number(bv) <= v2;
    }
  } else {
    const s  = String(c.value).toLowerCase();
    const bs = String(bv).toLowerCase();
    if (c.op === 'equal')    return bs === s;
    if (c.op === 'contains') return bs.includes(s);
    if (c.op === 'starts')   return bs.startsWith(s);
  }
  return true;
}

function doSearch() {
  const conditions = readConditions();
  if (!conditions.every(validateCondition)) {
    searchResult.textContent = 'Неверные условия';
    searchResult.classList.add('error');
    return;
  }
  const logic = logicOp.value;
  const active = conditions.filter(c => c.value !== '');

  if (active.length === 0) {
    filteredBooks = [...allBooks];
  } else if (logic === 'AND') {
    filteredBooks = allBooks.filter(b => active.every(c => matchCondition(b, c)));
  } else {
    filteredBooks = allBooks.filter(b => active.some(c => matchCondition(b, c)));
  }

  currentPage = 1;
  applySort();
  render();
  searchResult.textContent = `найдено ${filteredBooks.length} результатов`;
  searchResult.classList.remove('error');
  saveFilters();
}

document.getElementById('add-condition').addEventListener('click', () => {
  conditionsBox.appendChild(createConditionRow());
  saveFilters();
});

document.getElementById('reset-search').addEventListener('click', () => {
  conditionsBox.innerHTML = '';
  conditionsBox.appendChild(createConditionRow());
  logicOp.value = 'AND';
  searchResult.textContent = '';
  searchResult.classList.remove('error');
  filteredBooks = [...allBooks];
  currentPage = 1;
  sortField = null;
  sortDir = 'asc';
  applySort();
  render();
  saveFilters();
});

document.getElementById('search-btn').addEventListener('click', doSearch);

// ============================================================
// Сортировка
// ============================================================
function handleSort(field) {
  if (sortField === field) {
    sortDir = sortDir === 'asc' ? 'desc' : 'asc';
  } else {
    sortField = field;
    sortDir = 'asc';
  }
  applySort();
  currentPage = 1;
  render();
  saveFilters();
}

function applySort() {
  if (!sortField) return;
  const f = FIELDS[sortField];
  const dir = sortDir === 'asc' ? 1 : -1;
  filteredBooks.sort((a, b) => {
    const va = a[sortField], vb = b[sortField];
    if (f && f.type === 'number') return (Number(va) - Number(vb)) * dir;
    return String(va).localeCompare(String(vb), 'ru') * dir;
  });
}

// ============================================================
// Рендер таблицы
// ============================================================
function renderHeader() {
  tableHeader.innerHTML = '';
  for (const col of COLUMNS) {
    const cell = document.createElement('div');
    cell.className = 'header-cell';
    cell.dataset.field = col.field;

    const label = document.createElement('span');
    label.textContent = col.label;

    const arrow = document.createElement('span');
    arrow.className = 'sort-arrow';

    cell.append(label, arrow);
    cell.addEventListener('click', () => handleSort(col.field));
    tableHeader.appendChild(cell);
  }
  updateSortIndicators();
}

function updateSortIndicators() {
  tableHeader.querySelectorAll('.header-cell').forEach(cell => {
    const arrow = cell.querySelector('.sort-arrow');
    if (cell.dataset.field === sortField) {
      arrow.textContent = sortDir === 'asc' ? ' ▲' : ' ▼';
    } else {
      arrow.textContent = '';
    }
  });
}

function renderRow(book) {
  const row = document.createElement('div');
  row.className = 'table-row';
  row.dataset.bookId = book.id;

  for (const col of COLUMNS) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.field = col.field;

    if (col.field === 'title') {
      const a = document.createElement('a');
      a.className = 'title-link';
      a.href = `/book/${book.id}`;
      a.textContent = book.title;
      cell.appendChild(a);
    } else if (col.field === 'isbn') {
      const a = document.createElement('a');
      a.className = 'isbn-link';
      a.href = `/book/${book.id}`;
      a.textContent = book.isbn;
      cell.appendChild(a);
    } else {
      cell.textContent = book[col.field];
    }
    row.appendChild(cell);
  }

  // Клик по строке (кроме самой ссылки) — тоже переход на страницу
  row.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    location.href = `/book/${book.id}`;
  });

  return row;
}

function renderTable() {
  tableBody.innerHTML = '';
  const start = (currentPage - 1) * CONFIG.pageSize;
  const slice = filteredBooks.slice(start, start + CONFIG.pageSize);
  if (slice.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-row';
    empty.textContent = 'Ничего не найдено';
    tableBody.appendChild(empty);
  } else {
    for (const book of slice) tableBody.appendChild(renderRow(book));
  }
}

function renderPagination() {
  const total = filteredBooks.length;
  const totalPages = Math.max(1, Math.ceil(total / CONFIG.pageSize));
  const start = total === 0 ? 0 : (currentPage - 1) * CONFIG.pageSize + 1;
  const end   = Math.min(currentPage * CONFIG.pageSize, total);

  paginationInfo.textContent =
    total === 0 ? 'Нет результатов' : `Показаны результаты ${start}-${end}`;

  prevBtn.textContent = `< страница ${Math.max(1, currentPage - 1)}`;
  nextBtn.textContent = `> страница ${Math.min(totalPages, currentPage + 1)}`;
  prevBtn.disabled = currentPage <= 1;
  nextBtn.disabled = currentPage >= totalPages;
}

function render() {
  renderTable();
  renderPagination();
  updateSortIndicators();
}

// ============================================================
// Пагинация
// ============================================================
prevBtn.addEventListener('click', () => {
  if (currentPage > 1) { currentPage--; saveFilters(); render(); }
});

nextBtn.addEventListener('click', () => {
  const totalPages = Math.max(1, Math.ceil(filteredBooks.length / CONFIG.pageSize));
  if (currentPage < totalPages) { currentPage++; saveFilters(); render(); }
});

// ============================================================
// Старт
// ============================================================
fetch('/api/books')
  .then(r => r.json())
  .then(data => {
    allBooks = data;
    filteredBooks = [...allBooks];
    renderHeader();

    if (!restoreFilters()) {
      // Нет сохранённых фильтров — стартуем «с чистого листа»
      conditionsBox.appendChild(createConditionRow());
      render();
    }
  });