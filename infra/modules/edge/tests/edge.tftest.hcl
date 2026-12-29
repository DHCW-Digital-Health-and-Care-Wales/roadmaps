# The edge with a mocked provider. Every limit below is a placeholder of one digit, each its
# own so that a crossed wire shows, and every interval one Google refuses: a real limit is
# never committed (docs/operations/google-cloud-hosting.md).
mock_provider "google" {
  mock_resource "google_certificate_manager_dns_authorization" {
    defaults = { dns_resource_record = [{ name = "_acme-challenge.example.", type = "CNAME", data = "proof.example." }] }
  }
}

override_data {
  target = data.google_dns_managed_zone.this
  values = { dns_name = "pre-prod.example." }
}

variables {
  project_id  = "example-project"
  region      = "europe-west2"
  dns_zone    = "roadmaps"
  editor      = { host = "editor.pre-prod.example", service = "roadmaps" }
  public_read = { host = "public.pre-prod.example", service = "roadmaps-public" }
  rate_limits = {
    sign_in           = { count = 1, interval_sec = 5 }
    callback          = { count = 2, interval_sec = 6 }
    invitation_lookup = { count = 3, interval_sec = 7 }
    editor            = { count = 4, interval_sec = 8 }
    public_read       = { count = 5, interval_sec = 9 }
  }
}

run "each_policy_refuses_the_probes_then_limits_then_denies" {
  command = plan

  assert {
    condition = {
      for name, policy in google_compute_security_policy.this : name => [
        for priority in sort([for r in policy.rule : format("%010d", r.priority)]) : [
          for r in policy.rule : join(" ", compact([
            r.action,
            one(r.match[0].expr[*].expression),
            join(",", flatten([for c in r.match[0].config : c.src_ip_ranges])),
            join("", [for o in r.rate_limit_options : "${o.enforce_on_key} ${o.rate_limit_threshold[0].count}/${o.rate_limit_threshold[0].interval_sec} ${o.exceed_action}"]),
            r.preview ? "preview" : "",
          ])) if format("%010d", r.priority) == priority
        ][0]
      ]
      } == {
      editor = [
        "deny(404) request.path.urlDecode().startsWith('/health') || request.path.urlDecode().startsWith('/ready')",
        "throttle request.path.urlDecode().startsWith('/api/v1/auth/sign-in') IP 1/5 deny(429)",
        "throttle request.path.urlDecode().startsWith('/api/v1/auth/callback/') IP 2/6 deny(429)",
        "throttle request.path.urlDecode().startsWith('/api/v1/invitations/lookup') IP 3/7 deny(429)",
        "throttle * IP 4/8 deny(429)",
        "deny(404) *",
      ]
      public-read = [
        "deny(404) request.path.urlDecode().startsWith('/health') || request.path.urlDecode().startsWith('/ready')",
        "throttle * IP 5/9 deny(429)",
        "deny(404) *",
      ]
      deny = ["deny(404) *"]
    }
    error_message = "In order: the probes, each route's own limit, the host's ceiling, then refusal, none only previewed (STY-257 S2, S3)."
  }
}

run "a_virtual_patch_comes_before_every_limit" {
  command = plan

  variables {
    virtual_patches = [
      { expression = "request.path.contains('first')", preview = true },
      { expression = "request.path.contains('second')", preview = false },
    ]
  }

  assert {
    condition = alltrue([
      for name in ["editor", "public-read"] : [
        for priority in sort([for r in google_compute_security_policy.this[name].rule : format("%010d", r.priority)]) : [
          for r in google_compute_security_policy.this[name].rule :
          strcontains(r.description, "patch") ? "${r.match[0].expr[0].expression} ${r.preview}" : r.action
          if format("%010d", r.priority) == priority
        ][0]
      ]
      == concat(
        ["deny(404)", "request.path.contains('first') true", "request.path.contains('second') false"],
        [for limit in range(name == "editor" ? 4 : 1) : "throttle"],
        ["deny(404)"],
      )
    ])
    error_message = "A throttle lets through what it does not refuse, so a patch after one would not run (STY-120 D12)."
  }
}

run "a_virtual_patch_that_would_match_everything_is_refused" {
  command = plan

  variables {
    virtual_patches = [{ expression = null, preview = false }]
  }

  expect_failures = [var.virtual_patches]
}

run "a_virtual_patch_with_a_capture_group_is_refused" {
  command = plan

  variables {
    virtual_patches = [{ expression = "request.path.matches('^/v([0-9]?)/')", preview = true }]
  }

  expect_failures = [google_compute_security_policy.this]
}

run "a_virtual_patch_with_a_named_capture_group_is_refused" {
  command = plan

  variables {
    virtual_patches = [{ expression = "request.path.matches ('^/(?<route>foo|bar)')", preview = true }]
  }

  expect_failures = [google_compute_security_policy.this]
}

