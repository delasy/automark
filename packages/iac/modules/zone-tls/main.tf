resource "cloudflare_zone_setting" "min_tls_version" {
  zone_id    = var.zone_id
  setting_id = "min_tls_version"
  value      = "1.2"
}

# An empty list serves Cloudflare's default cipher set. A custom list needs Advanced Certificate Manager, which the zone doesn't have. Keep the resource: deleting it leaves the last value on Cloudflare.
resource "cloudflare_zone_setting" "ciphers" {
  zone_id    = var.zone_id
  setting_id = "ciphers"
  value      = []
}
