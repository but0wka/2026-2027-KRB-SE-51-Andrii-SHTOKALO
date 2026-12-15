# DORA Meter: infrastructure as code (lab 4, ADR-005).
# Versions of Terraform and providers. Exact provider builds are pinned in
# .terraform.lock.hcl, which is committed together with the code.

terraform {
  required_version = ">= 1.9"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 5.16"
    }
    local = {
      source  = "hashicorp/local"
      version = "~> 2.9"
    }
  }

  # State is kept locally for the lab (one engineer) and is never committed:
  # terraform.tfstate is listed in .gitignore. For team work the state moves to
  # an Azure Storage blob, which also locks it while someone runs apply
  # (ADR-005). To switch, create the storage account once and uncomment:
  #
  # backend "azurerm" {
  #   resource_group_name  = "rg-dorameter-tfstate"
  #   storage_account_name = "stdorametertfstate"
  #   container_name       = "tfstate"
  #   key                  = "lab.terraform.tfstate"
  #   use_azuread_auth     = true
  # }
}

# Authentication comes from the Azure CLI session (az login): no keys or
# passwords are stored in the code or in terraform.tfvars.
provider "azurerm" {
  features {
    resource_group {
      # terraform destroy refuses to delete a group that holds resources
      # created outside Terraform (protection against ClickOps leftovers)
      prevent_deletion_if_contains_resources = true
    }
  }

  subscription_id = var.subscription_id
}
