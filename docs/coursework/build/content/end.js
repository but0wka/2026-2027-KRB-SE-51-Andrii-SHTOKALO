// Висновки, список джерел, додатки
const conclusions = [
  { t: "h1s", text: "ВИСНОВКИ" },
  { t: "p", text: "У курсовому проєкті розроблено засіб DORA Meter, який за даними GitHub REST API обчислює п’ять метрик DORA для довільного репозиторію без вебхуків і доступу до його налаштувань, та побудовано для нього повний DevOps-цикл від вимог до експлуатації в хмарі." },
  { t: "p", text: "Аналіз предметної області показав, що автоматизацію метрик DORA ускладнюють різні визначення розгортання та невдалої зміни. Сформульовано 15 історій користувача та 10 нефункціональних вимог з перевірюваними критеріями, а правила ADR-001 визначають розгортання, невдалу зміну, відновлення та вимушене розгортання для конвеєрного й релізного процесів випуску." },
  { t: "p", text: "Архітектуру описано за моделлю «4+1» діаграмами UML і C4, підготовленими як код. Три сервіси взаємодіють лише через PostgreSQL, тому збій збору не впливає на перегляд метрик, а предметне ядро відокремлено від інфраструктури, що дозволило покрити модуль формул тестами на 100 %." },
  { t: "p", text: "Система працює в Microsoft Azure. Конвеєр CI з чотирма шлюзами якості триває в середньому 1,6 хв, шлях від злиття до продакшену – від 3,6 хв до 5,5 хв, невдале розгортання відкочується автоматично, моніторинг виявляє падіння сервісу за 63 с, а p95 часу відповіді під навантаженням 50 користувачів становить від 130 мс до 167 мс у двох незалежних запусках. Значення отримано на розгорнутій системі й підкріплено 62 автоматичними тестами та дев’ятьма сценаріями. Сім із десяти нефункціональних вимог виконано повністю, доступність підтверджено попередньо. Самовимірювання власного репозиторію дало час проходження змін 14 хв і час відновлення 8 хв на рівні Elite при частці невдалих змін 43 %, зумовленій налагодженням конвеєра." },
  { t: "p", text: "Теоретичне значення роботи полягає у формалізації правил, за якими події репозиторію перетворюються на метрики DORA, практичне – у засобі для аналізу процесу доставки на ретроспективах команд. Подальший розвиток передбачає вхід через GitHub OAuth, урахування номера спроби запуску, графіки трендів, резервне копіювання бази даних і перевірку масштабованості." },
];

const refs = {
  forsgren: "Forsgren N., Humble J., Kim G. Accelerate: The Science of Lean Software and DevOps: Building and Scaling High Performing Technology Organizations. Portland : IT Revolution Press, 2018. 288 p.",
  doraguide: "DORA’s software delivery performance metrics. DORA Guides. URL: https://dora.dev/guides/dora-metrics/ (дата звернення: 16.12.2026).",
  sallin: "Sallin M., Kropp M., Anslow C., Quilty J. W., Meier A. Measuring Software Delivery Performance Using the Four Key Metrics of DevOps. Agile Processes in Software Engineering and Extreme Programming : XP 2021. Lecture Notes in Business Information Processing. Vol. 419. Cham : Springer, 2021. P. 103–119. DOI: 10.1007/978-3-030-78098-2_7.",
  leite: "Leite L., Rocha C., Kon F., Milojicic D., Meirelles P. A Survey of DevOps Concepts and Challenges. ACM Computing Surveys. 2019. Vol. 52, No. 6. Article 127. DOI: 10.1145/3359981.",
  shahin: "Shahin M., Ali Babar M., Zhu L. Continuous Integration, Delivery and Deployment: A Systematic Review on Approaches, Tools, Challenges and Practices. IEEE Access. 2017. Vol. 5. P. 3909–3943. DOI: 10.1109/ACCESS.2017.2685629.",
  rahman: "Rahman A., Mahdavi-Hezaveh R., Williams L. A systematic mapping study of infrastructure as code research. Information and Software Technology. 2019. Vol. 108. P. 65–77. DOI: 10.1016/j.infsof.2018.12.004.",
  kruchten: "Kruchten P. B. The 4+1 View Model of architecture. IEEE Software. 1995. Vol. 12, No. 6. P. 42–50. DOI: 10.1109/52.469759.",
  larman: "Larman C. Applying UML and Patterns: An Introduction to Object-Oriented Analysis and Design and Iterative Development. 3rd ed. Upper Saddle River : Prentice Hall, 2004. 736 p.",
  gamma: "Gamma E., Helm R., Johnson R., Vlissides J. Design Patterns: Elements of Reusable Object-Oriented Software. Reading, MA : Addison-Wesley, 1995. 395 p.",
  iso42010: "ДСТУ ISO/IEC/IEEE 42010:2025 (ISO/IEC/IEEE 42010:2022, IDT). Програмні засоби, системи та підприємство. Опис архітектури. Чинний від 2025-12-01. Київ : ДП «УкрНДНЦ», 2025.",
  iso25010: "ДСТУ ISO/IEC 25010:2025 (ISO/IEC 25010:2023, IDT). Інженерія систем і програмних засобів. Вимоги до якості систем і програмних засобів та її оцінювання (SQuaRE). Модель якості продукту. Чинний від 2025-12-01. Київ : ДП «УкрНДНЦ», 2025.",
  uml: "ISO/IEC 19505-2:2012. Information technology. Object Management Group Unified Modeling Language (OMG UML). Part 2: Superstructure. Geneva : ISO, 2012. 740 p.",
  githubapi: "Best practices for using the REST API. GitHub Docs. URL: https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api (дата звернення: 16.12.2026).",
  fourkeys: "Four Keys: platform for monitoring the four key software delivery metrics. GitHub. URL: https://github.com/dora-team/fourkeys (дата звернення: 16.12.2026).",
  devlake: "DORA. Apache DevLake. URL: https://devlake.apache.org/docs/DORA (дата звернення: 16.12.2026).",
  c4: "Brown S. The C4 model for visualising software architecture. URL: https://c4model.com (дата звернення: 16.12.2026).",
};

