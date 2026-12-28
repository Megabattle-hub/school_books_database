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
        "rating_list": book["RatingList"],           # всегда актуальный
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


if __name__ == "__main__":
    app.run(debug=True)