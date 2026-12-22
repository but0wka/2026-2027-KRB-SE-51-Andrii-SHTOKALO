// Титульна сторінка, завдання, анотація, abstract, перелік скорочень, вступ
const meta = {
  topic: "Інструментальний засіб автоматизованого вимірювання метрик ефективності DevOps (DORA) для репозиторіїв програмного коду",
  topicEn: "A tool for automated measurement of DevOps performance metrics (DORA) for source code repositories",
  student: "Штокало А. Р.",
  studentFull: "Штокало Андрій Романович",
  studentDative: "Штокалу Андрію Романовичу",
  studentEn: "Shtokalo A. R.",
  group: "СПм-51",
  course: "5",
  semester: "1",
  supervisor: "Мудрик І. Я.",
  department: "програмної інженерії",
  discipline: "Життєвий цикл ПЗ та DevOps-технології",
  // тексти, розкладені на рядки бланків
  topicLines: ["«Інструментальний засіб автоматизованого вимірювання метрик", "ефективності DevOps (DORA) для репозиторіїв програмного коду»"],
  specialityLines: ["F2 «Інженерія програмного", "забезпечення»"],
  issued: "01.09.2026",
  year: "2026",
};

const task = {
  deadline: "",
  // кожен рядок відповідає лінії бланка (12 pt)
  initial: [
    "вебсистема DORA Meter, що обчислює метрики DORA для",
    "репозиторіїв GitHub без вебхуків. Вхідні дані: запуски workflow, релізи, коміти та issues з",
    "GitHub REST API (JSON). Вихідні дані: п’ять метрик DORA у вебінтерфейсі, файлі CSV і",
    "форматі Prometheus. Середовище: Python 3.12, FastAPI, PostgreSQL 16, Docker, GitHub",
    "Actions, Terraform, Ansible, Microsoft Azure, Prometheus, Grafana, Loki.",
  ],
  contents: [
    "",
    "Вступ.",
    "1 Аналіз вимог до програмної системи (вимоги, модель життєвого циклу, ризики).",
    "2 Проєктування та архітектура програмної системи (вигляди моделі «4+1»).",
    "3 Розробка програмного коду та тестування системи (прототип, CI/CD, перевірка).",
    "Висновки. Список використаних джерел.",
    "Додатки.",
  ],
  graphics: [
    "Діаграми C4",
    "(контекст, контейнери); діаграми UML (варіантів використання, пакетів, класів, діяльності,",
    "станів, компонентів, розгортання, послідовності); логічна модель даних; знімки інтерфейсу",
    "користувача та дашборду моніторингу.",
  ],
  plan: [
    ["Аналіз предметної області, формування вимог, вибір моделі життєвого циклу", "01.09.2026 – 20.09.2026", "виконано"],
    ["Проєктування архітектури, контейнеризація сервісів", "21.09.2026 – 15.10.2026", "виконано"],
    ["Конвеєр безперервної інтеграції, шлюзи якості та безпеки", "16.10.2026 – 05.11.2026", "виконано"],
    ["Інфраструктура як код: Terraform, Ansible, Microsoft Azure", "06.11.2026 – 22.11.2026", "виконано"],
    ["Безперервне розгортання, моніторинг, навантажувальне тестування", "23.11.2026 – 04.12.2026", "виконано"],
    ["Оформлення пояснювальної записки", "05.12.2026 – 15.12.2026", "виконано"],
    ["Захист курсового проєкту", "", ""],
  ],
};

