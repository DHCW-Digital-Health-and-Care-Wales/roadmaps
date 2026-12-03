output "applied_commit" {
  description = "The commit this state was last applied from, which the next apply must descend from."
  value       = terraform_data.applied_commit.output
}