run "a_virtual_patch_with_a_raw_or_quoted_capture_group_is_refused" {
  command = plan

  variables {
    virtual_patches = [{ expression = "request.path.matches(r'^/items\\Q[\\E(foo|bar)\\Q]\\E')", preview = true }]
  }

  expect_failures = [google_compute_security_policy.this]
}

run "a_virtual_patch_with_a_double_quoted_capture_group_is_refused" {
  command = plan

  variables {
    virtual_patches = [{ expression = "request.path.matches(\"^/(foo|bar)\")", preview = true }]
  }

  expect_failures = [google_compute_security_policy.this]
}

run "a_virtual_patch_with_a_raw_double_quoted_capture_group_is_refused" {
  command = plan

  variables {
    virtual_patches = [{ expression = "request.path.matches(R\"^/(foo|bar)\")", preview = true }]
  }

  expect_failures = [google_compute_security_policy.this]
}

run "a_virtual_patch_with_non_capturing_and_literal_parentheses_is_accepted" {
  command = plan

  variables {
    virtual_patches = [
      { expression = "request.path.matches(r'^/(?:a|b)\\(c\\)[(]')", preview = true },
      { expression = "request.path.matches('a\\\\(b')", preview = true },
      { expression = "request.path.matches(r'^/\\Qfoo(bar)\\E')", preview = true },
      { expression = "request.path.matches('^/[[:alnum:]()]+')", preview = true },
      { expression = "request.path.matches('^/[[:space:](]select')", preview = true },
      { expression = "request.path.matches('(?i:(?:sub\\.)?test\\.example\\.com)')", preview = true },
    ]
  }
}

run "only_the_two_named_hosts_reach_a_service" {
  command = apply

  assert {
    condition     = length(google_iap_web_backend_service_iam_binding.accessor) == 0 && alltrue([for b in google_compute_backend_service.this : length(b.iap) == 0])
    error_message = "With no allow-list the edge must have no IAP."
  }
  assert {
    condition = {
      for m in google_compute_url_map.https.path_matcher :
      one([for r in google_compute_url_map.https.host_rule : one(r.hosts) if r.path_matcher == m.name]) => m.default_service
      } == {
      "editor.pre-prod.example" = google_compute_backend_service.this["editor"].id
      "public.pre-prod.example" = google_compute_backend_service.this["public-read"].id
    }
    error_message = "Each host reaches its own backend (STY-120 D10)."
  }
  assert {
    condition     = google_compute_url_map.https.default_service == google_compute_backend_service.this["deny"].id
    error_message = "Every other host reaches the backend that refuses."
  }
  assert {
    condition = {
      for name, b in google_compute_backend_service.this : name => [
        one([for n in google_compute_region_network_endpoint_group.this : n.cloud_run[0].service if n.id == one(b.backend).group]),
        one([for policy, p in google_compute_security_policy.this : policy if p.id == b.security_policy]),
      ]
      } == {
      editor      = ["roadmaps", "editor"]
      public-read = ["roadmaps-public", "public-read"]
      deny        = ["roadmaps-public", "deny"]
    }
    error_message = "Each backend has its own service and its own policy."
  }
}

run "only_named_hosts_use_iap_and_neither_is_cached" {
  command = apply

  variables {
    temporary_iap_members = ["user:developer@wales.nhs.uk", "user:operator@wales.nhs.uk"]
  }

  assert {
    condition = (
      { for name, b in google_compute_backend_service.this : name => [for i in b.iap : i.enabled] }
      == { editor = [true], public-read = [true], deny = [] }
      && alltrue([for b in google_compute_backend_service.this : !b.enable_cdn && length(b.cdn_policy) == 0])
    )
    error_message = "Only the serving backends use IAP, which cannot coexist with Cloud CDN."
  }
  assert {
    condition = (
      keys(google_iap_web_backend_service_iam_binding.accessor) == ["editor", "public-read"]
      && alltrue([for name, grant in google_iap_web_backend_service_iam_binding.accessor :
        grant.web_backend_service == name && grant.role == "roles/iap.httpsResourceAccessor" && grant.members == var.temporary_iap_members
      ])
    )
    error_message = "Both hosts must admit exactly the people named, and deny must have no grant."
  }
}

# Check the desired configuration after the mock apply. The mock does not suppress IAP diffs.
run "the_public_read_alone_is_cached_and_never_stale" {
  command = plan

  assert {
    condition = (
      length(google_iap_web_backend_service_iam_binding.accessor) == 0
      && alltrue([for b in google_compute_backend_service.this : length(b.iap) == 0])
      && google_compute_backend_service.this["public-read"].enable_cdn
    )
    error_message = "The mock must plan neither IAP grants nor blocks and restore Cloud CDN. Live IAP needs the runbook disable step."
  }
  assert {
    condition     = [for name, b in google_compute_backend_service.this : name if b.enable_cdn || length(b.cdn_policy) > 0] == ["public-read"]
    error_message = "No answer of the editor's is ever cached, nor a refusal."
  }
  assert {
    condition = [
      for c in google_compute_backend_service.this["public-read"].cdn_policy :
      [c.cache_mode, c.serve_while_stale, c.cache_key_policy[0].include_query_string]
    ] == [["USE_ORIGIN_HEADERS", 0, false]]
    error_message = "The API's own five minutes, nothing served stale, and one entry whatever the query string (STY-120 D7)."
  }
}

