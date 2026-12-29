// ============================================================
// Логика страницы отправки учебника на проверку
// ============================================================
const FORM_FIELDS = ['title', 'author', 'grade', 'subject', 'year',
  'pages', 'isbn', 'image', 'download'];
const REQUIRED_FIELDS = ['title', 'author', 'grade', 'subject', 'year', 'isbn'];

const els = {
  form: document.getElementById('submit-form'),
  error: document.getElementById('submit-error'),
  success: document.getElementById('submit-success'),
  panelToggle: document.getElementById('panel-toggle'),
};

if (els.panelToggle) {
  els.panelToggle.addEventListener('click', () => {
    const open = document.body.classList.toggle('panel-open');
    els.panelToggle.textContent = open ? '<' : '>';
  });
}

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

els.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.error.textContent = '';

  const obj = collectForm(els.form);
  const err = validateForm(obj);
  if (err) { els.error.textContent = err; return; }

  const btn = els.form.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const res = await fetch('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toPayload(obj)),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      els.error.textContent = data.error || ('HTTP ' + res.status);
      return;
    }
    els.form.hidden = true;
    els.success.hidden = false;
  } catch (ex) {
    els.error.textContent = 'Ошибка: ' + ex.message;
  } finally {
    btn.disabled = false;
  }
});