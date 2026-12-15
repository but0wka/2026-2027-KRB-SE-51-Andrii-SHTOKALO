# Identity of the CD pipeline (lab 5, ADR-006).
#
# GitHub Actions logs in to Azure with OpenID Connect: GitHub issues a short
# lived token for the job, Azure trusts it through the federated credential
# below and returns an access token for this managed identity. No client secret
# or password is stored anywhere. The only thing the identity may do is edit
# security rules of the application NSG: during a deployment the job opens
# SSH for the address of its runner and closes it again at the end.

data "azurerm_client_config" "current" {}

locals {
  github_owner     = split("/", var.github_repository)[0]
  github_repo_name = split("/", var.github_repository)[1]
}

resource "azurerm_user_assigned_identity" "github_deploy" {
  name                = "id-${local.name}-github-deploy"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.tags
}

# Only jobs of this repository that run in the protected GitHub environment
# (deployment branch: main) receive a token Azure accepts.
resource "azurerm_federated_identity_credential" "github_environment" {
  name                      = "github-${var.github_environment}"
  user_assigned_identity_id = azurerm_user_assigned_identity.github_deploy.id
  audience                  = ["api://AzureADTokenExchange"]
  issuer                    = "https://token.actions.githubusercontent.com"
  subject                   = "repo:${local.github_owner}@${var.github_owner_id}/${local.github_repo_name}@${var.github_repository_id}:environment:${var.github_environment}"
}

# Least privilege: a custom role with the NSG rule operations only, instead of
# the built-in Network Contributor that could change the whole network.
resource "azurerm_role_definition" "nsg_rule_editor" {
  name        = "${local.name} NSG rule editor"
  scope       = azurerm_resource_group.main.id
  description = "Read the application NSG and add or remove its security rules (CD pipeline, ADR-006)."

  permissions {
    actions = [
      "Microsoft.Network/networkSecurityGroups/read",
      "Microsoft.Network/networkSecurityGroups/securityRules/read",
      "Microsoft.Network/networkSecurityGroups/securityRules/write",
      "Microsoft.Network/networkSecurityGroups/securityRules/delete",
    ]
    not_actions = []
  }

  assignable_scopes = [azurerm_resource_group.main.id]
}

resource "azurerm_role_assignment" "github_deploy_nsg" {
  scope              = azurerm_network_security_group.app.id
  role_definition_id = azurerm_role_definition.nsg_rule_editor.role_definition_resource_id
  principal_id       = azurerm_user_assigned_identity.github_deploy.principal_id
  principal_type     = "ServicePrincipal"
  description        = "GitHub Actions CD opens SSH for its runner during a deployment"
}
