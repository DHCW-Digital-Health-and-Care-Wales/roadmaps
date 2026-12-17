variable "project_id" {
  description = "The project whose bootstrap bucket holds this stack's state."
  type        = string
  nullable    = false
}

variable "dns_name" {
  description = "The delegated apex from the project's private dns.tfvars.json."
  type        = string
  nullable    = false
}

variable "child_delegations" {
  description = "In prod, the pre-prod child label and its assigned nameservers."
  type        = map(list(string))
  default     = {}
  nullable    = false
}
