#include <iostream>
#include <limits>
#include <sstream>
#include <vector>
#include <string>
#include "sqlite3.h"
#include <windows.h>

// функция для безопасного чтения целых чисел с валидацией
int getValidatedInt(const std::string& prompt, int minVal = 1, int maxVal = 1000000) {
    int value;
    while (true) {
        std::cout << prompt;
        if (std::cin >> value && value >= minVal && value <= maxVal) {
            std::cin.ignore(std::numeric_limits<std::streamsize>::max(), '\n');
            return value;
        }
        std::cout << "Ошибка! Введите целое число от " << minVal << " до " << maxVal << ".\n";
        std::cin.clear();
        std::cin.ignore(std::numeric_limits<std::streamsize>::max(), '\n');
    }
}

//чтения непустых строк
std::string getValidatedString(const std::string& prompt) {
    std::string input;
    while (true) {
        std::cout << prompt;
        std::getline(std::cin, input);
        if (!input.empty() && input.find_first_not_of(" \t\r\n") != std::string::npos) {
            return input;
        }
        std::cout << "Ошибка! Поле не может быть пустым.\n";
    }
}

// ---------- Хелперы для RatingList ----------
std::vector<int> parseRatingList(const std::string& text) {
    std::vector<int> result(10, 0);
    size_t start = text.find('[');
    size_t end   = text.find(']');
    if (start == std::string::npos || end == std::string::npos) return result;
    std::string inner = text.substr(start + 1, end - start - 1);
    std::stringstream ss(inner);
    std::string token;
    int idx = 0;
    while (std::getline(ss, token, ',') && idx < 10) {
        try { result[idx] = std::stoi(token); }
        catch (...) { result[idx] = 0; }
        ++idx;
    }
    return result;
}

std::string serializeRatingList(const std::vector<int>& lst) {
    std::stringstream ss;
    ss << "[";
    for (size_t i = 0; i < lst.size(); ++i) {
        if (i) ss << ",";
        ss << lst[i];
    }
    ss << "]";
    return ss.str();
}

double averageRating(const std::vector<int>& lst) {
    long long sum = 0, cnt = 0;
    for (size_t i = 0; i < lst.size(); ++i) {
        sum += static_cast<long long>(i + 1) * lst[i];
        cnt += lst[i];
    }
    return cnt == 0 ? 0.0 : static_cast<double>(sum) / cnt;
}

// ---------- Создание таблицы ----------
void createTable(sqlite3* db) {
    const char* sql =
        "CREATE TABLE IF NOT EXISTS Books ("
        "ID INTEGER PRIMARY KEY AUTOINCREMENT,"
        "Title TEXT NOT NULL,"
        "Author TEXT NOT NULL,"
        "Grade INTEGER NOT NULL,"
        "Subject TEXT NOT NULL,"
        "Year INTEGER NOT NULL,"
        "PageCount INTEGER,"
        "ISBN TEXT NOT NULL UNIQUE,"
        "RatingList TEXT DEFAULT '[0,0,0,0,0,0,0,0,0,0]',"
        "Image TEXT DEFAULT '',"
        "Download TEXT DEFAULT ''"
        ");";
    char* errMsg = nullptr;
    if (sqlite3_exec(db, sql, nullptr, nullptr, &errMsg) != SQLITE_OK) {
        std::cerr << "Ошибка создания таблицы: " << errMsg << "\n";
        sqlite3_free(errMsg);
    }
}

