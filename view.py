# страница
import pyhtml as p

# создание страницы
def render_page(books):

    # создание карточек книг
    decks = []
    for deck in books:
        decks.append(p.div(deck["name"], deck["author"], deck["ISBN"]))

    # создание самой страницы
    page = p.html(

        # импорт стилей
        p.head(p.link( rel="stylesheet", href="/static/style.css")),

        # создание тела страницы
        p.body(
            # создание шапки
            p.nav(class_ = "navbar")(
                p.img(src = "https://ir.ozone.ru/s3/cms/e3/tc1/wc200/group_2087330924.png"),
                p.h1("Школьные учебники"),

                # создаём строку поиска
                p.div(class_="search_str")(
                p.input_(type="search", name="books_search_str", placeholder="Введите ISBN"),
                    p.button(type="submit")("Найти"),
                    p.button("Фильтры")
                )

            ),


            # создание кнопок навигации по сайту
            p.aside(class_ = "left_panel")(
                p.div(class_ = "left_panel_handle")("[=]"),
                p.div(class_ = "left_panel_buttons")(
                    p.button("Авторы"),
                    p.button("Обучение программе"),
                    p.button("Акаунт")
                )
            ),


            # создание списка
            p.div(class_ = "main_content")(
                p.div(decks)
            )
        )
    )

    return str(page)