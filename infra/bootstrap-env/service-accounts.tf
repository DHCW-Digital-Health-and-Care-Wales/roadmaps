# The environment's runtime identities, each in its own project (EPC-023 F2) and with no
# key. This stack grants them nothing: the environment's stack grants each what its own
# resources need, beside those resources (STY-256).
resource "google_service_account" "this" {
  for_each = {
    editor-runtime = "Runs the editor and its API"
    public-runtime = "Runs the public read"
    migrate        = "Runs the database migrations"
  }

  account_id   = "${var.environment}-${each.key}"
  display_name = each.value

  depends_on = [google_project_service.this]
}
