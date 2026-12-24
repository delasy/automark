resource "github_actions_variable" "this" {
  for_each = var.variables

  repository    = var.repository
  variable_name = each.key
  value         = each.value
}

resource "github_actions_environment_secret" "this" {
  for_each = toset(nonsensitive(keys(var.secrets)))

  repository      = var.repository
  environment     = var.environment
  secret_name     = each.key
  plaintext_value = var.secrets[each.key]
}

resource "github_actions_secret" "this" {
  for_each = toset(nonsensitive(keys(var.secrets)))

  repository      = var.repository
  secret_name     = each.key
  plaintext_value = var.secrets[each.key]
}
