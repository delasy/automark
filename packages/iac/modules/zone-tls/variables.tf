variable "zone_id" {
  type        = string
  description = "Cloudflare zone ID whose minimum TLS version this module sets (the huglead.com zone). It is a zone-wide setting, so it covers every hostname in the zone, dev's included, which is why only prod instantiates this module: a second instance in another state would fight it. Terraform owns the setting, so a dashboard change to it is reverted on the next apply."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.zone_id))
    error_message = "zone_id must be your 32-character hex Cloudflare zone ID."
  }
}