run "what_the_restricted_bucket_takes_the_default_one_leaves" {
  command = plan

  assert {
    condition = (
      google_logging_project_sink.requests.filter == google_logging_project_exclusion.requests.filter
      && strcontains(google_logging_project_sink.requests.filter, "resource.type=\"http_load_balancer\"")
      && strcontains(google_logging_project_sink.requests.filter, "log_id(\"run.googleapis.com/requests\")")
    )
    error_message = "Both streams go to the restricted bucket and neither to _Default (STY-120 D14)."
  }
  assert {
    condition     = alltrue([for b in google_compute_backend_service.this : b.log_config[0].enable && b.log_config[0].sample_rate == 1])
    error_message = "Every backend logs every request, the one that refuses unknown hosts included."
  }
  assert {
    condition     = length(google_logging_log_view_iam_binding.readers.members) == 0
    error_message = "With nobody named, nobody has a standing right to read them."
  }
}

run "the_named_readers_are_the_only_ones" {
  command = plan

  variables {
    request_log_readers = ["group:operators@example.com"]
  }

  assert {
    condition = [
      for b in [google_logging_log_view_iam_binding.readers] : [b.bucket, b.name, b.role, one(b.members)]
    ] == [["request-logs", "_AllLogs", "roles/logging.viewAccessor", "group:operators@example.com"]]
    error_message = "The readers are bound to this bucket's view, not to the project."
  }
}

run "a_host_at_the_zone_apex_is_refused" {
  command = plan

  variables {
    public_read = { host = "pre-prod.example", service = "roadmaps-public" }
  }

  expect_failures = [google_dns_record_set.host["public-read"]]
}

run "a_wildcard_host_is_refused" {
  command = plan

  variables {
    editor = { host = "*.pre-prod.example", service = "roadmaps" }
  }

  expect_failures = [var.editor]
}

run "a_host_that_is_not_a_bare_name_is_refused" {
  command = plan

  variables {
    public_read = { host = "https://public.pre-prod.example", service = "roadmaps-public" }
  }

  expect_failures = [var.public_read]
}

run "one_host_for_both_is_refused" {
  command = plan

  variables {
    public_read = { host = "editor.pre-prod.example", service = "roadmaps-public" }
  }

  expect_failures = [var.public_read]
}

run "a_limit_of_nothing_is_refused" {
  command = plan

  variables {
    rate_limits = merge(var.rate_limits, { sign_in = { count = 0, interval_sec = 5 } })
  }

  expect_failures = [var.rate_limits]
}

run "a_missing_limit_is_refused" {
  command = plan

  variables {
    rate_limits = merge(var.rate_limits, { public_read = null })
  }

  expect_failures = [var.rate_limits]
}

run "a_reader_that_is_everyone_is_refused" {
  command = plan

  variables {
    request_log_readers = ["domain:example.com"]
  }

  expect_failures = [var.request_log_readers]
}

run "allow_the_workspace_domain_alone_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:wales.nhs.uk"]
  }
  assert {
    condition = alltrue([
      for name in ["editor", "public-read"] : google_iap_web_backend_service_iam_binding.accessor[name].members == var.temporary_iap_members
    ])
    error_message = "Both backends must grant access to exactly the requested members."
  }
}

run "allow_the_workspace_domain_and_a_user_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:wales.nhs.uk", "user:operator@wales.nhs.uk"]
  }
  assert {
    condition = alltrue([
      for name in ["editor", "public-read"] : google_iap_web_backend_service_iam_binding.accessor[name].members == var.temporary_iap_members
    ])
    error_message = "Both backends must grant access to exactly the requested members."
  }
}

run "refuse_everyone_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "allUsers"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_all_signed_in_users_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "allAuthenticatedUsers"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_another_domain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:wales.nhs.uk", "domain:example.com"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_an_uppercase_domain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:WALES.NHS.UK"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_a_subdomain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:sub.wales.nhs.uk"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_a_suffix_domain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["domain:wales.nhs.uk.example.com"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_a_group_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "group:developers@wales.nhs.uk"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_uppercase_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "user:Developer@wales.nhs.uk"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_a_user_from_another_domain_for_iap" {
  command = plan
  variables {
    temporary_iap_members = ["user:operator@wales.nhs.uk", "user:outsider@example.com"]
  }
  expect_failures = [var.temporary_iap_members]
}

run "refuse_an_empty_list_for_iap" {
  command = plan
  variables {
    temporary_iap_members = []
  }
  expect_failures = [var.temporary_iap_members]
}
