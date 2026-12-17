mock_provider "google" {}

variables {
  project_id = "example-project"
  zone_name  = "parent"
  dns_name   = "example.org."
}

run "only_the_two_issuers_at_the_apex_and_no_wildcards" {
  command = plan

  assert {
    condition = (
      google_dns_record_set.caa.project == var.project_id &&
      google_dns_record_set.caa.managed_zone == var.zone_name &&
      google_dns_record_set.caa.name == var.dns_name &&
      google_dns_record_set.caa.type == "CAA" &&
      toset(google_dns_record_set.caa.rrdatas) == toset([
        "0 issue \"pki.goog\"", "0 issue \"letsencrypt.org\"", "0 issuewild \";\""
      ])
    )
    error_message = "The zone must restrict issuance at its own apex and forbid wildcard certificates."
  }
}

run "each_child_has_its_own_referral_in_the_parent_zone" {
  command = plan

  variables {
    child_delegations = {
      first  = ["a.example.net.", "b.example.net."]
      second = ["c.example.net."]
    }
  }

  assert {
    condition = length(google_dns_record_set.child) == length(var.child_delegations) && alltrue([
      for label, servers in var.child_delegations :
      google_dns_record_set.child[label].managed_zone == var.zone_name &&
      google_dns_record_set.child[label].project == var.project_id &&
      google_dns_record_set.child[label].type == "NS" &&
      google_dns_record_set.child[label].name == "${label}.${var.dns_name}" &&
      toset(google_dns_record_set.child[label].rrdatas) == toset(servers)
    ])
    error_message = "Each child must delegate to exactly its own nameservers, in the parent project."
  }
}

run "a_relative_apex_is_refused" {
  command = plan
  variables {
    dns_name = "example.org"
  }
  expect_failures = [var.dns_name]
}

run "a_wildcard_apex_is_refused" {
  command = plan
  variables {
    dns_name = "*.example.org."
  }
  expect_failures = [var.dns_name]
}

run "a_child_outside_the_zone_is_refused" {
  command = plan
  variables {
    child_delegations = { "outside.example.net." = ["ns.example.net."] }
  }
  expect_failures = [var.child_delegations]
}

run "one_bad_nameserver_invalidates_the_referral" {
  command = plan
  variables {
    child_delegations = { child = ["ns.example.net.", "ns..example.net."] }
  }
  expect_failures = [var.child_delegations]
}

run "an_empty_referral_is_refused" {
  command = plan
  variables {
    child_delegations = { child = [] }
  }
  expect_failures = [var.child_delegations]
}