const annotation = [
  { t: "h1s", text: "АНОТАЦІЯ" },
  { t: "p", text: "Штокало А. Р. Інструментальний засіб автоматизованого вимірювання метрик ефективності DevOps (DORA) для репозиторіїв програмного коду. Курсовий проєкт з дисципліни «Життєвий цикл ПЗ та DevOps-технології». Тернопільський національний технічний університет імені Івана Пулюя, факультет комп’ютерно-інформаційних систем і програмної інженерії, кафедра програмної інженерії, група СПм-51. Тернопіль, 2026." },
  { t: "p", text: "Пояснювальна записка містить {stat:pages} с., {stat:figs} рис., {stat:tabs} табл., {stat:apps} додатки, {stat:refs} джерел." },
  { t: "p", text: "Ключові слова: DORA, DEVOPS, МЕТРИКИ ДОСТАВКИ ПРОГРАМНОГО ЗАБЕЗПЕЧЕННЯ, ЧАСТОТА РОЗГОРТАНЬ, ЧАС ПРОХОДЖЕННЯ ЗМІН, GITHUB REST API, БЕЗПЕРЕРВНА ІНТЕГРАЦІЯ, БЕЗПЕРЕРВНЕ РОЗГОРТАННЯ, ІНФРАСТРУКТУРА ЯК КОД, DOCKER, TERRAFORM, ANSIBLE, PROMETHEUS, UML." },
  { t: "p", text: "Об’єкт дослідження – процес доставки змін програмного забезпечення. Мета роботи – розроблення інструментального засобу DORA Meter, який автоматично збирає події доставки з GitHub і обчислює метрики DORA за прозорими правилами, та побудова для нього повного DevOps-циклу." },
  { t: "p", text: "У першому розділі проаналізовано метрики DORA та наявні засоби їх вимірювання, сформульовано бачення, межі системи, 15 історій користувача та 10 нефункціональних вимог за моделлю FURPS+, обрано гібридну модель життєвого циклу та визначено ризики проєкту. У другому розділі архітектуру описано за моделлю «4+1» діаграмами UML і C4, обґрунтовано стиль із трьох сервісів зі спільною базою даних, технологічний стек і патерни проєктування. У третьому розділі розроблено модель даних, правила класифікації розгортань, формули метрик і вебінтерфейс, побудовано конвеєр CI/CD з автоматичним відкатом, інфраструктуру в Microsoft Azure та моніторинг, виконано тестування й перевірку нефункціональних вимог, зокрема вимірювання процесу доставки самого проєкту." },
];

const abstract = [
  { t: "h1s", text: "ABSTRACT" },
  { t: "p", text: "Shtokalo A. R. A tool for automated measurement of DevOps performance metrics (DORA) for source code repositories. Course project in the discipline “Software Life Cycle and DevOps Technologies”. Ternopil Ivan Puluj National Technical University, Faculty of Computer Information Systems and Software Engineering, Department of Software Engineering, group SPm-51. Ternopil, 2026." },
  { t: "p", text: "The explanatory note contains {stat:pages} pages, {stat:figs} figures, {stat:tabs} tables, {stat:apps} appendices and {stat:refs} references." },
  { t: "p", text: "Keywords: DORA, DEVOPS, SOFTWARE DELIVERY METRICS, DEPLOYMENT FREQUENCY, CHANGE LEAD TIME, GITHUB REST API, CONTINUOUS INTEGRATION, CONTINUOUS DEPLOYMENT, INFRASTRUCTURE AS CODE, DOCKER, TERRAFORM, ANSIBLE, PROMETHEUS, UML." },
  { t: "p", text: "The object of the study is the process of delivering software changes. The aim of the work is to develop DORA Meter, a tool that automatically collects delivery events from GitHub and calculates DORA metrics according to transparent rules, and to build a complete DevOps cycle for it." },
  { t: "p", text: "The first chapter analyses DORA metrics and existing measurement tools, defines the vision and scope of the system, 15 user stories and 10 non-functional requirements according to the FURPS+ model, selects a hybrid life cycle model and identifies the project risks. The second chapter describes the architecture using the 4+1 view model with UML and C4 diagrams and justifies the style of three services with a shared database, the technology stack and the design patterns. The third chapter presents the data model, the deployment classification rules, the metric formulas and the web interface, a CI/CD pipeline with automatic rollback, the infrastructure in Microsoft Azure and monitoring, as well as testing and verification of the non-functional requirements, including measurement of the delivery process of the project itself." },
];