// Додатки (кожен з нової сторінки, сторінки не нумеруються). Літери за п. 5.9 методички:
// без Г, Ґ, Є, І, Ї, Й, О, Ч, Ь; порядок відповідає першій згадці в тексті. Тут лише лістинги й репозиторій:
// таблиці та знімки стоять в основній частині.
const appendices = [
  { key: "deploy", letter: "А", title: "Лістинг ролі Ansible для розгортання з відкатом", blocks: [
    { t: "p", text: "У лістингу А.1 наведено фрагмент ролі app_deploy, який оновлює контейнери, виконує димові перевірки та в разі помилки повертає попередній реліз." },
    { t: "listing", id: "А.1", app: true, title: "Фрагмент файлу roles/app_deploy/tasks/main.yml", file: "infra/ansible/roles/app_deploy/tasks/main.yml", fromText: "- name: Deploy, check and roll back on failure", toText: "             else 'No previous release to roll back to.' }}" },
  ] },
  { key: "code", letter: "Б", title: "Лістинги модулів обчислювача метрик", blocks: [
    { t: "p", text: "У лістингу Б.1 наведено модуль формул метрик DORA." },
    { t: "listing", id: "Б.1", app: true, title: "Модуль formulas.py", file: "services/calculator/app/formulas.py" },
    { t: "p", text: "У лістингу Б.2 наведено модуль правил класифікації розгортань за ADR-001." },
    { t: "listing", id: "Б.2", app: true, title: "Модуль rules.py", file: "services/calculator/app/rules.py" },
  ] },
  { key: "repo", letter: "В", title: "Репозиторій проєкту на GitHub", blocks: [
    { t: "p", text: "Вихідний код DORA Meter, тести, конфігурацію конвеєра, опис інфраструктури та документацію розміщено в репозиторії GitHub:" },
    { t: "link", url: "https://github.com/but0wka/2026-2027-KRB-SE-51-Andrii-SHTOKALO" },
    { t: "p", text: "Основні каталоги репозиторію:" },
    { t: "ul", items: [
      "services – колектор, обчислювач і вебзастосунок з тестами;",
      "db – схема бази даних PostgreSQL;",
      "infra – опис ресурсів Azure в Terraform і ролі Ansible;",
      "monitoring – конфігурація Prometheus, Loki, Alloy і Grafana;",
      "loadtest – сценарій навантажувального тесту k6;",
      ".github/workflows – конвеєри CI і CD;",
      "docs – вимоги, записи архітектурних рішень ADR і діаграми.",
    ] },
    { t: "p", text: "Стан проєкту після кожного етапу розробки зафіксовано тегами від lab1 до lab5." },
  ] },
];

module.exports = { conclusions, refs, appendices };
