// Висновки, список джерел, додатки
const conclusions = [
  { t: "h1s", text: "ВИСНОВКИ" },
  { t: "p", text: "У курсовому проєкті розроблено засіб DORA Meter, який за даними GitHub REST API обчислює п’ять метрик DORA для довільного репозиторію без вебхуків і доступу до його налаштувань, та побудовано для нього повний DevOps-цикл від вимог до експлуатації в хмарі." },
  { t: "p", text: "Аналіз предметної області показав, що автоматизацію метрик DORA ускладнюють різні визначення розгортання та невдалої зміни, а наявні засоби потребують вебхуків або окремої платформи. Сформульовано 15 історій користувача та 10 нефункціональних вимог з числовими критеріями, а правила ADR-001 визначають розгортання, невдалу зміну, відновлення та вимушене розгортання для конвеєрного й релізного процесів випуску." },
  { t: "p", text: "Архітектуру описано за моделлю «4+1» діаграмами UML і C4, підготовленими як код. Три сервіси взаємодіють лише через PostgreSQL, тому збій збору не впливає на перегляд метрик, а предметне ядро відокремлено від інфраструктури, що дозволило покрити модуль формул тестами на 100 %." },
  { t: "p", text: "Система працює в Microsoft Azure. Конвеєр CI з чотирма шлюзами якості триває в середньому 1,6 хв, шлях від злиття до продакшену – від 3,6 до 5,4 хв, невдале розгортання відкочується автоматично, моніторинг виявляє падіння сервісу за 63 с, а p95 часу відповіді під навантаженням 50 користувачів становить 130 мс. За результатами 62 автоматичних тестів, дев’яти сценаріїв і вимірювань вісім із десяти нефункціональних вимог виконано повністю. Самовимірювання власного репозиторію дало час проходження змін 14 хв і час відновлення 8 хв на рівні Elite при частці невдалих змін 43 %, характерній для налагодження конвеєра." },
  { t: "p", text: "Засіб придатний для аналізу процесу доставки на ретроспективах команд. Подальший розвиток передбачає вхід через GitHub OAuth, урахування номера спроби запуску workflow, графіки трендів, щоденне резервне копіювання бази даних і перевірку масштабованості на 100 репозиторіях." },
];

