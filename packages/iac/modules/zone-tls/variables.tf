variable "zone_id" {
  type        = string
  description = "Cloudflare zone ID whose minimum TLS version and cipher list (Cloudflare's default set) this module sets (the automark.example zone). Both are zone-wide settings, so they cover every hostname in the zone, dev's included, which is why only prod instantiates this module: a second instance in another state would fight it. Terraform owns the settings, so a dashboard change to either is reverted on the next apply."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.zone_id))
    error_message = "zone_id must be your 32-character hex Cloudflare zone ID."
  }
}
