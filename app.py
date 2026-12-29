import os
import random
import flask as fl
import db_interactions as db
import random_database as rd

app = fl.Flask(__name__)
ADMIN_TOKEN = os.environ.get("ADMIN_TOKEN", "admin123")


def _seed_if_empty():
    db.init_db()
    if db.get_all_books():
        return
    for b in rd.generate_books(n=1067, seed=67):
        try:
            bid = db.add_book(
                title=b["title"], author=b["author"], grade=b["grade"],
                subject=b["subject"], year=b["year"], pages=b["pages"],
                isbn=b["isbn"], image=b["image"], download=b["download"],
            )
            rng = random.Random(b["id"])
            for _ in range(rng.randint(0, 30)):
                db.rate_book(bid, rng.randint(1, 10))
        except Exception as e:
            print(f"skip {b['isbn']}: {e}")


_seed_if_empty()


def _require_admin() -> bool:
    return fl.request.headers.get("X-Admin-Token", "") == ADMIN_TOKEN


@app.route("/")
def index():
    return fl.send_file(os.path.join(app.root_path, "static", "index.html"))


@app.route("/book/<int:book_id>")
def book_page(book_id):
    return fl.send_file(os.path.join(app.root_path, "static", "book.html"))


@app.route("/admin")
def admin_page():
    return fl.send_file(os.path.join(app.root_path, "static", "admin.html"))


@app.route("/submit")
def submit_page():
    return fl.send_file(os.path.join(app.root_path, "static", "submit.html"))


@app.route("/review")
def review_page():
    return fl.send_file(os.path.join(app.root_path, "static", "review.html"))


@app.route("/api/books")
def api_books():
    return fl.jsonify(db.get_all_books())


@app.route("/api/books/<int:book_id>")
def api_book(book_id):
    b = db.get_book_by_id(book_id)
    if not b:
        return fl.jsonify({"error": "not found"}), 404
    user_token = fl.request.headers.get("X-User-Token")
    b["user_vote"] = db.get_user_vote(book_id, user_token)
    return fl.jsonify(b)


@app.route("/api/books/<int:book_id>/rate", methods=["POST"])
def api_rate(book_id):
    data = fl.request.get_json(silent=True) or {}
    score = data.get("score")
    if not isinstance(score, int) or not (1 <= score <= 10):
        return fl.jsonify({"error": "score must be int 1..10"}), 400

    user_token = fl.request.headers.get("X-User-Token") or None
    avg = db.rate_book(book_id, score, user_token=user_token)
    if avg is None:
        return fl.jsonify({"error": "not found"}), 404

    book = db.get_book_by_id(book_id)
    return fl.jsonify({
        "id": book_id,
        "rating": avg,
        "rating_list": book["RatingList"],
        "user_vote": db.get_user_vote(book_id, user_token),
    })


@app.route("/api/books", methods=["POST"])
def api_add():
    if not _require_admin():
        return fl.jsonify({"error": "unauthorized"}), 401
    d = fl.request.get_json(force=True)
    for k in ("title", "author", "grade", "subject", "year", "isbn"):
        if not d.get(k):
            return fl.jsonify({"error": f"missing {k}"}), 400
    try:
        bid = db.add_book(
            title=d["title"], author=d["author"], grade=int(d["grade"]),
            subject=d["subject"], year=int(d["year"]),
            pages=int(d.get("pages") or 0), isbn=str(d["isbn"]),
            image=d.get("image", ""), download=d.get("download", ""),
        )
        return fl.jsonify({"id": bid}), 201
    except Exception as e:
        return fl.jsonify({"error": str(e)}), 400


@app.route("/api/books/<int:book_id>", methods=["PUT", "PATCH"])
def api_edit(book_id):
    if not _require_admin():
        return fl.jsonify({"error": "unauthorized"}), 401
    d = fl.request.get_json(force=True)
    fields = {k: d[k] for k in
              ("title", "author", "grade", "subject", "year", "pages",
               "isbn", "image", "download") if k in d and d[k] is not None}
    if not db.edit_book_by_id(book_id, **fields):
        return fl.jsonify({"error": "not found / nothing to update"}), 404
    return fl.jsonify(db.get_book_by_id(book_id))


@app.route("/api/books/<int:book_id>", methods=["DELETE"])
def api_delete(book_id):
    if not _require_admin():
        return fl.jsonify({"error": "unauthorized"}), 401
    if not db.delete_book_by_id(book_id):
        return fl.jsonify({"error": "not found"}), 404
    return fl.jsonify({"deleted": book_id})


