resource "cloudflare_turnstile_widget" "this" {
  account_id      = var.cloudflare_account_id
  name            = var.name
  domains         = var.domains
  mode            = var.mode
  bot_fight_mode  = false
  clearance_level = "no_clearance"
  ephemeral_id    = false
  offlabel        = false
}
