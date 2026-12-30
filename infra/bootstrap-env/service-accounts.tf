# The environment's runtime and scheduled-job identities, each in its own project
# (EPC-023 F2) and with no key. This stack grants them nothing: the environment's stack
# grants each what its own resources need, beside those resources (STY-256, STY-267 D8).
resource "google_service_account" "this" {
  for_each = {
    editor-runtime = "Runs the editor and its API"
    public-runtime = "Runs the public read"
    migrate        = "Runs the database migrations"
    scheduler      = "Invokes the scheduled retention purge and clean-up jobs"
    output-cleanup = "Destroys unread platform operator outputs older than 12 hours"
  }

  account_id   = "${var.environment}-${each.key}"
  display_name = each.value

  depends_on = [google_project_service.this]
}

# Bootstrap-owned custom role for the scheduled unread-output clean-up job (STY-267 D6, D8).
# Never holds secretmanager.versions.access (cannot read outputs) or versions.add (cannot
# forge outputs). Bound to platform-operator-output alone in the environment stack.
resource "google_project_iam_custom_role" "output_cleanup" {
  project     = var.project_id
  role_id     = "roadmapsPlatformOutputCleaner"
  title       = "Roadmaps platform output cleaner"
  description = "Lists and destroys stale platform operator command outputs without reading or adding versions"
  permissions = [
    "secretmanager.versions.destroy",
    "secretmanager.versions.get",
    "secretmanager.versions.list",
  ]

  depends_on = [google_project_service.this]
}