@app.route("/api/books/bulk", methods=["POST"])
def api_bulk_add():
    if not _require_admin():
        return fl.jsonify({"error": "unauthorized"}), 401
    data = fl.request.get_json(silent=True)
    if not isinstance(data, list):
        return fl.jsonify({"error": "expected array of books"}), 400
    if len(data) > 5000:
        return fl.jsonify({"error": "too many books in one request"}), 400
    return fl.jsonify(db.add_books_bulk(data))


@app.route("/api/books/bulk-delete", methods=["POST"])
def api_bulk_delete():
    if not _require_admin():
        return fl.jsonify({"error": "unauthorized"}), 401
    data = fl.request.get_json(silent=True) or {}
    ids = data.get("ids")
    if not isinstance(ids, list):
        return fl.jsonify({"error": "expected ids array"}), 400
    return fl.jsonify({"deleted": db.delete_books_bulk(ids)})


# ============================================================
# Proposals API
# ============================================================
@app.route("/api/proposals", methods=["POST"])
def api_proposal_submit():
    """Отправка учебника пользователем (без авторизации)."""
    d = fl.request.get_json(force=True, silent=True) or {}
    for k in ("title", "author", "grade", "subject", "year", "isbn"):
        if not d.get(k):
            return fl.jsonify({"error": f"Поле «{k}» обязательно"}), 400

    try:
        grade = int(d["grade"])
        if not (1 <= grade <= 11):
            return fl.jsonify({"error": "Класс должен быть числом от 1 до 11"}), 400
        year = int(d["year"])
        pages = int(d.get("pages") or 0)
    except (ValueError, TypeError):
        return fl.jsonify({"error": "Некорректное числовое поле"}), 400

    isbn = str(d["isbn"]).strip()
    if db.isbn_exists_in_books(isbn):
        return fl.jsonify({"error": "Учебник с таким ISBN уже есть в базе"}), 409
    if db.isbn_exists_in_proposals(isbn):
        return fl.jsonify({"error": "Учебник с таким ISBN уже отправлен на проверку"}), 409

    try:
        pid = db.add_proposal(
            title=str(d["title"]).strip(),
            author=str(d["author"]).strip(),
            grade=grade,
            subject=str(d["subject"]).strip(),
            year=year,
            isbn=isbn,
            pages=pages,
            image=str(d.get("image") or "").strip(),
            download=str(d.get("download") or "").strip(),
        )
        return fl.jsonify({"id": pid, "message": "Учебник отправлен на проверку"}), 201
    except Exception as e:
        return fl.jsonify({"error": str(e)}), 400


@app.route("/api/proposals", methods=["GET"])
def api_proposals_list():
    if not _require_admin():
        return fl.jsonify({"error": "unauthorized"}), 401
    return fl.jsonify(db.get_all_proposals())


@app.route("/api/proposals/<int:pid>", methods=["DELETE"])
def api_proposal_reject(pid):
    if not _require_admin():
        return fl.jsonify({"error": "unauthorized"}), 401
    if not db.delete_proposal(pid):
        return fl.jsonify({"error": "not found"}), 404
    return fl.jsonify({"deleted": pid})


@app.route("/api/proposals/<int:pid>/approve", methods=["POST"])
def api_proposal_approve(pid):
    if not _require_admin():
        return fl.jsonify({"error": "unauthorized"}), 401
    d = fl.request.get_json(silent=True) or {}
    override = {}
    for k in ("title", "author", "grade", "subject", "year",
              "pages", "isbn", "image", "download"):
        if k in d and d[k] is not None:
            override[k] = d[k]
    res = db.approve_proposal(pid, override_fields=override if override else None)
    if not res["ok"]:
        status = 404 if res["error"] == "proposal not found" else 400
        return fl.jsonify({"error": res["error"]}), status
    return fl.jsonify({"id": res["id"], "approved": pid})


@app.route("/api/proposals/bulk", methods=["POST"])
def api_proposals_bulk():
    if not _require_admin():
        return fl.jsonify({"error": "unauthorized"}), 401
    d = fl.request.get_json(silent=True) or {}
    action = d.get("action")
    ids = d.get("ids")
    if action not in ("approve", "reject") or not isinstance(ids, list):
        return fl.jsonify({"error": "expected action & ids"}), 400
    if action == "approve":
        return fl.jsonify(db.approve_proposals_bulk(ids))
    else:
        return fl.jsonify({"rejected": db.reject_proposals_bulk(ids)})


if __name__ == "__main__":
    app.run(debug=True)