const abbreviations = [
  { t: "h1s", text: "ПЕРЕЛІК СКОРОЧЕНЬ" },
  { t: "abbr", items: [
    ["БД", "база даних"],
    ["ВМ", "віртуальна машина"],
    ["ADR", "Architecture Decision Record, запис архітектурного рішення"],
    ["API", "Application Programming Interface, програмний інтерфейс застосунку"],
    ["CD", "Continuous Deployment, безперервне розгортання"],
    ["CI", "Continuous Integration, безперервна інтеграція"],
    ["CSV", "Comma-Separated Values, текстовий формат табличних даних"],
    ["DORA", "DevOps Research and Assessment, дослідницька програма з оцінювання DevOps"],
    ["ETag", "Entity Tag, ідентифікатор версії ресурсу в протоколі HTTP"],
    ["FURPS+", "Functionality, Usability, Reliability, Performance, Supportability, модель класифікації вимог"],
    ["GoF", "Gang of Four, автори каталогу патернів проєктування"],
    ["GRASP", "General Responsibility Assignment Software Patterns, шаблони розподілу обов’язків"],
    ["JSON", "JavaScript Object Notation, текстовий формат обміну даними"],
    ["NFR", "Non-Functional Requirement, нефункціональна вимога"],
    ["OIDC", "OpenID Connect, протокол автентифікації на основі OAuth 2.0"],
    ["p95", "95-й перцентиль вимірюваної величини"],
    ["REST", "Representational State Transfer, архітектурний стиль API"],
    ["SSH", "Secure Shell, протокол захищеного віддаленого доступу"],
    ["TLS", "Transport Layer Security, протокол захисту транспортного рівня"],
    ["UML", "Unified Modeling Language, уніфікована мова моделювання"],
    ["US", "User Story, історія користувача"],
  ] },
];

const intro = [
  { t: "h1s", text: "ВСТУП" },
  { t: "p", text: "Швидкість і надійність доставки змін є визначальними характеристиками сучасних команд розробки програмного забезпечення. Практики DevOps, що поєднують розробку та експлуатацію й автоматизують збирання, тестування та розгортання, давно вийшли за межі великих технологічних компаній. Проте впровадження конвеєрів CI/CD саме по собі не відповідає на питання, чи стала доставка справді швидшою та стабільнішою. Для цього потрібні об’єктивні вимірювання." },
  { t: "p", text: "Найпоширенішим підходом до такого вимірювання є метрики дослідницької програми DORA, які виросли з багаторічних опитувань фахівців і пов’язують показники доставки з результатами організацій. Чинна редакція методики DORA налічує п’ять метрик пропускної здатності та стабільності доставки. На практиці ці метрики часто збирають вручну або опитуваннями, а наявні засоби автоматизації потребують вебхуків і окремої аналітичної платформи, тож не дозволяють швидко оцінити довільний репозиторій. Тому актуальним є створення легкого засобу, який обчислює метрики DORA за даними відкритого API без доступу до налаштувань репозиторію." },
  { t: "p", text: "Метою курсового проєкту є підвищення об’єктивності оцінювання процесу доставки програмного забезпечення шляхом розроблення інструментального засобу DORA Meter, який автоматично збирає події доставки з GitHub і обчислює метрики DORA за прозорими правилами, та побудови для нього повного DevOps-циклу від вимог до експлуатації." },
  { t: "p", text: "Для досягнення мети поставлено такі задачі:" },
  { t: "ol", items: [
    "проаналізувати предметну область і наявні засоби вимірювання метрик DORA, сформулювати функціональні та нефункціональні вимоги;",
    "визначити правила ідентифікації розгортання, невдалої зміни та відновлення для репозиторіїв з різними процесами випуску;",
    "спроєктувати архітектуру системи на основі моделі «4+1» з використанням нотацій UML і C4;",
    "реалізувати сервіси збору подій, обчислення метрик і вебінтерфейс;",
    "побудувати конвеєр безперервної інтеграції та розгортання, описати інфраструктуру кодом і налаштувати моніторинг;",
    "перевірити виконання вимог тестуванням і вимірюванням процесу доставки самого проєкту.",
  ] },
  { t: "p", text: "Об’єкт дослідження – процес доставки змін програмного забезпечення від коміту до робочого середовища." },
  { t: "p", text: "Предмет дослідження – методи та програмні засоби автоматизованого обчислення метрик ефективності доставки DORA на основі даних платформи GitHub." },
  { t: "p", text: "Практичне значення одержаних результатів полягає в тому, що DORA Meter дає змогу отримати метрики DORA для будь-якого публічного репозиторію GitHub без вебхуків і доступу до його налаштувань: розгортанням може бути як запуск workflow розгортання, так і опублікований реліз. Кожне значення метрики можна перевірити за списком розгортань із зазначеними причинами невдач. Засіб вимірює також власний репозиторій, тому показники доставки самого проєкту стали частиною його перевірки." },
  { t: "p", text: "Апробація результатів. Систему розгорнуто в хмарі Microsoft Azure й перевірено в роботі. Станом на 16.12.2026 вона відстежує три репозиторії, а її конвеєр CI/CD виконав сім розгортань, які DORA Meter зарахував до власної статистики." },
];

module.exports = { meta, task, annotation, abstract, abbreviations, intro };
