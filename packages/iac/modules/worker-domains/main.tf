resource "cloudflare_workers_custom_domain" "this" {
  for_each = var.domains

  account_id = var.cloudflare_account_id
  zone_id    = var.cloudflare_zone_id
  hostname   = each.key
  service    = each.value.service
}
