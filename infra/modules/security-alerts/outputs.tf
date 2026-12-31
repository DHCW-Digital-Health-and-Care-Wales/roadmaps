output "notification_channels" {
  description = "Created email notification channel resource IDs, keyed by their non-sensitive label."
  value       = { for k, c in google_monitoring_notification_channel.email : k => c.id }
}

output "alert_policies" {
  description = "Declared log-matched guard alert policies, keyed by short alert name."
  value = {
    for k, p in google_monitoring_alert_policy.guard : k => {
      display_name = p.display_name
      filter       = p.conditions[0].condition_matched_log[0].filter
    }
  }
}
