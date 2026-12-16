# Input parameters. Values for one environment live in terraform.tfvars
# (git-ignored); terraform.tfvars.example shows every setting.

variable "subscription_id" {
  description = "Azure subscription ID (az account show --query id -o tsv)."
  type        = string

  validation {
    condition     = can(regex("^[0-9a-fA-F-]{36}$", var.subscription_id))
    error_message = "subscription_id must be a GUID."
  }
}

variable "project" {
  description = "Short project name, used as a prefix of resource names."
  type        = string
  default     = "dorameter"

  validation {
    condition     = can(regex("^[a-z][a-z0-9]{2,15}$", var.project))
    error_message = "project: 3-16 lowercase letters and digits."
  }
}

variable "environment" {
  description = "Environment name: lab, staging or prod."
  type        = string
  default     = "lab"

  validation {
    condition     = contains(["lab", "staging", "prod"], var.environment)
    error_message = "environment must be lab, staging or prod."
  }
}

variable "location" {
  description = "Azure region. Azure for Students allows only polandcentral, italynorth, germanywestcentral, austriaeast, denmarkeast (ADR-005)."
  type        = string
  default     = "denmarkeast"
}

variable "vnet_cidr" {
  description = "Address space of the virtual network."
  type        = string
  default     = "10.10.0.0/16"
}

variable "subnet_cidr" {
  description = "Subnet of the application VM, inside vnet_cidr."
  type        = string
  default     = "10.10.1.0/24"
}

variable "admin_ssh_cidrs" {
  description = "Addresses allowed to connect over SSH (port 22), e.g. [\"203.0.113.7/32\"]."
  type        = list(string)

  validation {
    condition     = length(var.admin_ssh_cidrs) > 0
    error_message = "At least one admin address is required."
  }

  validation {
    condition = alltrue([
      for c in var.admin_ssh_cidrs : can(cidrhost(c, 0)) && !contains(["0.0.0.0/0", "::/0"], c)
    ])
    error_message = "admin_ssh_cidrs must be valid CIDR blocks; SSH open to the whole internet is not allowed."
  }
}

variable "web_ports" {
  description = "TCP ports open to everyone for web traffic (Caddy: HTTP for the redirect and ACME, HTTPS)."
  type        = list(number)
  default     = [80, 443]
}

variable "vm_size" {
  description = "VM size (Deployment View: Standard_B2s, 2 vCPU, 4 GiB RAM)."
  type        = string
  default     = "Standard_B2s"
}

variable "os_disk_size_gb" {
  description = "OS disk size, GiB."
  type        = number
  default     = 30

  validation {
    condition     = var.os_disk_size_gb >= 30 && var.os_disk_size_gb <= 128
    error_message = "os_disk_size_gb must be between 30 and 128."
  }
}

variable "os_disk_type" {
  description = "Managed disk type of the OS disk."
  type        = string
  default     = "StandardSSD_LRS"
}

variable "admin_username" {
  description = "Administrator account created on the VM; Ansible connects as this user."
  type        = string
  default     = "azureuser"
}

variable "ssh_public_key_path" {
  description = "Public SSH key put on the VM (password login is disabled)."
  type        = string
  default     = "~/.ssh/dorameter_azure.pub"
}

variable "ssh_private_key_path" {
  description = "Matching private key; only its path is written to the Ansible inventory."
  type        = string
  default     = "~/.ssh/dorameter_azure"
}

variable "auto_shutdown_time" {
  description = "Daily VM shutdown time HHMM (Kyiv time), e.g. \"2300\". Needs Microsoft.DevTestLab/schedules, which denmarkeast does not offer, so it is off by default (ADR-005)."
  type        = string
  default     = null
  nullable    = true
}

variable "tags" {
  description = "Extra tags added to every resource."
  type        = map(string)
  default     = {}
}

variable "github_repository" {
  description = "GitHub repository (owner/name, exact case) whose CD job may log in to Azure through OIDC (lab 5)."
  type        = string
  default     = "but0wka/2026-2027-KRB-SE-51-Andrii-SHTOKALO"

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "github_repository must look like owner/name."
  }
}

# GitHub now puts the immutable numeric IDs of the owner and the repository
# into the OIDC subject (repo:owner@ID/name@ID:...), so a renamed or
# re-created repository with the same name cannot reuse the trust.
# IDs: gh api repos/OWNER/NAME --jq '.owner.id, .id'
variable "github_owner_id" {
  description = "Numeric ID of the repository owner, part of the GitHub OIDC subject (lab 5)."
  type        = number
  default     = 128791365
}

variable "github_repository_id" {
  description = "Numeric ID of the repository, part of the GitHub OIDC subject (lab 5)."
  type        = number
  default     = 1497999502
}

variable "github_environment" {
  description = "GitHub environment of the CD job; only jobs in it get an Azure token."
  type        = string
  default     = "production"
}
