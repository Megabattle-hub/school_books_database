"""Взаимодействие с общей SQLite БД school_books.db."""
import sqlite3
import json
import os

DB_PATH = os.path.join(os.path.dirname(__file__), "school_books.db")


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _connect() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS Books (
                ID INTEGER PRIMARY KEY AUTOINCREMENT,
                Title TEXT NOT NULL,
                Author TEXT NOT NULL,
                Grade INTEGER NOT NULL,
                Subject TEXT NOT NULL,
                Year INTEGER NOT NULL,
                PageCount INTEGER,
                ISBN TEXT NOT NULL UNIQUE,
                RatingList TEXT DEFAULT '[0,0,0,0,0,0,0,0,0,0]',
                Image TEXT DEFAULT '',
                Download TEXT DEFAULT ''
            );
        """)
        # Голоса конкретных пользователей (по токену). UNIQUE → одна оценка на книгу/юзера.
        conn.execute("""
            CREATE TABLE IF NOT EXISTS Votes (
                ID INTEGER PRIMARY KEY AUTOINCREMENT,
                BookID INTEGER NOT NULL,
                UserToken TEXT NOT NULL,
                Score INTEGER NOT NULL,
                UNIQUE(BookID, UserToken)
            );
        """)
        conn.commit()


# ---------- RatingList helpers ----------
def _parse_rating_list(text) -> list[int]:
    if not text:
        return [0] * 10
    try:
        data = json.loads(text)
        if isinstance(data, list) and len(data) == 10 and all(isinstance(x, int) for x in data):
            return data
    except (json.JSONDecodeError, ValueError):
        pass
    return [0] * 10


def _serialize_rating_list(lst: list[int]) -> str:
    return json.dumps(lst)


def _avg_rating(lst: list[int]) -> float:
    total = sum(lst)
    if total == 0:
        return 0.0
    return round(sum((i + 1) * c for i, c in enumerate(lst)) / total, 1)


def _row_to_dict(row: sqlite3.Row) -> dict:
    rl = _parse_rating_list(row["RatingList"])
    return {
        "id": row["ID"],
        "title": row["Title"],
        "author": row["Author"],
        "grade": row["Grade"],
        "subject": row["Subject"],
        "year": row["Year"],
        "pages": row["PageCount"] or 0,
        "isbn": row["ISBN"],
        "RatingList": rl,
        "rating_list": rl,          # алиас для JS (snake_case)
        "rating": _avg_rating(rl),
        "image": row["Image"] or "",
        "download": row["Download"] or "",
    }


# ---------- CRUD ----------
def get_all_books() -> list[dict]:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM Books ORDER BY ID").fetchall()
    return [_row_to_dict(r) for r in rows]


def get_book_by_id(book_id: int) -> dict | None:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM Books WHERE ID = ?", (book_id,)).fetchone()
    return _row_to_dict(row) if row else None


def add_book(*, title, author, grade, subject, year, isbn,
             pages: int = 0, image: str = "", download: str = "") -> int:
    with _connect() as conn:
        cur = conn.execute(
            """INSERT INTO Books
               (Title, Author, Grade, Subject, Year, PageCount, ISBN,
                RatingList, Image, Download)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (title, author, int(grade), subject, int(year),
             int(pages) if pages else None, str(isbn),
             "[0,0,0,0,0,0,0,0,0,0]", image, download),
        )
        conn.commit()
        return cur.lastrowid


def delete_book_by_id(book_id: int) -> bool:
    with _connect() as conn:
        cur = conn.execute("DELETE FROM Books WHERE ID = ?", (book_id,))
        conn.execute("DELETE FROM Votes WHERE BookID = ?", (book_id,))
        conn.commit()
        return cur.rowcount > 0


def edit_book_by_id(book_id: int, **fields) -> bool:
    allowed = {
        "title": "Title", "author": "Author", "grade": "Grade",
        "subject": "Subject", "year": "Year", "pages": "PageCount",
        "isbn": "ISBN", "image": "Image", "download": "Download",
    }
    updates, values = [], []
    for key, val in fields.items():
        if key in allowed and val is not None:
            updates.append(f"{allowed[key]} = ?")
            values.append(val)
    if not updates:
        return False
    values.append(book_id)
    sql = f"UPDATE Books SET {', '.join(updates)} WHERE ID = ?"
    with _connect() as conn:
        cur = conn.execute(sql, values)
        conn.commit()
        return cur.rowcount > 0


def rate_book(book_id: int, score: int, user_token: str | None = None) -> float | None:
    """Ставит оценку книге.

    Если передан user_token — у пользователя учитывается ТОЛЬКО одна оценка:
      • первый голос — добавляется,
      • повторный — заменяет предыдущий (счётчик старой оценки уменьшается).
    Если user_token не передан (legacy/seed) — просто инкремент (как раньше).
    """
    if not isinstance(score, int) or not (1 <= score <= 10):
        raise ValueError("score must be int in 1..10")

    with _connect() as conn:
        row = conn.execute("SELECT RatingList FROM Books WHERE ID = ?", (book_id,)).fetchone()
        if not row:
            return None

        lst = _parse_rating_list(row["RatingList"])

        if user_token:
            existing = conn.execute(
                "SELECT Score FROM Votes WHERE BookID = ? AND UserToken = ?",
                (book_id, user_token),
            ).fetchone()
            if existing:
                old_score = existing["Score"]
                if old_score != score:
                    lst[old_score - 1] -= 1
                    lst[score - 1] += 1
                    conn.execute(
                        "UPDATE Votes SET Score = ? WHERE BookID = ? AND UserToken = ?",
                        (score, book_id, user_token),
                    )
                # если old == new — ничего не меняем
            else:
                conn.execute(
                    "INSERT INTO Votes (BookID, UserToken, Score) VALUES (?, ?, ?)",
                    (book_id, user_token, score),
                )
                lst[score - 1] += 1
        else:
            # legacy-путь (сидирование) — без учёта пользователя
            lst[score - 1] += 1

        conn.execute(
            "UPDATE Books SET RatingList = ? WHERE ID = ?",
            (_serialize_rating_list(lst), book_id),
        )
        conn.commit()
        return _avg_rating(lst)


def get_user_vote(book_id: int, user_token: str | None) -> int | None:
    """Возвращает оценку конкретного пользователя (или None)."""
    if not user_token:
        return None
    with _connect() as conn:
        row = conn.execute(
            "SELECT Score FROM Votes WHERE BookID = ? AND UserToken = ?",
            (book_id, user_token),
        ).fetchone()
    return row["Score"] if row else None