workspace "DORA Meter" "Tool for automated measurement of DORA metrics" {

    model {
        lead = person "Team Lead / Developer" "Analyses the speed and stability of software delivery"
        admin = person "Administrator" "Monitors data synchronisation and system health"

        github = softwareSystem "GitHub" "REST API and OAuth 2.0" "External"
        telegram = softwareSystem "Telegram" "Delivers failure notifications" "External"

        dora = softwareSystem "DORA Meter" "Collects data from GitHub and calculates DORA metrics" {
            proxy = container "Reverse Proxy" "TLS termination, request routing" "Caddy 2"
            web = container "Web App / API" "Dashboard, comparison, CSV export, REST API, /metrics" "Python 3.12, FastAPI, Jinja2"
            collector = container "Collector" "Polls the GitHub API on schedule, stores raw events" "Python 3.12, httpx, APScheduler"
            calculator = container "Calculator" "Applies ADR-001 rules, computes metrics per period" "Python 3.12, APScheduler"
            db = container "Database" "Repositories, rules, deployments, commits, metric snapshots" "PostgreSQL 16" "Database"
            prometheus = container "Prometheus" "Collects technical and DORA metrics" "Prometheus 3"
            grafana = container "Grafana" "Dashboards and alert rule" "Grafana 12"
        }

        lead -> proxy "Views metrics, compares repositories" "HTTPS :443"
        admin -> proxy "Manages the system, views dashboards" "HTTPS :443"
        proxy -> web "Proxies requests" "HTTP :8000"
        proxy -> grafana "Proxies requests" "HTTP :3000"
        web -> db "Reads metrics, stores settings" "SQL, TCP :5432"
        web -> github "Authenticates users" "OAuth 2.0, HTTPS"
        collector -> github "Polls workflow runs, commits, releases" "REST/JSON, HTTPS"
        collector -> db "Writes raw events" "SQL, TCP :5432"
        calculator -> db "Reads events, writes metric snapshots" "SQL, TCP :5432"
        prometheus -> web "Scrape /metrics" "HTTP"
        prometheus -> collector "Scrape /metrics" "HTTP"
        prometheus -> calculator "Scrape /metrics" "HTTP"
        grafana -> prometheus "PromQL queries" "HTTP :9090"
        grafana -> telegram "Sends alerts" "Bot API, HTTPS"

        production = deploymentEnvironment "Production" {
            deploymentNode "Microsoft Azure" "Poland Central" "Azure" {
                deploymentNode "VNet 10.10.0.0/16" "Subnet 10.10.1.0/24, NSG: 443 from anywhere, 22 from admin IP only" "Azure Virtual Network" {
                    deploymentNode "VM Standard_B2s" "" "Ubuntu 24.04 LTS" {
                        deploymentNode "Docker Engine" "" "Docker + Compose" {
                            containerInstance proxy
                            containerInstance web
                            containerInstance collector
                            containerInstance calculator
                            containerInstance db
                            containerInstance prometheus
                            containerInstance grafana
                        }
                    }
                }
                deploymentNode "Storage Account" "Daily pg_dump backups" "Azure Blob Storage" {
                    infrastructureNode "backups" "Blob container with database backups"
                }
            }
            deploymentNode "GitHub" "" "SaaS" {
                infrastructureNode "GitHub Actions" "CI/CD pipeline"
                infrastructureNode "GHCR" "Docker image registry"
            }
        }
    }

    views {
        systemContext dora "SystemContext" {
            include *
            autoLayout tb
        }
        container dora "Containers" {
            include *
            autoLayout tb
        }
        deployment dora production "Deployment" {
            include *
            autoLayout tb
        }
        styles {
            element "Person" {
                shape Person
                background #08427b
                color #ffffff
            }
            element "Software System" {
                background #1168bd
                color #ffffff
            }
            element "External" {
                background #999999
                color #ffffff
            }
            element "Container" {
                background #438dd5
                color #ffffff
            }
            element "Database" {
                shape Cylinder
            }
        }
    }
}
