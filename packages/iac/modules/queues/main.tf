resource "cloudflare_queue" "this" {
  for_each = var.queues

  account_id = var.cloudflare_account_id
  queue_name = "${var.name_prefix}-${each.key}"
}