// ---------- Добавить учебник ----------
void addBook(sqlite3* db) {
    std::string title   = getValidatedString("Введите название учебника: ");
    std::string author  = getValidatedString("Введите автора учебника: ");
    int grade           = getValidatedInt("Введите класс (от 1 до 11): ", 1, 11);
    std::string subject = getValidatedString("Введите предмет: ");
    int year            = getValidatedInt("Введите год издания: ", 1900, 2100);
    int pages           = getValidatedInt("Введите количество страниц (0 если неизвестно): ", 0, 10000);
    std::string isbn    = getValidatedString("Введите ISBN (уникальный): ");
    std::string image   = getValidatedString("Ссылка на изображение: ");
    std::string download= getValidatedString("Ссылка на скачивание: ");

    const char* sql =
        "INSERT INTO Books (Title, Author, Grade, Subject, Year, PageCount, ISBN, RatingList, Image, Download) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";
    sqlite3_stmt* stmt = nullptr;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK) {
        std::cerr << "Ошибка подготовки запроса: " << sqlite3_errmsg(db) << "\n";
        return;
    }
    sqlite3_bind_text(stmt, 1, title.c_str(),    -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, author.c_str(),   -1, SQLITE_TRANSIENT);
    sqlite3_bind_int (stmt, 3, grade);
    sqlite3_bind_text(stmt, 4, subject.c_str(),  -1, SQLITE_TRANSIENT);
    sqlite3_bind_int (stmt, 5, year);
    if (pages > 0) sqlite3_bind_int(stmt, 6, pages);
    else           sqlite3_bind_null(stmt, 6);
    sqlite3_bind_text(stmt, 7, isbn.c_str(),     -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 8, "[0,0,0,0,0,0,0,0,0,0]", -1, SQLITE_STATIC);
    sqlite3_bind_text(stmt, 9, image.c_str(),    -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt,10, download.c_str(), -1, SQLITE_TRANSIENT);

    if (sqlite3_step(stmt) != SQLITE_DONE)
        std::cerr << "Ошибка добавления: " << sqlite3_errmsg(db) << "\n";
    else
        std::cout << "Учебник успешно добавлен!\n";
    sqlite3_finalize(stmt);
}

