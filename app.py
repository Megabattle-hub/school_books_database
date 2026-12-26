import os
import flask as fl
import random_database as rd

app = fl.Flask(__name__)

# Тестовые данные. Поля совпадают со схемой SQLite из main.cpp (кроме ID).
BOOKS = rd.generate_books(n=1067, seed=67) or [
    {"id": 1,  "title": "Алгебра",          "author": "Иванов И.И.",     "grade": 7,  "subject": "Математика",     "year": 2007, "pages": 200, "isbn": "978-5-09-000001-1", "rating": 8.5},
    {"id": 2,  "title": "Алгебра",          "author": "Петров П.П.",     "grade": 8,  "subject": "Математика",     "year": 2008, "pages": 250, "isbn": "978-5-09-000002-2", "rating": 7.2},
    {"id": 3,  "title": "Геометрия",        "author": "Сидоров С.С.",    "grade": 9,  "subject": "Математика",     "year": 2009, "pages": 300, "isbn": "978-5-09-000003-3", "rating": 9.1},
    {"id": 4,  "title": "Физика",           "author": "Смирнов А.А.",    "grade": 10, "subject": "Физика",         "year": 2010, "pages": 320, "isbn": "978-5-09-000004-4", "rating": 8.0},
    {"id": 5,  "title": "Химия",            "author": "Кузнецов К.К.",   "grade": 11, "subject": "Химия",          "year": 2011, "pages": 280, "isbn": "978-5-09-000005-5", "rating": 7.5},
    {"id": 6,  "title": "Русский язык",     "author": "Орлов О.О.",      "grade": 5,  "subject": "Русский язык",   "year": 2012, "pages": 180, "isbn": "978-5-09-000006-6", "rating": 8.2},
    {"id": 7,  "title": "Литература",       "author": "Толстой Л.Н.",    "grade": 6,  "subject": "Литература",     "year": 2013, "pages": 220, "isbn": "978-5-09-000007-7", "rating": 9.0},
    {"id": 8,  "title": "История",          "author": "Карамзин Н.М.",   "grade": 7,  "subject": "История",        "year": 2014, "pages": 350, "isbn": "978-5-09-000008-8", "rating": 8.8},
    {"id": 9,  "title": "Биология",         "author": "Дарвин Ч.",       "grade": 8,  "subject": "Биология",       "year": 2015, "pages": 260, "isbn": "978-5-09-000009-9", "rating": 7.9},
    {"id": 10, "title": "География",        "author": "Пржевальский Н.", "grade": 9,  "subject": "География",      "year": 2016, "pages": 240, "isbn": "978-5-09-000010-0", "rating": 8.1},
    {"id": 11, "title": "Английский язык",  "author": "Смит Дж.",        "grade": 5,  "subject": "Английский язык","year": 2017, "pages": 300, "isbn": "978-5-09-000011-1", "rating": 8.3},
    {"id": 12, "title": "Немецкий язык",    "author": "Мюллер Г.",       "grade": 6,  "subject": "Немецкий язык",  "year": 2018, "pages": 290, "isbn": "978-5-09-000012-2", "rating": 7.4},
    {"id": 13, "title": "Информатика",      "author": "Гейтс Б.",        "grade": 9,  "subject": "Информатика",    "year": 2005, "pages": 200, "isbn": "978-5-09-000013-3", "rating": 9.5},
    {"id": 14, "title": "Технология",       "author": "Делай Сам",       "grade": 5,  "subject": "Технология",     "year": 2019, "pages": 150, "isbn": "978-5-09-000014-4", "rating": 7.0},
    {"id": 15, "title": "ОБЖ",              "author": "Спасатель С.",    "grade": 8,  "subject": "ОБЖ",            "year": 2020, "pages": 170, "isbn": "978-5-09-000015-5", "rating": 6.8},
    {"id": 16, "title": "Музыка",           "author": "Моцарт В.А.",     "grade": 7,  "subject": "Музыка",         "year": 2006, "pages": 190, "isbn": "978-5-09-000016-6", "rating": 8.6},
    {"id": 17, "title": "ИЗО",              "author": "Репин И.Е.",      "grade": 6,  "subject": "ИЗО",            "year": 2007, "pages": 160, "isbn": "978-5-09-000017-7", "rating": 8.4},
    {"id": 18, "title": "Физкультура",      "author": "Здоровяк З.З.",   "grade": 5,  "subject": "Физкультура",    "year": 2008, "pages": 140, "isbn": "978-5-09-000018-8", "rating": 7.7},
    {"id": 19, "title": "Астрономия",       "author": "Гагарин Ю.А.",    "grade": 10, "subject": "Астрономия",     "year": 2009, "pages": 230, "isbn": "978-5-09-000019-9", "rating": 9.2},
    {"id": 20, "title": "Обществознание",   "author": "Соловьёв В.С.",   "grade": 11, "subject": "Обществознание", "year": 2010, "pages": 270, "isbn": "978-5-09-000020-0", "rating": 7.8},
    {"id": 21, "title": "Экономика",        "author": "Смит А.",         "grade": 10, "subject": "Экономика",      "year": 2011, "pages": 310, "isbn": "978-5-09-000021-1", "rating": 8.7},
    {"id": 22, "title": "Право",            "author": "Конституция",     "grade": 11, "subject": "Право",          "year": 2012, "pages": 350, "isbn": "978-5-09-000022-2", "rating": 8.9},
    {"id": 23, "title": "Экология",         "author": "Природа",         "grade": 8,  "subject": "Экология",       "year": 2013, "pages": 200, "isbn": "978-5-09-000023-3", "rating": 8.0},
    {"id": 24, "title": "Черчение",         "author": "Чертилкин Ч.",    "grade": 9,  "subject": "Черчение",       "year": 2014, "pages": 180, "isbn": "978-5-09-000024-4", "rating": 7.6},
    {"id": 25, "title": "Робототехника",    "author": "Роботов Р.",      "grade": 10, "subject": "Информатика",    "year": 2021, "pages": 250, "isbn": "978-5-09-000025-5", "rating": 9.3},
]


@app.route("/")
def index():
    return fl.send_file(os.path.join(app.root_path, "static", "index.html"))


@app.route("/api/books")
def api_books():
    return fl.jsonify(BOOKS)


if __name__ == "__main__":
    app.run(debug=True)