const refs = {
  forsgren: "Forsgren N., Humble J., Kim G. Accelerate: The Science of Lean Software and DevOps: Building and Scaling High Performing Technology Organizations. Portland : IT Revolution Press, 2018. 288 p.",
  dora2024: "Accelerate State of DevOps Report 2024 / DORA, Google Cloud. 2024. URL: https://services.google.com/fh/files/misc/2024_final_dora_report.pdf (дата звернення: 16.12.2026).",
  doraguide: "DORA’s software delivery performance metrics. DORA Guides. URL: https://dora.dev/guides/dora-metrics/ (дата звернення: 16.12.2026).",
  sallin: "Sallin M., Kropp M., Anslow C., Quilty J. W., Meier A. Measuring Software Delivery Performance Using the Four Key Metrics of DevOps. Agile Processes in Software Engineering and Extreme Programming : XP 2021. Lecture Notes in Business Information Processing. Vol. 419. Cham : Springer, 2021. P. 103–119. DOI: 10.1007/978-3-030-78098-2_7.",
  leite: "Leite L., Rocha C., Kon F., Milojicic D., Meirelles P. A Survey of DevOps Concepts and Challenges. ACM Computing Surveys. 2019. Vol. 52, No. 6. Article 127. DOI: 10.1145/3359981.",
  shahin: "Shahin M., Ali Babar M., Zhu L. Continuous Integration, Delivery and Deployment: A Systematic Review on Approaches, Tools, Challenges and Practices. IEEE Access. 2017. Vol. 5. P. 3909–3943. DOI: 10.1109/ACCESS.2017.2685629.",
  rahman: "Rahman A., Mahdavi-Hezaveh R., Williams L. A systematic mapping study of infrastructure as code research. Information and Software Technology. 2019. Vol. 108. P. 65–77. DOI: 10.1016/j.infsof.2018.12.004.",
  niedermaier: "Niedermaier S., Koetter F., Freymann A., Wagner S. On Observability and Monitoring of Distributed Systems – An Industry Interview Study. Service-Oriented Computing : ICSOC 2019. Lecture Notes in Computer Science. Vol. 11895. Cham : Springer, 2019. P. 36–52. DOI: 10.1007/978-3-030-33702-5_3.",
  kruchten: "Kruchten P. B. The 4+1 View Model of architecture. IEEE Software. 1995. Vol. 12, No. 6. P. 42–50. DOI: 10.1109/52.469759.",
  bass: "Bass L., Clements P., Kazman R. Software Architecture in Practice. 4th ed. Boston : Addison-Wesley, 2021. 464 p.",
  larman: "Larman C. Applying UML and Patterns: An Introduction to Object-Oriented Analysis and Design and Iterative Development. 3rd ed. Upper Saddle River : Prentice Hall, 2004. 736 p.",
  martin: "Мартін Р. Чиста архітектура. Мистецтво розробки програмного забезпечення / пер. з англ. І. Бондар-Терещенко. Харків, 2022. 368 с.",
  gamma: "Гамма Е., Гелм Р., Джонсон Р., Вліссідес Дж. Прийоми об’єктно-орієнтованого проєктування. Патерни проєктування. Київ : Основи, 2019. 368 с.",
  iso42010: "ДСТУ ISO/IEC/IEEE 42010:2016 (ISO/IEC/IEEE 42010:2011, IDT). Системна та програмна інженерія. Опис архітектури. Київ : ДП «УкрНДНЦ», 2019.",
  iso25010: "ДСТУ ISO/IEC 25010:2016 (ISO/IEC 25010:2011, IDT). Інженерія систем і програмного забезпечення. Вимоги до якості систем і програмного забезпечення та оцінювання (SQuaRE). Моделі якості систем і програмного забезпечення. Київ : ДП «УкрНДНЦ», 2019.",
  uml: "ДСТУ ISO/IEC 19505-2:2015 (ISO/IEC 19505-2:2012, IDT). Інформаційні технології. Об’єктна група керування. Уніфікована мова моделювання (OMG UML). Частина 2. Суперструктура. Київ : ДП «УкрНДНЦ», 2016.",
  githubapi: "Best practices for using the REST API. GitHub Docs. URL: https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api (дата звернення: 16.12.2026).",
  fourkeys: "Four Keys: platform for monitoring the four key software delivery metrics. GitHub. URL: https://github.com/dora-team/fourkeys (дата звернення: 16.12.2026).",
  devlake: "DORA. Apache DevLake Documentation. URL: https://devlake.apache.org/docs/DORA (дата звернення: 16.12.2026).",
  c4: "Brown S. The C4 model for visualising software architecture. URL: https://c4model.com (дата звернення: 16.12.2026).",
};