// ---------- Оценить учебник (добавляет +1 к оценке score) ----------
void rateBook(sqlite3* db) {
    int id    = getValidatedInt("Введите ID учебника: ", 1);
    int score = getValidatedInt("Введите оценку (1-10): ", 1, 10);

    sqlite3_stmt* stmt = nullptr;
    sqlite3_prepare_v2(db, "SELECT RatingList FROM Books WHERE ID = ?;", -1, &stmt, nullptr);
    sqlite3_bind_int(stmt, 1, id);
    if (sqlite3_step(stmt) != SQLITE_ROW) {
        std::cout << "Учебник с ID " << id << " не найден.\n";
        sqlite3_finalize(stmt);
        return;
    }
    const unsigned char* t = sqlite3_column_text(stmt, 0);
    std::string text = t ? reinterpret_cast<const char*>(t) : "[0,0,0,0,0,0,0,0,0,0]";
    sqlite3_finalize(stmt);

    auto lst = parseRatingList(text);
    lst[score - 1] += 1;
    std::string newText = serializeRatingList(lst);

    sqlite3_prepare_v2(db, "UPDATE Books SET RatingList = ? WHERE ID = ?;", -1, &stmt, nullptr);
    sqlite3_bind_text(stmt, 1, newText.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int (stmt, 2, id);
    if (sqlite3_step(stmt) != SQLITE_DONE)
        std::cerr << "Ошибка обновления: " << sqlite3_errmsg(db) << "\n";
    else
        std::cout << "Оценка " << score << " добавлена. Средний рейтинг: "
                  << averageRating(lst) << "\n";
    sqlite3_finalize(stmt);
}

// ---------- Редактировать учебник по ID (только указанные поля) ----------
void editBookByID(sqlite3* db) {
    int id = getValidatedInt("Введите ID учебника для редактирования: ", 1);

    // проверка существования
    {
        sqlite3_stmt* s = nullptr;
        sqlite3_prepare_v2(db, "SELECT 1 FROM Books WHERE ID = ?;", -1, &s, nullptr);
        sqlite3_bind_int(s, 1, id);
        bool exists = (sqlite3_step(s) == SQLITE_ROW);
        sqlite3_finalize(s);
        if (!exists) { std::cout << "Учебник не найден.\n"; return; }
    }

    std::cin.ignore(std::numeric_limits<std::streamsize>::max(), '\n');
    std::cout << "Оставьте поле пустым, чтобы НЕ менять его.\n";

    struct Change { std::string col; std::string val; bool isInt; };
    std::vector<Change> changes;
    std::string input;

    auto ask = [&](const std::string& prompt, const std::string& col, bool isInt) {
        std::cout << prompt; std::getline(std::cin, input);
        if (!input.empty()) changes.push_back({col, input, isInt});
    };
    ask("Название: ", "Title", false);
    ask("Автор: ",    "Author", false);
    ask("Класс (1-11): ", "Grade", true);
    ask("Предмет: ",  "Subject", false);
    ask("Год: ",      "Year", true);
    ask("Страниц: ",  "PageCount", true);
    ask("ISBN: ",     "ISBN", false);
    ask("Картинка: ", "Image", false);
    ask("Скачивание: ", "Download", false);

    if (changes.empty()) { std::cout << "Изменений нет.\n"; return; }

    std::string sql = "UPDATE Books SET ";
    for (size_t i = 0; i < changes.size(); ++i) {
        if (i) sql += ", ";
        sql += changes[i].col + " = ?";
    }
    sql += " WHERE ID = ?;";

    sqlite3_stmt* stmt = nullptr;
    if (sqlite3_prepare_v2(db, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) {
        std::cerr << "Ошибка подготовки: " << sqlite3_errmsg(db) << "\n";
        return;
    }
    for (size_t i = 0; i < changes.size(); ++i) {
        if (changes[i].isInt)
            sqlite3_bind_int(stmt, i + 1, std::stoi(changes[i].val));
        else
            sqlite3_bind_text(stmt, i + 1, changes[i].val.c_str(), -1, SQLITE_TRANSIENT);
    }
    sqlite3_bind_int(stmt, changes.size() + 1, id);
    if (sqlite3_step(stmt) != SQLITE_DONE)
        std::cerr << "Ошибка: " << sqlite3_errmsg(db) << "\n";
    else
        std::cout << "Учебник обновлён.\n";
    sqlite3_finalize(stmt);
}

// ---------- Удалить по ID ----------
void deleteBookByID(sqlite3* db) {
    int id = getValidatedInt("Введите ID для удаления: ", 1);
    sqlite3_stmt* stmt = nullptr;
    sqlite3_prepare_v2(db, "DELETE FROM Books WHERE ID = ?;", -1, &stmt, nullptr);
    sqlite3_bind_int(stmt, 1, id);
    if (sqlite3_step(stmt) != SQLITE_DONE)
        std::cerr << "Ошибка: " << sqlite3_errmsg(db) << "\n";
    else if (sqlite3_changes(db) > 0)
        std::cout << "Удалён учебник ID " << id << "\n";
    else
        std::cout << "Не найден.\n";
    sqlite3_finalize(stmt);
}

// ---------- Показать всё (с вычислением среднего рейтинга) ----------
void showAllBooks(sqlite3* db) {
    sqlite3_stmt* stmt = nullptr;
    sqlite3_prepare_v2(db,
        "SELECT ID, Title, Author, Grade, Subject, Year, PageCount, ISBN, RatingList, Image, Download FROM Books;",
        -1, &stmt, nullptr);
    bool found = false;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        found = true;
        const unsigned char* rl = sqlite3_column_text(stmt, 8);
        std::string ratingText = rl ? reinterpret_cast<const char*>(rl) : "[0,0,0,0,0,0,0,0,0,0]";
        double avg = averageRating(parseRatingList(ratingText));

        std::cout << "ID: " << sqlite3_column_int(stmt, 0)
                  << " | " << sqlite3_column_text(stmt, 1)
                  << " | " << sqlite3_column_text(stmt, 2)
                  << " | Кл." << sqlite3_column_int(stmt, 3)
                  << " | " << sqlite3_column_text(stmt, 4)
                  << " | " << sqlite3_column_int(stmt, 5)
                  << " | " << sqlite3_column_text(stmt, 7)
                  << " | " << avg << "\n";
    }
    if (!found) std::cout << "База пуста.\n";
    sqlite3_finalize(stmt);
}


void findBookByTitle(sqlite3* db) {
    std::string title = getValidatedString("Введите часть названия учебника для поиска: ");
    const char* sql = "SELECT ID, Title, Author, Grade, Subject, Year, PageCount, ISBN, RatingList FROM Books WHERE Title LIKE ?;";
    sqlite3_stmt* stmt = nullptr;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK) {
        std::cerr << "Ошибка подготовки запроса: " << sqlite3_errmsg(db) << "\n";
        return;
    }
    std::string searchPattern = "%" + title + "%";
    sqlite3_bind_text(stmt, 1, searchPattern.c_str(), -1, SQLITE_TRANSIENT);
    bool found = false;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        found = true;
        std::cout << "\nНайдено:\n"
                  << "ID: " << sqlite3_column_int(stmt, 0) << "\n"
                  << "Название: " << sqlite3_column_text(stmt, 1) << "\n"
                  << "Автор: " << sqlite3_column_text(stmt, 2) << "\n"
                  << "Класс: " << sqlite3_column_int(stmt, 3) << "\n"
                  << "Предмет: " << sqlite3_column_text(stmt, 4) << "\n"
                  << "Год издания: " << sqlite3_column_int(stmt, 5) << "\n"
                  << "Количество страниц: " << sqlite3_column_int(stmt, 6) << "\n"
                  << "ISBN: " << sqlite3_column_text(stmt, 7) << "\n"
                  << "Рейтинг: " << sqlite3_column_double(stmt, 8) << "\n\n";
    }
    if (!found) {
        std::cout << "Учебник с таким названием не найден.\n";
    }
    sqlite3_finalize(stmt);
}

