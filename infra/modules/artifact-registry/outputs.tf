output "url" {
  description = "The repository's Docker host and path, `<region>-docker.pkg.dev/<project>/<repository>`."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.this.repository_id}"
}

output "name" {
  description = "The repository's name."
  value       = google_artifact_registry_repository.this.name
}

output "writers" {
  description = "The members granted write."
  value       = toset([for m in google_artifact_registry_repository_iam_member.writer : m.member])
}

output "readers" {
  description = "The members granted read."
  value       = toset([for m in google_artifact_registry_repository_iam_member.reader : m.member])
}
