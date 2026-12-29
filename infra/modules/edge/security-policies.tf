# What Cloud Armor lets through to each backend (ADR-020 STY-120 amendments). The first
# rule that matches decides, a throttle's `allow` included, so whatever must be refused
# comes before every throttle. On the public read these run only when the CDN has no answer.
#
# Paths are matched decoded, so that percent-encoding hides none, and by how they start,
# never `==` or `$`: the API's router also takes a path with an encoded newline at its end.
# No preconfigured WAF rule is on: they misread bilingual JSON and refuse PUT and DELETE.

locals {
  hidden_probes = [{
    priority    = 100
    action      = "deny(404)"
    description = "The platform's own probes (STY-118 D2)"
    expression  = "request.path.urlDecode().startsWith('/health') || request.path.urlDecode().startsWith('/ready')"
    preview     = false
    limit       = null
  }]

  virtual_patches = [
    for index, patch in var.virtual_patches : {
      priority    = 1000 + index
      action      = "deny(403)"
      description = "Emergency virtual patch"
      expression  = patch.expression
      preview     = patch.preview
      limit       = null
    }
  ]

  # No expression matches every address. Google lets no throttle be the default rule.
  throttles = {
    editor = [
      { priority = 2000, limit = var.rate_limits.sign_in, expression = "request.path.urlDecode().startsWith('/api/v1/auth/sign-in')", description = "Sign-in starts" },
      { priority = 2010, limit = var.rate_limits.callback, expression = "request.path.urlDecode().startsWith('/api/v1/auth/callback/')", description = "Sign-in callbacks" },
      { priority = 2020, limit = var.rate_limits.invitation_lookup, expression = "request.path.urlDecode().startsWith('/api/v1/invitations/lookup')", description = "Invitation lookups (TM-36)" },
      { priority = 3000, limit = var.rate_limits.editor, expression = null, description = "Everything else" },
    ]
    public-read = [
      { priority = 3000, limit = var.rate_limits.public_read, expression = null, description = "Everything the CDN does not answer" },
    ]
  }

  # `deny` guards the backend that takes every host the URL map does not name.
  rules = merge({ deny = [] }, {
    for backend, throttles in local.throttles : backend => concat(
      local.hidden_probes,
      local.virtual_patches,
      [for throttle in throttles : merge(throttle, { action = "throttle", preview = false })],
    )
  })
}

resource "google_compute_security_policy" "this" {
  for_each = local.rules

  project = var.project_id
  name    = each.key
  type    = "CLOUD_ARMOR"

  dynamic "rule" {
    for_each = each.value
    content {
      priority    = rule.value.priority
      action      = rule.value.action
      description = rule.value.description
      preview     = rule.value.preview

      match {
        versioned_expr = rule.value.expression == null ? "SRC_IPS_V1" : null

        dynamic "config" {
          for_each = rule.value.expression == null ? [1] : []
          content {
            src_ip_ranges = ["*"]
          }
        }
        dynamic "expr" {
          for_each = rule.value.expression == null ? [] : [1]
          content {
            expression = rule.value.expression
          }
        }
      }

      # Keyed on the address that connected, never X-Forwarded-For, which the caller writes.
      # Never a ban: DHCW's staff share addresses, and one of them would lock out the rest.
      dynamic "rate_limit_options" {
        for_each = rule.value.limit == null ? [] : [rule.value.limit]
        content {
          conform_action = "allow"
          exceed_action  = "deny(429)"
          enforce_on_key = "IP"
          rate_limit_threshold {
            count        = rate_limit_options.value.count
            interval_sec = rate_limit_options.value.interval_sec
          }
        }
      }
    }
  }

  rule {
    priority    = pow(2, 31) - 1 # Google's own, for the rule every policy ends with.
    action      = "deny(404)"
    description = "The default: refuse"
    preview     = false
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = ["*"]
      }
    }
  }

  lifecycle {
    precondition {
      # Cloud Armor rejects RE2 capture groups in .matches(). Extract single- or
      # double-quoted raw (r'…'/r"…") and non-raw ('…'/"…") literals, unescape \\ in
      # non-raw literals, and let Terraform's own RE2 engine judge: regex("|<p>", "")
      # returns a string only when <p> is valid RE2 with zero capture groups (lists/maps
      # otherwise), handling \Q...\E and POSIX classes like [[:alnum:]()]+ natively.
      condition = alltrue(flatten([
        for rule in each.value : [
          for pattern in concat(
            [for m in regexall("\\.matches\\s*\\(\\s*[rR]'([^']*)'", rule.expression) : m[0]],
            [for m in regexall("\\.matches\\s*\\(\\s*[rR]\"([^\"]*)\"", rule.expression) : m[0]],
            [for m in regexall("\\.matches\\s*\\(\\s*'((?:[^'\\\\]|\\\\.)*)'", rule.expression) : replace(m[0], "\\\\", "\\")],
            [for m in regexall("\\.matches\\s*\\(\\s*\"((?:[^\"\\\\]|\\\\.)*)\"", rule.expression) : replace(m[0], "\\\\", "\\")],
          ) : can(tostring(regex("|${pattern}", "")))
        ] if rule.expression != null
      ]))
      error_message = "Cloud Armor rejects RE2 capture groups in .matches(); use startsWith/contains or non-capturing (?:...) (DEF-085)."
    }
  }
}