void findBookByISBN(sqlite3* db) {
    std::string isbn = getValidatedString("Введите ISBN учебника для поиска: ");

    const char* sql = "SELECT ID, Title, Author, Grade, Subject, Year, PageCount, ISBN, RatingList FROM Books WHERE ISBN = ?;";
    sqlite3_stmt* stmt = nullptr;

    if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK) {
        std::cerr << "Ошибка подготовки запроса: " << sqlite3_errmsg(db) << "\n";
        return;
    }

    sqlite3_bind_text(stmt, 1, isbn.c_str(), -1, SQLITE_TRANSIENT);

    bool found = false;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        found = true;
        std::cout << "\nНайдено:\n"
                  << "ID: " << sqlite3_column_int(stmt, 0) << "\n"
                  << "Название: " << sqlite3_column_text(stmt, 1) << "\n"
                  << "Автор: " << sqlite3_column_text(stmt, 2) << "\n"
                  << "Класс: " << sqlite3_column_int(stmt, 3) << "\n"
                  << "Предмет: " << sqlite3_column_text(stmt, 4) << "\n"
                  << "Год издания: " << sqlite3_column_int(stmt, 5) << "\n"
                  << "Количество страниц: " << sqlite3_column_int(stmt, 6) << "\n"
                  << "ISBN: " << sqlite3_column_text(stmt, 7) << "\n\n"
                  << "Рейтинг: " << sqlite3_column_double(stmt, 8) << "\n";
    }

    if (!found) {
        std::cout << "Учебник с таким ISBN не найден.\n";
    }

    sqlite3_finalize(stmt);
}
void findBookByID(sqlite3* db) {
    int id = getValidatedInt("Введите ID учебника для поиска: ", 1);

    const char* sql = "SELECT ID, Title, Author, Grade, Subject, Year, PageCount, ISBN, RatingList FROM Books WHERE ID = ?;";
    sqlite3_stmt* stmt = nullptr;

    if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK) {
        std::cerr << "Ошибка подготовки запроса: " << sqlite3_errmsg(db) << "\n";
        return;
    }

    sqlite3_bind_int(stmt, 1, id);

    if (sqlite3_step(stmt) == SQLITE_ROW) {
        std::cout << "\nНайдено:\n"
                  << "ID: " << sqlite3_column_int(stmt, 0) << "\n"
                  << "Название: " << sqlite3_column_text(stmt, 1) << "\n"
                  << "Автор: " << sqlite3_column_text(stmt, 2) << "\n"
                  << "Класс: " << sqlite3_column_int(stmt, 3) << "\n"
                  << "Предмет: " << sqlite3_column_text(stmt, 4) << "\n"
                  << "Год издания: " << sqlite3_column_int(stmt, 5) << "\n"
                  << "Количество страниц: " << sqlite3_column_int(stmt, 6) << "\n"
                  << "ISBN: " << sqlite3_column_text(stmt, 7) << "\n"
                  << "Рейтинг: " << sqlite3_column_double(stmt, 8) << "\n\n";
    } else {
        std::cout << "Учебник с таким ID не найден.\n";
    }

    sqlite3_finalize(stmt);
}
void deleteBookByID(sqlite3* db) {
    int id = getValidatedInt("Введите ID учебника для удаления: ", 1);

    const char* sql = "DELETE FROM Books WHERE ID = ?;";
    sqlite3_stmt* stmt = nullptr;

    if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK) {
        std::cerr << "Ошибка подготовки запроса: " << sqlite3_errmsg(db) << "\n";
        return;
    }

    sqlite3_bind_int(stmt, 1, id);

    if (sqlite3_step(stmt) != SQLITE_DONE) {
        std::cerr << "Ошибка удаления: " << sqlite3_errmsg(db) << "\n";
    } else {

        if (sqlite3_changes(db) > 0) {
            std::cout << "Учебник с ID " << id << " успешно удален.\n";
        } else {
            std::cout << "Учебник с ID " << id << " не найден.\n";
        }
    }

    sqlite3_finalize(stmt);
}
void deleteAllBooks(sqlite3* db) {
    const char* sql = "DELETE FROM Books;";
    char* errMsg = nullptr;

    if (sqlite3_exec(db, sql, nullptr, nullptr, &errMsg) != SQLITE_OK) {
        std::cerr << "Ошибка удаления всех записей: " << errMsg << "\n";
        sqlite3_free(errMsg);
    } else {
        std::cout << "Все учебники успешно удалены.\n";
    }
}
void DatabaseDelete(sqlite3* db) {
    std::cout << "Вы уверены, что хотите полностью удалить базу данных? Это действие необратимо!!! (y/n): ";
    char choice;
    std::cin >> choice;
    std::cin.ignore(std::numeric_limits<std::streamsize>::max(), '\n');
    if (choice == 'y' || choice == 'Y') {
        sqlite3_close(db);
        if (std::remove("school_books.db") == 0) {
            std::cout << "База данных успешно удалена.\n";
        } else {
            std::cerr << "Ошибка при удалении базы данных.\n";
        }
    }
}
void showMenu() {
    std::cout << "Меню:\n"
              << "1. Добавить учебник\n"
              << "2. Оценить учебник по ID\n"
              << "3. Редактировать учебник по ID\n"
              << "4. Показать все учебники\n"
              << "5. Найти учебник по названию\n"
              << "6. Найти учебник по ISBN\n"
              << "7. Найти учебник по ID\n"
              << "8. Удалить учебник по ID\n"
              << "9. Удалить все учебники\n"
              << "10. Выход\n"
              << "11. Полное удаление базы данных\n";
}

int main() {
    SetConsoleOutputCP(CP_UTF8);
    SetConsoleCP(CP_UTF8);

    sqlite3* db = nullptr;
    if (sqlite3_open("school_books.db", &db) != SQLITE_OK) {
        std::cerr << "Не удалось открыть БД: " << sqlite3_errmsg(db) << "\n";
        return 1;
    }
    std::cout << "База данных успешно открыта\n\n";

    // создаем таблицу при запуске
    createTable(db);

    bool running = true;
    while (running) {
        showMenu();
        int choice = getValidatedInt("Выберите действие: ", 1, 11);

        switch (choice) {
            case 1: addBook(db); break;
            case 2: rateBook(db); break;
            case 3: editBookByID(db); break;
            case 4: showAllBooks(db); break;
            case 5: findBookByTitle(db); break;
            case 6: findBookByISBN(db); break;
            case 7: findBookByID(db); break;
            case 8: deleteBookByID(db); break;
            case 9: deleteAllBooks(db); break;
            case 10: running = false; break;
            case 11: DatabaseDelete(db); break;
        }
    }
    sqlite3_close(db);
    std::cout << "База данных закрыта\n";
    return 0;
}
