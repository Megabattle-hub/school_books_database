// ============================================================
// Страница одного учебника: /book/<id>
// ============================================================
const bookId = Number(location.pathname.replace(/\/+$/, '').split('/').pop());
const root = document.getElementById('book-root');

// --- Токен пользователя (для «одна оценка на пользователя») ---
const USER_TOKEN_KEY = 'user_token';
function getUserToken() {
  let t = null;
  try { t = localStorage.getItem(USER_TOKEN_KEY); } catch {}
  if (!t) {
    t = (window.crypto && crypto.randomUUID && crypto.randomUUID()) ||
        ('u-' + Date.now() + '-' + Math.random().toString(36).slice(2));
    try { localStorage.setItem(USER_TOKEN_KEY, t); } catch {}
  }
  return t;
}
const userToken = getUserToken();

// --- Левая панель ---
const panelToggle = document.getElementById('panel-toggle');
if (panelToggle) {
  panelToggle.addEventListener('click', () => {
    const open = document.body.classList.toggle('panel-open');
    panelToggle.textContent = open ? '<' : '>';
  });
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function placeholderCover(title) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320">` +
    `<rect width="100%" height="100%" fill="#ececec"/>` +
    `<text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" ` +
    `font-family="Arial" font-size="14" fill="#999">${esc(title)}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function renderHistogram(list) {
  const max = Math.max(1, ...list);
  return '<div class="histogram">' + list.map((c, i) => {
    const pct = Math.round((c / max) * 100);
    return `<div class="hist-row">
      <span class="hist-label">${i + 1}</span>
      <span class="hist-bar"><span class="hist-fill" style="width:${pct}%"></span></span>
      <span class="hist-count">${c}</span>
    </div>`;
  }).join('') + '</div>';
}

function render(book) {
  const list = Array.isArray(book.rating_list) ? book.rating_list : Array(10).fill(0);
  const totalVotes = list.reduce((a, b) => a + b, 0);
  const userVote = Number(book.user_vote) || 0;

  root.innerHTML = `
    <div class="book-cover">
      <img id="cover-img" src="${esc(book.image || placeholderCover(book.title))}" alt="${esc(book.title)}">
    </div>
    <div class="book-info">
      <h1>${esc(book.title)}</h1>
      <p class="book-author">${esc(book.author)}</p>

      <dl class="book-meta">
        <dt>Предмет</dt><dd>${esc(book.subject)}</dd>
        <dt>Класс</dt><dd>${esc(book.grade)}</dd>
        <dt>Год издания</dt><dd>${esc(book.year)}</dd>
        <dt>Страниц</dt><dd>${esc(book.pages)}</dd>
        <dt>ISBN</dt><dd>${esc(book.isbn)}</dd>
      </dl>

      <div class="book-actions">
        ${book.download
          ? `<a class="download-btn" href="${esc(book.download)}" target="_blank" rel="noopener">Скачать</a>`
          : `<span class="download-disabled">Ссылка на скачивание не указана</span>`}
      </div>

      <section class="book-rating">
        <div class="rating-value">${Number(book.rating || 0).toFixed(1)}
          <span class="rating-max">/ 10</span></div>
        <div class="rating-votes">голосов: ${totalVotes}</div>

        <h3>Оценить учебник</h3>
        <div class="vote-buttons">
          ${Array.from({ length: 10 }, (_, i) => {
            const s = i + 1;
            const cls = s === userVote ? 'vote-btn selected' : 'vote-btn';
            return `<button type="button" class="${cls}" data-score="${s}">${s}</button>`;
          }).join('')}
        </div>
        ${userVote
          ? `<div class="vote-hint">Ваша оценка: ${userVote} (можно изменить)</div>`
          : `<div class="vote-hint">Вы ещё не голосовали</div>`}

        <h4>Распределение оценок</h4>
        ${renderHistogram(list)}
      </section>
    </div>
  `;

  const img = document.getElementById('cover-img');
  img.addEventListener('error', () => { img.src = placeholderCover(book.title); }, { once: true });

  root.querySelectorAll('.vote-btn').forEach(btn => {
    btn.addEventListener('click', () => rate(book, Number(btn.dataset.score)));
  });
}

async function rate(book, score) {
  const buttons = root.querySelectorAll('.vote-btn');
  buttons.forEach(b => b.disabled = true);
  try {
    const res = await fetch(`/api/books/${book.id}/rate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Token': userToken,
      },
      body: JSON.stringify({ score }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();   // { id, rating, rating_list, user_vote }

    book.rating = data.rating;
    if (Array.isArray(data.rating_list)) book.rating_list = data.rating_list;
    book.user_vote = data.user_vote;

    render(book);
  } catch (e) {
    alert('Не удалось поставить оценку: ' + e.message);
    buttons.forEach(b => b.disabled = false);
  }
}

fetch(`/api/books/${bookId}`, { headers: { 'X-User-Token': userToken } })
  .then(r => { if (!r.ok) throw new Error('not found'); return r.json(); })
  .then(book => {
    document.title = `${book.title} — школьные учебники`;
    render(book);
  })
  .catch(() => {
    root.innerHTML =
      '<div class="book-loading">Учебник не найден. <a href="/">На главную</a></div>';
  });