locals {
  namespace_titles = { for binding, suffix in var.namespaces : binding => "${var.name_prefix}-${suffix}" }
}

resource "cloudflare_workers_kv_namespace" "this" {
  for_each = var.namespaces

  account_id = var.cloudflare_account_id
  title      = local.namespace_titles[each.key]
}
