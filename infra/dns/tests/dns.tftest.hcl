mock_provider "google" {
  mock_resource "google_dns_managed_zone" {
    defaults = {
      name_servers = ["a.example.net.", "b.example.net.", "c.example.net.", "d.example.net."]
    }
  }
}

variables {
  project_id = "example-project"
  dns_name   = "child.example.org."
}

run "child" {
  command = apply

  assert {
    condition     = output.dns_name == var.dns_name && length(output.name_servers) == 4 && length(module.zone.child_delegations) == 0
    error_message = "The leaf zone must return its assigned nameservers without delegating further."
  }
}

run "parent_delegates_to_the_servers_returned_by_the_child" {
  command   = plan
  state_key = "parent"

  variables {
    dns_name          = "example.org."
    child_delegations = { child = run.child.name_servers }
  }

  assert {
    condition     = toset(module.zone.child_delegations[run.child.dns_name]) == toset(run.child.name_servers)
    error_message = "The parent must publish the child's assigned nameservers at the child's apex."
  }
}
