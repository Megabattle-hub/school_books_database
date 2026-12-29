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
        conn.execute("""
            CREATE TABLE IF NOT EXISTS Votes (
                ID INTEGER PRIMARY KEY AUTOINCREMENT,
                BookID INTEGER NOT NULL,
                UserToken TEXT NOT NULL,
                Score INTEGER NOT NULL,
                UNIQUE(BookID, UserToken)
            );
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS Proposals (
                ID INTEGER PRIMARY KEY AUTOINCREMENT,
                Title TEXT NOT NULL,
                Author TEXT NOT NULL,
                Grade INTEGER NOT NULL,
                Subject TEXT NOT NULL,
                Year INTEGER NOT NULL,
                PageCount INTEGER,
                ISBN TEXT NOT NULL,
                Image TEXT DEFAULT '',
                Download TEXT DEFAULT '',
                CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP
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
        "rating_list": rl,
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
            else:
                conn.execute(
                    "INSERT INTO Votes (BookID, UserToken, Score) VALUES (?, ?, ?)",
                    (book_id, user_token, score),
                )
                lst[score - 1] += 1
        else:
            lst[score - 1] += 1

        conn.execute(
            "UPDATE Books SET RatingList = ? WHERE ID = ?",
            (_serialize_rating_list(lst), book_id),
        )
        conn.commit()
        return _avg_rating(lst)


def get_user_vote(book_id: int, user_token: str | None) -> int | None:
    if not user_token:
        return None
    with _connect() as conn:
        row = conn.execute(
            "SELECT Score FROM Votes WHERE BookID = ? AND UserToken = ?",
            (book_id, user_token),
        ).fetchone()
    return row["Score"] if row else None


def add_books_bulk(books: list[dict]) -> dict:
    added = 0
    skipped = []
    errors = []
    with _connect() as conn:
        for i, d in enumerate(books):
            try:
                if not isinstance(d, dict):
                    raise ValueError("not an object")
                for k in ("title", "author", "grade", "subject", "year", "isbn"):
                    if not d.get(k):
                        raise ValueError(f"missing {k}")
                conn.execute(
                    """INSERT INTO Books
                       (Title, Author, Grade, Subject, Year, PageCount, ISBN,
                        RatingList, Image, Download)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (d["title"], d["author"], int(d["grade"]),
                     d["subject"], int(d["year"]),
                     int(d.get("pages") or 0), str(d["isbn"]),
                     "[0,0,0,0,0,0,0,0,0,0]",
                     d.get("image", ""), d.get("download", "")),
                )
                added += 1
            except sqlite3.IntegrityError:
                skipped.append({"index": i, "isbn": d.get("isbn"), "reason": "duplicate isbn"})
            except Exception as e:
                errors.append({"index": i, "isbn": d.get("isbn"), "error": str(e)})
        conn.commit()
    return {"added": added, "skipped": skipped, "errors": errors}


def delete_books_bulk(ids: list) -> int:
    deleted = 0
    with _connect() as conn:
        for bid in ids:
            try:
                bid_int = int(bid)
            except (ValueError, TypeError):
                continue
            cur = conn.execute("DELETE FROM Books WHERE ID = ?", (bid_int,))
            conn.execute("DELETE FROM Votes WHERE BookID = ?", (bid_int,))
            deleted += cur.rowcount
        conn.commit()
    return deleted


# ============================================================
# Proposals (предложения пользователей)
# ============================================================
def _proposal_row_to_dict(row: sqlite3.Row) -> dict:
    return {
        "id": row["ID"],
        "title": row["Title"],
        "author": row["Author"],
        "grade": row["Grade"],
        "subject": row["Subject"],
        "year": row["Year"],
        "pages": row["PageCount"] or 0,
        "isbn": row["ISBN"],
        "image": row["Image"] or "",
        "download": row["Download"] or "",
        "created_at": row["CreatedAt"],
    }


def get_all_proposals() -> list[dict]:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM Proposals ORDER BY ID DESC").fetchall()
    return [_proposal_row_to_dict(r) for r in rows]


def get_proposal_by_id(pid: int) -> dict | None:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM Proposals WHERE ID = ?", (pid,)).fetchone()
    return _proposal_row_to_dict(row) if row else None


def isbn_exists_in_books(isbn: str) -> bool:
    with _connect() as conn:
        row = conn.execute("SELECT 1 FROM Books WHERE ISBN = ?", (str(isbn),)).fetchone()
    return row is not None


def isbn_exists_in_proposals(isbn: str) -> bool:
    with _connect() as conn:
        row = conn.execute("SELECT 1 FROM Proposals WHERE ISBN = ?", (str(isbn),)).fetchone()
    return row is not None


def add_proposal(*, title, author, grade, subject, year, isbn,
                 pages: int = 0, image: str = "", download: str = "") -> int:
    with _connect() as conn:
        cur = conn.execute(
            """INSERT INTO Proposals
               (Title, Author, Grade, Subject, Year, PageCount, ISBN, Image, Download)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (title, author, int(grade), subject, int(year),
             int(pages) if pages else None, str(isbn), image, download),
        )
        conn.commit()
        return cur.lastrowid


def delete_proposal(pid: int) -> bool:
    with _connect() as conn:
        cur = conn.execute("DELETE FROM Proposals WHERE ID = ?", (pid,))
        conn.commit()
        return cur.rowcount > 0


def approve_proposal(pid: int, override_fields: dict | None = None) -> dict:
    """Одобрить предложение: перенести в Books, удалить из Proposals."""
    prop = get_proposal_by_id(pid)
    if not prop:
        return {"ok": False, "error": "proposal not found"}

    data = dict(prop)
    if override_fields:
        for k in ("title", "author", "grade", "subject", "year",
                  "pages", "isbn", "image", "download"):
            if k in override_fields and override_fields[k] is not None:
                data[k] = override_fields[k]

    for k in ("title", "author", "grade", "subject", "year", "isbn"):
        if not data.get(k):
            return {"ok": False, "error": f"missing {k}"}

    try:
        grade = int(data["grade"])
        if not (1 <= grade <= 11):
            return {"ok": False, "error": "grade must be 1..11"}
        year = int(data["year"])
        pages = int(data.get("pages") or 0)
    except (ValueError, TypeError):
        return {"ok": False, "error": "invalid numeric field"}

    isbn = str(data["isbn"]).strip()
    if isbn_exists_in_books(isbn):
        return {"ok": False, "error": "ISBN already exists in books"}

    try:
        bid = add_book(
            title=str(data["title"]).strip(),
            author=str(data["author"]).strip(),
            grade=grade,
            subject=str(data["subject"]).strip(),
            year=year,
            pages=pages,
            isbn=isbn,
            image=str(data.get("image") or ""),
            download=str(data.get("download") or ""),
        )
    except Exception as e:
        return {"ok": False, "error": str(e)}

    delete_proposal(pid)
    return {"ok": True, "id": bid}


def approve_proposals_bulk(ids: list) -> dict:
    approved, errors = [], []
    for pid in ids:
        try:
            pid_int = int(pid)
        except (ValueError, TypeError):
            continue
        res = approve_proposal(pid_int)
        if res["ok"]:
            approved.append({"proposal_id": pid_int, "book_id": res["id"]})
        else:
            errors.append({"proposal_id": pid_int, "error": res["error"]})
    return {"approved": approved, "errors": errors}


def reject_proposals_bulk(ids: list) -> int:
    deleted = 0
    for pid in ids:
        try:
            if delete_proposal(int(pid)):
                deleted += 1
        except (ValueError, TypeError):
            continue
    return deleted