# DORA Meter

[![CI](https://github.com/but0wka/2026-2027-KRB-SE-51-Andrii-SHTOKALO/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/but0wka/2026-2027-KRB-SE-51-Andrii-SHTOKALO/actions/workflows/ci.yml)

Інструментальний засіб автоматизованого вимірювання метрик ефективності DevOps (DORA) для репозиторіїв програмного коду. Курсовий проєкт з дисципліни «Життєвий цикл ПЗ та DevOps-технології», ТНТУ.

Сервіс за розкладом опитує GitHub REST API (workflow runs, коміти, релізи, issues) і обчислює для кожного доданого репозиторію частоту розгортань, час проходження змін, частку невдалих змін, час відновлення та частку вимушених розгортань.

## Стан проєкту

| Лабораторна | Зміст | Тег |
|---|---|---|
| 1 | Вимоги, ЖЦ, C4, Deployment View, ADR-001/002 | `lab1` |
| 2 | Контейнеризація: Dockerfile, Docker Compose, ADR-003 | `lab2` |
| 3 | CI: ruff, hadolint, pytest, Trivy, образи в GHCR, ADR-004 | `lab3` |
| 4 | IaC: Terraform (Azure VNet, NSG, VM), Ansible (Docker, ufw, fail2ban), ADR-005 | `lab4` |
| 5 | CD (OIDC, Ansible, smoke-тест, відкат), Prometheus, Grafana, Loki, алерти в Telegram, k6, ADR-006 | `lab5` |

Пояснювальна записка курсового проєкту та її вихідні тексти – у [docs/coursework](docs/coursework/README.md), діаграми UML і C4 у PlantUML – у [docs/architecture/uml](docs/architecture/uml).

## Запуск локального середовища

Потрібні Docker Engine 24+ (або Docker Desktop) з плагіном Docker Compose v2.

```bash
git clone https://github.com/but0wka/2026-2027-KRB-SE-51-Andrii-SHTOKALO.git
cd 2026-2027-KRB-SE-51-Andrii-SHTOKALO
cp .env.example .env        # задайте POSTGRES_PASSWORD і GITHUB_TOKEN
docker compose up -d --build
docker compose ps           # усі 5 сервісів мають статус healthy
```

Вебінтерфейс: http://localhost:8080. Додайте репозиторій у форматі `owner/repo` і оберіть правило: `workflow` (запуски `deploy.yml`) або `release` (опубліковані релізи). Збирач опитує GitHub кожні 10 хв (перший цикл через 5 с після старту), обчислювач перераховує метрики щохвилини.

`GITHUB_TOKEN` — fine-grained token з доступом лише на читання (Actions, Contents, Issues, Metadata). Без токена GitHub дає 60 запитів на годину.

| Команда | Що робить |
|---|---|
| `docker compose logs -f collector` | Журнал збирача (JSON) |
| `docker compose down` | Зупиняє й видаляє контейнери, дані в томі `pgdata` зберігаються |
| `docker compose down -v` | Видаляє також том з даними |
| `docker compose exec postgres psql -U dorameter` | Консоль БД |

### Перевірка вимог ЛР2

```bash
# дані переживають перестворення контейнерів
docker compose down && docker compose up -d --wait
docker compose exec postgres psql -U dorameter -c "SELECT id, full_name FROM repository"

# БД недоступна з проксі (інша мережа), обчислювач не має виходу в інтернет
docker compose exec proxy nc -z -w 3 postgres 5432        # nc: bad address 'postgres'
docker compose exec calculator python -c "import socket; socket.create_connection(('api.github.com', 443), 3)"

# процеси працюють не від root
docker compose exec web id                                 # uid=10001(app)

# тести обчислювача (покриття перевіряється автоматично)
cd services/calculator && pip install -r requirements-dev.txt && python -m pytest
```

### Структура

```
services/collector/    збирач: GitHub REST API -> PostgreSQL (httpx, APScheduler)
services/calculator/   обчислювач: правила ADR-001, формули DORA (APScheduler)
services/web/          вебзастосунок і API (FastAPI, Jinja2)
db/init/               схема БД, застосовується до порожнього тому
proxy/Caddyfile        зворотний проксі
.github/workflows/     CI-конвеєр (ЛР3)
infra/terraform/       інфраструктура Azure як код (ЛР4)
infra/ansible/         налаштування сервера: ролі base, security, docker, app_user (ЛР4)
ruff.toml              правила лінтера і форматера Python
docker-compose.yml     оркестрація локального середовища
.env.example           шаблон конфігурації
```

## Безперервна інтеграція (ЛР3)

Кожен Pull Request у `main` і кожен push у `main` запускає [`.github/workflows/ci.yml`](.github/workflows/ci.yml). Робота з гілками описана в [CONTRIBUTING.md](CONTRIBUTING.md) (GitHub Flow), рішення зафіксовано в [ADR-004](docs/architecture/adr/ADR-004-ci-platform-versioning-quality-gates.md).

```mermaid
flowchart LR
    pr["Pull Request / push to main"] --> lp["Lint Python<br/>ruff"]
    pr --> lc["Lint Dockerfiles, Compose<br/>hadolint"]
    pr --> t["Test x3<br/>pytest, coverage ≥ 80%"]
    pr --> s["Security<br/>Trivy fs: SCA, secrets"]
    lp --> b["Build x3<br/>Buildx + Trivy image"]
    lc --> b
    t --> b
    s --> b
    b -->|"push to main only"| ghcr[("GHCR<br/>sha-&lt;commit&gt;, main")]
    tag["git tag lab3 / v1.2.3"] -->|"retag, no rebuild"| ghcr
```

Діаграми як код: [ci-pipeline.mmd](docs/architecture/diagrams/ci-pipeline.mmd) і [github-flow.mmd](docs/architecture/diagrams/github-flow.mmd) (PNG поруч).

Образи: `ghcr.io/but0wka/2026-2027-krb-se-51-andrii-shtokalo/{collector,calculator,web}`. Запуск перевіреного образу без перезбирання:

```bash
IMAGE_TAG=sha-<7 символів коміту> docker compose pull collector calculator web
IMAGE_TAG=sha-<7 символів коміту> docker compose up -d --no-build
```

Ті самі перевірки локально:

```bash
pip install ruff==0.17.7 && ruff check . && ruff format --check .
cd services/collector && pip install -r requirements-dev.txt && python -m pytest
trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --ignore-unfixed .
```

## Інфраструктура як код (ЛР4)

Terraform створює в Azure (Denmark East) групу ресурсів, VNet 10.10.0.0/16, підмережу, групу безпеки (22 лише з адреси адміністратора, 80/443 відкриті, решта заборонена), публічну IP-адресу і ВМ Ubuntu 24.04 `Standard_B2s`. Ansible встановлює на неї Docker Engine з Compose plugin, налаштовує ufw, fail2ban і `sshd`, створює користувача `dorameter` і каталог `/opt/dorameter`. Повторний запуск плейбука дає `changed=0`.

```bash
cd infra/terraform && terraform init && terraform plan -out=lab4.tfplan && terraform apply lab4.tfplan
cd ../ansible && ansible-playbook site.yml
```

Покрокове розгортання з нуля: [infra/README.md](infra/README.md). Рішення: [ADR-005](docs/architecture/adr/ADR-005-iac-provider-state-and-responsibilities.md). Схема: [iac-flow.mmd](docs/architecture/diagrams/iac-flow.mmd).

## Безперервне розгортання і моніторинг (ЛР5)

Після зеленого CI на `main` workflow [CD](.github/workflows/deploy.yml) входить в Azure через OIDC (без збережених паролів), на час деплою відкриває SSH у NSG лише для IP раннера і запускає [`ansible-playbook deploy.yml`](infra/ansible/deploy.yml). Плейбук виконує `docker compose pull` і `up --wait`, потім smoke-тест через HTTPS (`/health` → 200 і потрібна версія). Якщо реліз невдалий, вмикається попередній. Паролі застосунку зберігаються в Ansible Vault, а не в CI. Схема: [cd-pipeline.mmd](docs/architecture/diagrams/cd-pipeline.mmd).

| Що | Де |
|---|---|
| Застосунок | https://dorameter-lab.denmarkeast.cloudapp.azure.com |
| Grafana (дашборд «DORA Meter: service overview», 5 правил алертів, Telegram) | https://dorameter-lab.denmarkeast.cloudapp.azure.com/grafana/ |
| Prometheus (9 цілей) | `ssh -i ~/.ssh/dorameter_azure -L 9090:127.0.0.1:9090 azureuser@<ip>`, далі http://localhost:9090/targets |
| Навантажувальний тест (NFR-01) | Actions → Load test → Run workflow ([k6-dashboard.js](loadtest/k6-dashboard.js)) |
| Ручний відкат | Actions → CD → Run workflow, тег попереднього релізу |

Локально з моніторингом: `docker compose -f docker-compose.yml -f docker-compose.monitoring.yml up -d`, Grafana: http://localhost:8080/grafana/. Рішення: [ADR-006](docs/architecture/adr/ADR-006-deployment-strategy-and-observability.md), схема збору телеметрії: [observability.mmd](docs/architecture/diagrams/observability.mmd), інструкція для сервера: [infra/README.md](infra/README.md#лр5-деплой-і-моніторинг).

## Мережі Docker Compose (ADR-003)

```mermaid
flowchart LR
    subgraph host["Docker host · Compose project dorameter"]
        direction LR
        proxy["<b>proxy</b><br/>caddy:2.11-alpine<br/>uid 10002<br/>published 127.0.0.1:8080"]
        fe{{"<b>frontend</b><br/>bridge"}}
        web["<b>web</b><br/>dorameter/web<br/>uid 10001"]
        calc["<b>calculator</b><br/>dorameter/calculator<br/>uid 10001"]
        collector["<b>collector</b><br/>dorameter/collector<br/>uid 10001"]
        be{{"<b>backend</b><br/>bridge<br/>internal: true"}}
        eg{{"<b>egress</b><br/>bridge"}}
        pg[("<b>postgres</b><br/>postgres:16-alpine<br/>:5432, not published<br/>volume pgdata")]
    end
    gh["<b>GitHub REST API</b><br/>[External System]<br/>api.github.com"]

    proxy --- fe
    fe --- web
    web --- be
    calc --- be
    collector --- be
    be --- pg
    collector --- eg
    eg -->|"HTTPS :443"| gh
```

## Документація

- [Вимоги: User Stories і НФВ](docs/requirements/requirements.md)
- [Життєвий цикл і методологія](docs/requirements/process.md)
- [Модель архітектури (Structurizr DSL)](docs/architecture/workspace.dsl)
- [Журнал ADR](docs/architecture/adr/README.md)
- [Діаграми UML і C4 (PlantUML)](docs/architecture/uml)
- [Пояснювальна записка курсового проєкту](docs/coursework/README.md)
- [Робота з гілками і Branch Protection](CONTRIBUTING.md)

Перевірити модель: `structurizr-cli validate -workspace docs/architecture/workspace.dsl`

## C4: System Context

```mermaid
flowchart TB
    lead["<b>Team Lead / Developer</b><br/>[Person]<br/>Analyses the speed and stability<br/>of the team's software delivery"]
    admin["<b>Administrator</b><br/>[Person]<br/>Monitors data synchronisation<br/>and system health"]
    sys["<b>DORA Meter</b><br/>[Software System]<br/>Collects data from GitHub and<br/>calculates DORA metrics per repository"]
    gh["<b>GitHub</b><br/>[External System]<br/>REST API: workflow runs, commits,<br/>releases, issues; OAuth 2.0"]
    tg["<b>Telegram</b><br/>[External System]<br/>Delivers failure<br/>notifications"]

    lead -->|"Views metrics, compares<br/>repositories, exports CSV<br/>[HTTPS]"| sys
    admin -->|"Manages the system,<br/>views dashboards and alerts<br/>[HTTPS]"| sys
    sys -->|"Polls event history<br/>every 10 min<br/>[HTTPS, REST/JSON]"| gh
    sys -->|"Authenticates users<br/>[OAuth 2.0]"| gh
    sys -->|"Sends alerts<br/>[HTTPS, Bot API]"| tg
    tg -.->|"Notifications"| admin

    classDef person fill:#08427b,stroke:#052e56,color:#fff
    classDef system fill:#1168bd,stroke:#0b4884,color:#fff
    classDef ext fill:#999999,stroke:#6b6b6b,color:#fff
    class lead,admin person
    class sys system
    class gh,tg ext
```

## C4: Container

```mermaid
flowchart TB
    user["<b>Team Lead / Developer</b><br/>[Person]"]
    admin["<b>Administrator</b><br/>[Person]"]

    subgraph boundary["DORA Meter [Software System]"]
        direction TB
        proxy["<b>Reverse Proxy</b><br/>[Container: Caddy 2]<br/>TLS termination,<br/>request routing"]
        web["<b>Web App / API</b><br/>[Container: Python 3.12, FastAPI, Jinja2]<br/>Dashboard, comparison, CSV export,<br/>REST API, /metrics"]
        collector["<b>Collector</b><br/>[Container: Python 3.12, httpx, APScheduler]<br/>Polls the GitHub API on schedule,<br/>stores raw events"]
        calc["<b>Calculator</b><br/>[Container: Python 3.12, APScheduler]<br/>Applies ADR-001 rules,<br/>computes metrics per period"]
        db[("<b>Database</b><br/>[Container: PostgreSQL 16]<br/>Repositories, rules, deployments,<br/>commits, metric snapshots")]
        prom["<b>Prometheus</b><br/>[Container: Prometheus 3]<br/>Collects technical<br/>and DORA metrics"]
        graf["<b>Grafana</b><br/>[Container: Grafana 13]<br/>Dashboards and<br/>alert rules"]
    end

    gh["<b>GitHub</b><br/>[External System]<br/>REST API, OAuth 2.0"]
    tg["<b>Telegram</b><br/>[External System]"]

    user -->|"HTTPS :443"| proxy
    admin -->|"HTTPS :443"| proxy
    proxy -->|"HTTP :8000"| web
    proxy -->|"HTTP :3000"| graf
    web -->|"SQL, TCP :5432"| db
    web -->|"OAuth 2.0 [HTTPS]"| gh
    collector -->|"REST/JSON, ETag [HTTPS]"| gh
    collector -->|"SQL, TCP :5432"| db
    calc -->|"SQL, TCP :5432"| db
    prom -->|"Scrape /metrics [HTTP]"| web
    prom -->|"Scrape /metrics [HTTP]"| collector
    prom -->|"Scrape /metrics [HTTP]"| calc
    graf -->|"PromQL [HTTP :9090]"| prom
    graf -->|"Bot API [HTTPS]"| tg

    classDef person fill:#08427b,stroke:#052e56,color:#fff
    classDef cont fill:#438dd5,stroke:#2e6295,color:#fff
    classDef ext fill:#999999,stroke:#6b6b6b,color:#fff
    class user,admin person
    class proxy,web,collector,calc,db,prom,graf cont
    class gh,tg ext
    style boundary fill:#ffffff,stroke:#444,stroke-dasharray:6 4,color:#000
```

## Deployment View (4+1)

```mermaid
flowchart TB
    users(["Users<br/>[Web browser]"])

    subgraph gh["GitHub [Deployment Node: SaaS]"]
        direction TB
        ghapi["<b>GitHub REST API</b><br/>api.github.com"]
        actions["<b>GitHub Actions</b><br/>CI/CD pipeline"]
        ghcr["<b>GHCR</b><br/>Container Registry"]
    end

    subgraph az["Microsoft Azure, Denmark East [Deployment Node]"]
        direction TB
        subgraph vnet["VNet 10.10.0.0/16 · Subnet 10.10.1.0/24 · NSG: 443 from anywhere, 22 from admin IP only"]
            direction TB
            subgraph vm["VM Standard_B2s · Ubuntu 24.04 LTS · Docker Engine + Compose"]
                direction TB
                proxy["<b>caddy</b><br/>:80, :443<br/>network: frontend"]
                grafana["<b>grafana</b> :3000<br/>networks: frontend, monitoring"]
                web["<b>web</b> :8000<br/>networks: frontend, backend, monitoring"]
                collector["<b>collector</b><br/>networks: backend, egress, monitoring"]
                calc["<b>calculator</b><br/>networks: backend, monitoring"]
                pg[("<b>postgres</b> :5432<br/>network: backend (internal)<br/>volume pgdata")]
                prom["<b>prometheus</b> :9090<br/>+ node-exporter, cAdvisor<br/>network: monitoring"]
            end
        end
        blob[("<b>Storage Account</b><br/>Blob container: backups")]
    end

    users -->|"HTTPS :443"| proxy
    proxy --> web
    proxy --> grafana
    grafana -->|"PromQL"| prom
    prom -->|"scrape /metrics"| web
    web --> pg
    collector --> pg
    calc --> pg
    collector -->|"HTTPS, REST/JSON"| ghapi
    actions -->|"docker push"| ghcr
    actions -->|"SSH :22, Ansible"| vm
    ghcr -.->|"docker pull, HTTPS"| vm
    pg -.->|"pg_dump daily at 02:00"| blob

    classDef cont fill:#438dd5,stroke:#2e6295,color:#fff
    classDef ext fill:#999999,stroke:#6b6b6b,color:#fff
    classDef person fill:#08427b,stroke:#052e56,color:#fff
    class proxy,grafana,web,collector,calc,pg,prom cont
    class actions,ghcr,ghapi,blob ext
    class users person
    style gh fill:#f4f4f4,stroke:#444,color:#000
    style az fill:#f4f4f4,stroke:#444,color:#000
    style vnet fill:#ffffff,stroke:#444,stroke-dasharray:6 4,color:#000
    style vm fill:#eef4fb,stroke:#2e6295,color:#000
```
