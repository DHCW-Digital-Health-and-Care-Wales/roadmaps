# The global external load balancer: the only way in to the editor and the public read
# (ADR-020, ADR-021 STY-120 amendments).

resource "google_compute_region_network_endpoint_group" "this" {
  for_each = local.hosts

  project               = var.project_id
  region                = var.region
  name                  = each.key
  network_endpoint_type = "SERVERLESS"

  cloud_run {
    service = each.value.service
  }
}

# `deny` takes every host the URL map does not name. Its policy refuses them all, and were
# that policy ever detached, the public read's own Host allow-list would (STY-120 D10).
resource "google_compute_backend_service" "this" {
  for_each = {
    editor      = "editor"
    public-read = "public-read"
    deny        = "public-read"
  }

  project               = var.project_id
  name                  = each.key
  load_balancing_scheme = "EXTERNAL_MANAGED"
  security_policy       = google_compute_security_policy.this[each.key].id
  enable_cdn            = each.key == "public-read"

  backend {
    group = google_compute_region_network_endpoint_group.this[each.value].id
  }

  log_config {
    enable      = true
    sample_rate = 1.0
  }

  # The API's own five minutes, and not a moment of Google's day of stale answers, so
  # withdrawn content is gone when they end (ADR-020). No query string reaches the key: the
  # public read takes none, and one would let a caller miss the cache at will.
  dynamic "cdn_policy" {
    for_each = each.key == "public-read" ? [1] : []
    content {
      cache_mode        = "USE_ORIGIN_HEADERS"
      serve_while_stale = 0
      cache_key_policy {
        include_host         = true
        include_protocol     = true
        include_query_string = false
      }
    }
  }
}

resource "google_compute_url_map" "https" {
  project         = var.project_id
  name            = "edge"
  default_service = google_compute_backend_service.this["deny"].id

  dynamic "host_rule" {
    for_each = local.hosts
    content {
      hosts        = [host_rule.value.host]
      path_matcher = host_rule.key
    }
  }

  dynamic "path_matcher" {
    for_each = local.hosts
    content {
      name            = path_matcher.key
      default_service = google_compute_backend_service.this[path_matcher.key].id
    }
  }
}

# TLS 1.2 with forward secrecy and authenticated ciphers alone, or TLS 1.3, as the NCSC
# recommends. Google's MODERN profile also admits CBC ciphers.
resource "google_compute_ssl_policy" "this" {
  project         = var.project_id
  name            = "edge"
  profile         = "RESTRICTED"
  min_tls_version = "TLS_1_2"
}

resource "google_compute_target_https_proxy" "this" {
  project         = var.project_id
  name            = "edge"
  url_map         = google_compute_url_map.https.id
  ssl_policy      = google_compute_ssl_policy.this.id
  certificate_map = "//certificatemanager.googleapis.com/${google_certificate_manager_certificate_map.this.id}"

  depends_on = [google_certificate_manager_certificate_map_entry.this]
}

resource "google_compute_url_map" "redirect" {
  project = var.project_id
  name    = "edge-redirect"

  default_url_redirect {
    https_redirect         = true
    redirect_response_code = "MOVED_PERMANENTLY_DEFAULT"
    strip_query            = false
  }
}

resource "google_compute_target_http_proxy" "redirect" {
  project = var.project_id
  name    = "edge-redirect"
  url_map = google_compute_url_map.redirect.id
}

resource "google_compute_global_forwarding_rule" "this" {
  for_each = {
    edge          = { port = "443", target = google_compute_target_https_proxy.this.id }
    edge-redirect = { port = "80", target = google_compute_target_http_proxy.redirect.id }
  }

  project               = var.project_id
  name                  = each.key
  load_balancing_scheme = "EXTERNAL_MANAGED"
  ip_address            = google_compute_global_address.this.id
  port_range            = each.value.port
  target                = each.value.target

  # No request is served before its log has somewhere restricted to go.
  depends_on = [google_logging_project_sink.requests, google_logging_project_exclusion.requests]
}