// Додатки (кожен з нової сторінки, сторінки не нумеруються)
const appendices = [
  { key: "us", letter: "А", title: "Специфікація історій користувача", blocks: [
    { t: "table", id: "A.1", app: true, title: "Історії користувача з критеріями прийняття",
      head: ["ID", "Історія користувача", "Критерії прийняття", "Пріоритет", "Стан реалізації"],
      widths: [8, 32, 32, 13, 15],
      rows: [
        ["US-01", "Як користувач, я хочу увійти через свій GitHub-акаунт, щоб не створювати окремий пароль", "Вхід за протоколом OAuth 2.0; сесія в cookie з прапорцями HttpOnly і Secure; вихід завершує сесію", "Must", "Перенесено в наступний реліз"],
        ["US-02", "Як тімлід, я хочу додати або видалити репозиторій за адресою owner/repo, щоб керувати списком відстежуваних проєктів", "Перевіряється існування репозиторію; імпортується історія за 90 днів; видалення прибирає всі пов’язані дані", "Must", "Реалізовано"],
        ["US-03", "Як тімлід, я хочу задати правило визначення розгортання, щоб метрики відповідали процесу моєї команди", "Режими workflow і release; за замовчуванням діють правила ADR-001; зміна правила запускає переобчислення", "Must", "Реалізовано"],
        ["US-04", "Як тімлід, я хочу бачити частоту розгортань, щоб оцінити темп доставки змін", "Кількість успішних розгортань на день і тиждень за період; графік по тижнях", "Must", "Частково: без графіка"],
        ["US-05", "Як тімлід, я хочу бачити час проходження змін, щоб знайти затримки між комітом і продакшеном", "Медіана та 90-й перцентиль у годинах для кожного коміту, що увійшов у розгортання", "Must", "Реалізовано"],
        ["US-06", "Як тімлід, я хочу бачити частку невдалих змін, щоб оцінити стабільність релізів", "Відсоток невдалих розгортань за ознаками ADR-001; для кожного видно причину", "Must", "Реалізовано"],
        ["US-07", "Як тімлід, я хочу бачити час відновлення після невдалого розгортання, щоб оцінити реакцію на збої", "Медіана часу від невдалого до наступного успішного розгортання", "Must", "Реалізовано"],
        ["US-08", "Як тімлід, я хочу бачити частку вимушених розгортань, щоб розуміти обсяг незапланованих виправлень", "Частка розгортань-виправлень (hotfix, revert) від усіх розгортань за період", "Could", "Реалізовано"],
        ["US-09", "Як користувач, я хочу обрати період (7, 30, 90 днів або довільний), щоб порівнювати етапи роботи", "Усі метрики перераховуються для періоду; відповідь не довше 300 мс", "Must", "Частково: періоди 7, 30, 90 днів"],
        ["US-10", "Як тімлід, я хочу бачити рівень команди за класифікацією DORA, щоб розуміти напрям покращення", "Рівні Elite, High, Medium, Low; порогові значення в конфігурації", "Should", "Реалізовано"],
        ["US-11", "Як користувач, я хочу порівняти до 5 репозиторіїв на одному екрані, щоб бачити різницю в практиках", "Таблиця та графік з метриками обраних репозиторіїв за однаковий період", "Should", "Частково: зведена таблиця"],
        ["US-12", "Як розробник, я хочу переглянути список розгортань із комітами та позначкою невдалих, щоб перевірити коректність обчислень", "Для кожного розгортання показано час, SHA, кількість комітів, статус і ознаку невдачі", "Should", "Реалізовано"],
        ["US-13", "Як користувач, я хочу експортувати метрики у файл CSV, щоб використати їх у звіті", "Файл у кодуванні UTF-8 з метриками за обраний період", "Should", "Реалізовано"],
        ["US-14", "Як DevOps-інженер, я хочу отримувати метрики DORA через ендпоінт /metrics, щоб показувати їх у Grafana", "Формат Prometheus exposition; мітка repo для кожної метрики", "Should", "Реалізовано"],
        ["US-15", "Як адміністратор, я хочу бачити стан синхронізації та залишок ліміту GitHub API, щоб вчасно помітити проблеми зі збором", "Час останнього успішного опитування кожного репозиторію; поточне значення X-RateLimit-Remaining", "Could", "Реалізовано"],
      ] },
  ] },
  { key: "code", letter: "Б", title: "Лістинги модулів обчислювача метрик", blocks: [
    { t: "p", text: "У лістингу Б.1 наведено модуль формул метрик DORA, у лістингу Б.2 – модуль правил класифікації розгортань за ADR-001." },
    { t: "listing", id: "Б.1", app: true, title: "Модуль formulas.py", file: "services/calculator/app/formulas.py" },
    { t: "gap" },
    { t: "listing", id: "Б.2", app: true, title: "Модуль rules.py", file: "services/calculator/app/rules.py" },
  ] },
  { key: "deploy", letter: "В", title: "Роль Ansible для розгортання з автоматичним відкатом", blocks: [
    { t: "p", text: "У лістингу В.1 наведено фрагмент ролі app_deploy, який оновлює контейнери, виконує димові перевірки та в разі помилки повертає попередній реліз." },
    { t: "listing", id: "В.1", app: true, title: "Фрагмент файлу roles/app_deploy/tasks/main.yml", file: "infra/ansible/roles/app_deploy/tasks/main.yml", fromText: "- name: Deploy, check and roll back on failure", toText: "             else 'No previous release to roll back to.' }}" },
  ] },
];

module.exports = { conclusions, refs, appendices };
