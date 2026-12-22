resource "cloudflare_d1_database" "this" {
  account_id            = var.cloudflare_account_id
  name                  = var.name
  primary_location_hint = var.primary_location_hint

  read_replication = {
    mode = "disabled"
  }
}
