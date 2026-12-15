# Інфраструктура як код (ЛР4)

Terraform створює в Azure мережу, групу безпеки і віртуальну машину за схемою Deployment View з ЛР1. Ansible перетворює чисту Ubuntu 24.04 на сервер, готовий приймати контейнери DORA Meter. Рішення і розподіл ролей описано в [ADR-005](../docs/architecture/adr/ADR-005-iac-provider-state-and-responsibilities.md).

```
infra/
├── terraform/
│   ├── providers.tf              версії Terraform і провайдерів, backend (закоментований)
│   ├── variables.tf              параметри з валідацією
│   ├── main.tf                   RG, VNet, Subnet, NSG, Public IP, NIC, VM, автовимкнення (опційно), inventory
│   ├── outputs.tf                public_ip, fqdn, ssh_command, app_url, ...
│   ├── templates/inventory.ini.tftpl
│   ├── terraform.tfvars.example  шаблон значень (сам terraform.tfvars у .gitignore)
│   └── .terraform.lock.hcl       зафіксовані збірки провайдерів
└── ansible/
    ├── ansible.cfg, requirements.yml, site.yml
    ├── group_vars/webservers.yml
    ├── inventory.ini.example     (inventory.ini генерує Terraform)
    └── roles/
        ├── base/       оновлення пакетів, часовий пояс, автооновлення безпеки, перезавантаження за потреби
        ├── security/   ufw, fail2ban, посилення sshd
        ├── docker/     офіційний репозиторій Docker, Engine + Compose plugin, daemon.json
        └── app_user/   користувач dorameter у групі docker, каталоги /opt/dorameter
```

## Розгортання з нуля

### 1. Інструменти (macOS)

```bash
brew tap hashicorp/tap
brew install hashicorp/tap/terraform azure-cli ansible
terraform version     # >= 1.9
ansible --version     # ansible-core >= 2.15
```

### 2. Доступ до Azure і SSH-ключ

```bash
az login                                    # вхід у браузері, підписка Azure for Students
az account show --query id -o tsv           # ID підписки
ssh-keygen -t ed25519 -f ~/.ssh/dorameter_azure -C dorameter-azure
curl -s https://ifconfig.me                 # ваша публічна IP-адреса для SSH
```

### 3. Terraform: мережа і віртуальна машина

```bash
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars   # subscription_id, admin_ssh_cidrs = ["<IP>/32"]
# Azure for Students дозволяє лише polandcentral, italynorth, germanywestcentral,
# austriaeast, denmarkeast; за замовчуванням denmarkeast (ADR-005)
terraform init        # завантажує провайдери за .terraform.lock.hcl
terraform fmt         # форматування
terraform validate    # перевірка синтаксису і типів
terraform plan -out=lab4.tfplan
terraform apply lab4.tfplan
terraform output      # public_ip, ssh_command, ...
```

`terraform apply` також записує `infra/ansible/inventory.ini` з адресою нової ВМ.

### 4. Ansible: налаштування сервера

```bash
cd ../ansible
ansible-galaxy collection install -r requirements.yml
ansible webservers -m ansible.builtin.ping   # перевірка SSH і Python
ansible-playbook site.yml                    # перший запуск: changed > 0
ansible-playbook site.yml                    # другий запуск: changed=0
```

### 5. Перевірка

```bash
ssh -i ~/.ssh/dorameter_azure azureuser@<public_ip>
docker version && docker compose version
sudo ufw status verbose
sudo fail2ban-client status sshd
id dorameter                                 # groups: dorameter docker
ls -ld /opt/dorameter
```

Ззовні мають відповідати лише 22 (з вашої адреси), 80 і 443; порт 5432 закритий:

```bash
nc -vz -w 3 <public_ip> 22     # succeeded
nc -vz -w 3 <public_ip> 5432   # timed out
```

### 6. Видалення

```bash
cd infra/terraform
terraform destroy   # видаляє всі ресурси групи rg-dorameter-lab
```

Щоб лише зупинити ВМ і не платити за обчислення (диск і IP оплачуються далі, адреса статична):

```bash
az vm deallocate -g rg-dorameter-lab -n vm-dorameter-lab-app
az vm start      -g rg-dorameter-lab -n vm-dorameter-lab-app
```

## Перевірки в CI

Job `Lint IaC (Terraform, Ansible)` у [ci.yml](../.github/workflows/ci.yml): `terraform fmt -check`, `terraform validate`, `ansible-playbook --syntax-check`, `ansible-lint` (профіль production). Помилки конфігурації Terraform (відкриті порти, паролі на ВМ) шукає Trivy в job `Security scan`.
