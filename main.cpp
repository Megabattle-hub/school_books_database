#include <iostream>
#include <limits>
#include "sqlite3.h"
#include <string>
#include <windows.h> // добавляем для настройки кодировки консоли

// функция для безопасногочтения целых чисел с валидацией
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
        "ISBN INTEGER NOT NULL UNIQUE,"
        "Rating REAL DEFAULT 0.0"
        ");";
    char* errMsg = nullptr;
    if (sqlite3_exec(db, sql, nullptr, nullptr, &errMsg) != SQLITE_OK) {
        std::cerr << "Ошибка создания таблицы: " << errMsg << "\n";
        sqlite3_free(errMsg);
    }
}
 

void addBook(sqlite3* db) {
    std::string title = getValidatedString("Введите название учебника: ");
    std::string author = getValidatedString("Введите автора учебника: ");
    int grade = getValidatedInt("Введите класс (от 1 до 11): ", 1, 11);
    std::string subject = getValidatedString("Введите предмет: ");
    int year = getValidatedInt("Введите год издания: ", 1900, 2100);
    if (year < 1900 || year > 2100) {
        std::cout << "Год издания должен быть между 1900 и 2100.\n";
        return;
    }
    int pageCount = getValidatedInt("Введите количество страниц (0 если неизвестно): ", 0, 10000);
    if (pageCount < 0) {
        std::cout << "Количество страниц не может быть отрицательным.\n";
        return;
    }
    std::string isbn = getValidatedString("Введите ISBN (уникальный): ");
    const char* sql = "INSERT INTO Books (Title, Author, Grade, Subject, Year, PageCount, ISBN, Rating) VALUES (?, ?, ?, ?, ?, ?, ?, 0.0);";
    sqlite3_stmt* stmt = nullptr;

    // 1. Компилируем SQL-запрос
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK) {
        std::cerr << "Ошибка подготовки запроса: " << sqlite3_errmsg(db) << "\n";
        return;
    }

    // 2. Привязываем значения к знакам вопроса '?'
    sqlite3_bind_text(stmt, 1, title.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, author.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 3, grade);
    sqlite3_bind_text(stmt, 4, subject.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 5, year);
    if (pageCount > 0) {
        sqlite3_bind_int(stmt, 6, pageCount);
    } else {
        sqlite3_bind_null(stmt, 6);
    }
    sqlite3_bind_text(stmt, 7, isbn.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_double(stmt, 8, 0.0); // Рейтинг по умолчанию
    // 3. Выполняем запрос
    if (sqlite3_step(stmt) != SQLITE_DONE) {
        std::cerr << "Ошибка добавления записи: " << sqlite3_errmsg(db) << "\n";
    } else {
        std::cout << "Учебник успешно добавлен!\n";
    }
    sqlite3_finalize(stmt);
}
void RateBook(sqlite3* db) {
    int id = getValidatedInt("Введите ID учебника для оценки: ", 1);
    double rating = 0.0;
    while (true) {
        std::cout << "Введите рейтинг (от 0.0 до 10.0): ";
        if (std::cin >> rating && rating >= 0.0 && rating <= 10.0) {
            std::cin.ignore(std::numeric_limits<std::streamsize>::max(), '\n');
            break;
        }
        std::cout << "Ошибка! Введите число от 0.0 до 10.0.\n";
        std::cin.clear();
        std::cin.ignore(std::numeric_limits<std::streamsize>::max(), '\n');
    }

    const char* sql = "UPDATE Books SET Rating = ? WHERE ID = ?;";
    sqlite3_stmt* stmt = nullptr;

    if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK) {
        std::cerr << "Ошибка подготовки запроса: " << sqlite3_errmsg(db) << "\n";
        return;
    }

    sqlite3_bind_double(stmt, 1, rating);
    sqlite3_bind_int(stmt, 2, id);

    if (sqlite3_step(stmt) != SQLITE_DONE) {
        std::cerr << "Ошибка обновления рейтинга: " << sqlite3_errmsg(db) << "\n";
    } else {
        if (sqlite3_changes(db) > 0) {
            std::cout << "Рейтинг учебника с ID " << id << " успешно обновлен.\n";
        } else {
            std::cout << "Учебник с ID " << id << " не найден.\n";
        }
    }

    sqlite3_finalize(stmt);
}
void showAllBooks(sqlite3* db) {
    const char* sql = "SELECT ID, Title, Author, Grade, Subject, Year, PageCount, ISBN, Rating FROM Books;";
    sqlite3_stmt* stmt = nullptr;

    if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK) {
        std::cerr << "Ошибка подготовки запроса: " << sqlite3_errmsg(db) << "\n";
        return;
    }

    bool found = false;
    std::cout << "\n--- Список всех учебников ---\n";
    // Читаем строки по одной, пока sqlite3_step возвращает SQLITE_ROW
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        found = true;
        int id = sqlite3_column_int(stmt, 0);
        const unsigned char* title = sqlite3_column_text(stmt, 1);
        const unsigned char* author = sqlite3_column_text(stmt, 2);
        int grade = sqlite3_column_int(stmt, 3);
        const unsigned char* subject = sqlite3_column_text(stmt, 4);
        int year = sqlite3_column_int(stmt, 5);
        int pageCount = sqlite3_column_int(stmt, 6);
        const unsigned char* isbn = sqlite3_column_text(stmt, 7);
        double rating = sqlite3_column_double(stmt, 8);
        std::cout << "ID: " << id 
                  << " | Название: " << (title ? reinterpret_cast<const char*>(title) : "NULL")
                  << " | Автор: " << (author ? reinterpret_cast<const char*>(author) : "NULL")
                  << " | Класс: " << grade
                  << " | Предмет: " << (subject ? reinterpret_cast<const char*>(subject) : "NULL")
                  << " | Год издания: " << year
                  << " | Количество страниц: " << pageCount
                  << " | ISBN: " << (isbn ? reinterpret_cast<const char*>(isbn) : "NULL") 
                  << " | Рейтинг: " << rating << "\n";
    }

    if (!found) {
        std::cout << "База данных пуста.\n";
    }
    std::cout << "-----------------------------\n\n";

    sqlite3_finalize(stmt);
}

