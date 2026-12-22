locals {
  permission_groups = data.cloudflare_account_api_token_permission_groups_list.this.result

  deploy_permission_groups = flatten([
    for name in var.permission_group_names : [
      for group in local.permission_groups : { id = group.id } if group.name == name
    ]
  ])

  deploy_permission_matches = {
    for name in var.permission_group_names :
    name => length([for group in local.permission_groups : group.id if group.name == name])
  }
}

data "cloudflare_account_api_token_permission_groups_list" "this" {
  account_id = var.cloudflare_account_id
}

resource "cloudflare_account_token" "deploy" {
  account_id = var.cloudflare_account_id
  name       = "${var.name_prefix}-github-deploy"

  policies = [{
    effect            = "allow"
    permission_groups = local.deploy_permission_groups
    resources = jsonencode({
      "com.cloudflare.api.account.${var.cloudflare_account_id}" = "*"
    })
  }]

  lifecycle {
    precondition {
      condition     = alltrue([for count in values(local.deploy_permission_matches) : count == 1])
      error_message = "Every deploy permission-group name must resolve exactly once. Matches: ${jsonencode(local.deploy_permission_matches)}"
    }
  }
}
