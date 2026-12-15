output "public_ip" {
  description = "Public IP address of the application VM."
  value       = azurerm_public_ip.app.ip_address
}

output "fqdn" {
  description = "DNS name of the public IP (<name>.<region>.cloudapp.azure.com)."
  value       = azurerm_public_ip.app.fqdn
}

output "ssh_command" {
  description = "Command to log in to the VM."
  value       = "ssh -i ${var.ssh_private_key_path} ${var.admin_username}@${azurerm_public_ip.app.ip_address}"
}

output "app_url" {
  description = "Address of the web interface once the stack is deployed (lab 5)."
  value       = "https://${azurerm_public_ip.app.fqdn}"
}

output "resource_group" {
  description = "Resource group that holds everything created by this configuration."
  value       = azurerm_resource_group.main.name
}

output "vnet_id" {
  description = "ID of the virtual network."
  value       = azurerm_virtual_network.main.id
}

output "nsg_id" {
  description = "ID of the network security group of the app subnet."
  value       = azurerm_network_security_group.app.id
}

output "ansible_inventory" {
  description = "Inventory file generated for Ansible."
  value       = abspath(local_file.ansible_inventory.filename)
}

# Values for the GitHub environment "production" of the CD workflow (lab 5).
# They are identifiers, not secrets: without a GitHub OIDC token of this
# repository they give no access.
output "github_deploy_client_id" {
  description = "AZURE_CLIENT_ID for azure/login in the CD workflow."
  value       = azurerm_user_assigned_identity.github_deploy.client_id
}

output "azure_tenant_id" {
  description = "AZURE_TENANT_ID for azure/login in the CD workflow."
  value       = data.azurerm_client_config.current.tenant_id
}

output "nsg_name" {
  description = "NSG in which the CD job opens SSH for its runner."
  value       = azurerm_network_security_group.app.name
}
