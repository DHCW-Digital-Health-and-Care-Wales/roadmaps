output "config" {
  description = "What the jobs' mounted file holds, none of it confidential. The stack outputs it too, so that a plan shows a change to it, which the secret's version hides."
  value       = local.config
}
