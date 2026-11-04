#include <iostream>
#include <sqlite3.h>
#include <string>

// Функция-колбэк для обработки результатов SELECT (поиска/вывода данных)
static int callback(void* NotUsed, int argc, char** argv, char** azColName) {
    for (int i = 0; i < argc; i++) {
        std::cout << azColName[i] << ": " << (argv[i] ? argv[i] : "NULL") << "\n";
    }
    std::cout << "\n";
    return 0;
}

// Функция для выполнения SQL-запросов
void executeSQL(sqlite3* db, const std::string& sql) {
    char* errMsg = nullptr;
    int rc = sqlite3_exec(db, sql.c_str(), callback, 0, &errMsg);
    
    if (rc != SQLITE_OK) {
        std::cerr << "Ошибка SQL: " << errMsg << "\n";
        sqlite3_free(errMsg);
    }
}
void showMenu() {
    std::cout << "Меню:\n";
    std::cout << "1. Добавить учебник\n";
    std::cout << "2. Показать все учебники\n";
    std::cout << "3. Найти учебник по названию\n";
    std::cout << "4. Удалить учебник по ID\n";
    std::cout << "5. Выход\n";
    std::cout << "Выберите действие: ";
}
void createTable(sqlite3* db) {
    std::string createTableSQL = 
        "CREATE TABLE IF NOT EXISTS Books ("
        "ID INTEGER PRIMARY KEY AUTOINCREMENT,"
        "Title TEXT NOT NULL,"
        "Author TEXT NOT NULL,"
        "Grade INTEGER NOT NULL,"
        "Subject TEXT NOT NULL);";
    
    executeSQL(db, createTableSQL);
}
void addBook(sqlite3* db) {
    std::string title, author, subject;
    int grade;

    std::cout << "Введите название учебника: ";
    std::getline(std::cin, title);
    std::cout << "Введите автора учебника: ";
    std::getline(std::cin, author);
    std::cout << "Введите класс (число): ";
    std::cin >> grade;
    std::cin.ignore(); // Очистка буфера ввода
    std::cout << "Введите предмет: ";
    std::getline(std::cin, subject);

    std::string insertSQL = 
        "INSERT INTO Books (Title, Author, Grade, Subject) VALUES ('" +
        title + "', '" + author + "', " + std::to_string(grade) + ", '" + subject + "');";
    
    executeSQL(db, insertSQL);
}
void showAllBooks(sqlite3* db) {
    std::string selectSQL = "SELECT * FROM Books;";
    executeSQL(db, selectSQL);
}
void findBookByTitle(sqlite3* db) {
    std::string title;
    std::cout << "Введите название учебника для поиска: ";
    std::getline(std::cin, title);
    std::string selectSQL = "SELECT * FROM Books WHERE Title = '" + title + "';";
    executeSQL(db, selectSQL);
}
void deleteBookByID(sqlite3* db) {
    int id;
    std::cout << "Введите ID учебника для удаления: ";
    std::cin >> id;
    std::cin.ignore();
    std::string deleteSQL = "DELETE FROM Books WHERE ID = " + std::to_string(id) + ";";
    executeSQL(db, deleteSQL);
}
void closeDatabase(sqlite3* db) {
    sqlite3_close(db);
    std::cout << "База данных закрыта\n";
}
int main() {
    sqlite3* db;
    int rc;
    bool running = true;
    rc = sqlite3_open("school_books.db", &db);
    if (rc) {
        std::cerr << "Не удалось открыть БД: " << sqlite3_errmsg(db) << "\n";
        return 1;
    } else {
        std::cout << "База данных успешно открыта\n\n";
    }
    while(running) {
        showMenu();
        int choice;
        std::cin >> choice;
        std::cin.ignore(); // Очистка буфера ввода
        switch (choice) {
            case 1:
                addBook(db);
                break;
            case 2:
                showAllBooks(db);
                break;
            case 3:
                findBookByTitle(db);
                break;
            case 4:
                deleteBookByID(db);
                break;
            case 5:
                running = false;
                break;
            default:
                std::cout << "Неверный выбор. Попробуйте снова.\n";
        }
    }
    closeDatabase(db);
    return 0;
}