void findBookByTitle(sqlite3* db) {
    std::string title = getValidatedString("Введите часть названия учебника для поиска: ");
    const char* sql = "SELECT ID, Title, Author, Grade, Subject, Year, PageCount, ISBN, Rating FROM Books WHERE Title LIKE ?;";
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

    const char* sql = "SELECT ID, Title, Author, Grade, Subject, Year, PageCount, ISBN, Rating FROM Books WHERE ISBN = ?;";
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

    const char* sql = "SELECT ID, Title, Author, Grade, Subject, Year, PageCount, ISBN, Rating FROM Books WHERE ID = ?;";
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
              << "2. Оценить учебник\n"
              << "3. Показать все учебники\n"
              << "4. Найти учебник по названию\n"
              << "5. Найти учебник по ISBN\n"
              << "6. Найти учебник по ID\n"
              << "7. Удалить учебник по ID\n"
              << "8. Удалить все учебники\n"
              << "9. Выход\n"
              << "10. Полное удаление базы данных\n";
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
        int choice = getValidatedInt("Выберите действие: ", 1, 10);

        switch (choice) {
            case 1: addBook(db); break;
            case 2: RateBook(db); break;
            case 3: showAllBooks(db); break;
            case 4: findBookByTitle(db); break;
            case 5: findBookByISBN(db); break;
            case 6: findBookByID(db); break;
            case 7: deleteBookByID(db); break;
            case 8: deleteAllBooks(db); break;
            case 9: running = false; break;
            case 10: DatabaseDelete(db); break;
        }
    }
    sqlite3_close(db);
    std::cout << "База данных закрыта\n";
    return 0;
}
