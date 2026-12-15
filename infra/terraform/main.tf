# Resources of the Deployment View (lab 1): one VM in a private network behind
# a network security group. Containers of the application run on this VM in
# Docker Compose; Ansible prepares the OS (infra/ansible), Terraform only
# creates the cloud resources (ADR-005).

locals {
  name = "${var.project}-${var.environment}"

  tags = merge({
    project     = var.project
    environment = var.environment
    managed_by  = "terraform"
    repository  = "github.com/but0wka/2026-2027-KRB-SE-51-Andrii-SHTOKALO"
  }, var.tags)
}

resource "azurerm_resource_group" "main" {
  name     = "rg-${local.name}"
  location = var.location
  tags     = local.tags
}

# ------------------------------------------------------------------ network

resource "azurerm_virtual_network" "main" {
  name                = "vnet-${local.name}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  address_space       = [var.vnet_cidr]
  tags                = local.tags
}

resource "azurerm_subnet" "app" {
  name                 = "snet-app"
  resource_group_name  = azurerm_resource_group.main.name
  virtual_network_name = azurerm_virtual_network.main.name
  address_prefixes     = [var.subnet_cidr]

  lifecycle {
    # The subnet refers to its VNet by name only. When the VNet is recreated
    # (e.g. in another region) the name stays the same, so without this rule
    # Terraform would not notice that Azure deleted the subnet with it.
    replace_triggered_by = [azurerm_virtual_network.main.id]
  }
}

# Least privilege: SSH only from the admin addresses, web ports from anywhere,
# everything else is denied explicitly. PostgreSQL (5432), the web service
# (8000) and other internal ports are never published (ADR-003), and even if
# a container published one by mistake, this rule would drop the traffic.
resource "azurerm_network_security_group" "app" {
  name                = "nsg-${local.name}-app"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.tags

  security_rule {
    name                       = "AllowSshFromAdmin"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefixes    = var.admin_ssh_cidrs
    destination_address_prefix = var.subnet_cidr
  }

  # Public web traffic is the purpose of this server (Caddy on 80/443),
  # so the Trivy rule "no ingress from any address" is waived for it only.
  # trivy:ignore:AVD-AZU-0047
  security_rule {
    name                       = "AllowWebFromInternet"
    priority                   = 110
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_ranges    = [for p in var.web_ports : tostring(p)]
    source_address_prefix      = "Internet"
    destination_address_prefix = var.subnet_cidr
  }

  # Overrides the Azure default rule that allows any traffic inside the VNet.
  security_rule {
    name                       = "DenyAllOtherInbound"
    priority                   = 4000
    direction                  = "Inbound"
    access                     = "Deny"
    protocol                   = "*"
    source_port_range          = "*"
    destination_port_range     = "*"
    source_address_prefix      = "*"
    destination_address_prefix = "*"
  }
}

resource "azurerm_subnet_network_security_group_association" "app" {
  subnet_id                 = azurerm_subnet.app.id
  network_security_group_id = azurerm_network_security_group.app.id
}

resource "azurerm_public_ip" "app" {
  name                = "pip-${local.name}-app"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  allocation_method   = "Static"
  sku                 = "Standard"
  domain_name_label   = local.name
  tags                = local.tags
}

# The VM is the only entry point of the system (no load balancer or bastion in
# the single-VM layout of ADR-005), so its interface needs a public address;
# the NSG below limits what can reach it.
# trivy:ignore:AVD-AZU-0076
resource "azurerm_network_interface" "app" {
  name                = "nic-${local.name}-app"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.tags

  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.app.id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.app.id
  }
}

# The same rules on the interface as on the subnet: the VM stays protected
# even if it is moved to another subnet.
resource "azurerm_network_interface_security_group_association" "app" {
  network_interface_id      = azurerm_network_interface.app.id
  network_security_group_id = azurerm_network_security_group.app.id
}

# ---------------------------------------------------------------- compute

resource "azurerm_linux_virtual_machine" "app" {
  name                  = "vm-${local.name}-app"
  computer_name         = "${var.project}-app"
  location              = azurerm_resource_group.main.location
  resource_group_name   = azurerm_resource_group.main.name
  size                  = var.vm_size
  network_interface_ids = [azurerm_network_interface.app.id]
  tags                  = local.tags

  admin_username                  = var.admin_username
  disable_password_authentication = true

  admin_ssh_key {
    username   = var.admin_username
    public_key = file(pathexpand(var.ssh_public_key_path))
  }

  # Trusted Launch: Secure Boot and a virtual TPM protect the boot chain
  secure_boot_enabled = true
  vtpm_enabled        = true

  os_disk {
    name                 = "osdisk-${local.name}-app"
    caching              = "ReadWrite"
    storage_account_type = var.os_disk_type
    disk_size_gb         = var.os_disk_size_gb
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = "latest"
  }

  # Serial console and screenshots of the boot process (managed storage)
  boot_diagnostics {}

  lifecycle {
    # A newer Ubuntu image must not recreate a running server; OS updates
    # are applied by Ansible instead.
    ignore_changes = [source_image_reference[0].version]
  }
}

resource "azurerm_dev_test_global_vm_shutdown_schedule" "app" {
  count = var.auto_shutdown_time == null ? 0 : 1

  virtual_machine_id    = azurerm_linux_virtual_machine.app.id
  location              = azurerm_resource_group.main.location
  enabled               = true
  daily_recurrence_time = var.auto_shutdown_time
  timezone              = "FLE Standard Time"
  tags                  = local.tags

  notification_settings {
    enabled = false
  }
}

# ------------------------------------------------------ handover to Ansible

# The only link between the two tools: Terraform writes the inventory with
# the address of the server it has just created, Ansible reads it.
resource "local_file" "ansible_inventory" {
  filename        = "${path.module}/../ansible/inventory.ini"
  file_permission = "0644"
  content = templatefile("${path.module}/templates/inventory.ini.tftpl", {
    host             = azurerm_linux_virtual_machine.app.computer_name
    public_ip        = azurerm_public_ip.app.ip_address
    admin_username   = var.admin_username
    private_key_path = var.ssh_private_key_path
    environment      = var.environment
    app_domain       = azurerm_public_ip.app.fqdn
  })
}
