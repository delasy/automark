variable "zone_id" {
  type        = string
  description = "Cloudflare zone ID that owns the CDN hostnames (the automark.example zone). This module creates the zone's entrypoint ruleset for the http_response_headers_transform phase, so Terraform owns that phase zone-wide — for every hostname in the zone, not only the CDN ones the rule matches. Any response-header rule added out of band in this zone must be ported into this module's rules list or the next apply drops it."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.zone_id))
    error_message = "zone_id must be your 32-character hex Cloudflare zone ID."
  }
}

variable "name" {
  type        = string
  description = "Human-readable name of the zone-wide http_response_headers_transform entrypoint ruleset as it appears in the Cloudflare dashboard. Name it so an operator editing the phase in the dashboard can tell it is Terraform-owned and that a dashboard-only rule will be destroyed on the next apply."
}

variable "cdn_domain" {
  type        = string
  description = "The domain every environment's public R2 CDN hostname sits under (e.g. \"cdn.automark.example\", which is prod's own CDN hostname; dev is \"dev.cdn.automark.example\"). The rule matches this domain and every subdomain of it, so each environment is covered without any environment having to name another's hostname — no cross-environment literal to drift, and a new environment's bucket is covered the moment its hostname exists. This scopes the one rule below; it does NOT scope the ruleset, which is the zone's entrypoint ruleset for the http_response_headers_transform phase and therefore owns that phase for every hostname in the zone. Cloudflare allows only one entrypoint ruleset per zone per phase, so this module must be instantiated exactly once for the zone; a second instance in another state cannot overwrite this one's rules because its create fails with HTTP 400 code 20217 and it never reaches an update. Any out-of-band rule in this phase is destroyed unless it is ported into this module's rules list. A CDN hostname outside this domain is NOT covered and needs its own rule."

  validation {
    condition     = can(regex("^[a-z0-9-]+(\\.[a-z0-9-]+)+$", var.cdn_domain))
    error_message = "cdn_domain must be a bare dotted hostname with no scheme, path, or trailing slash (e.g. \"cdn.automark.example\")."
  }
}
