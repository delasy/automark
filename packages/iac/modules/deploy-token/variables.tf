variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account that owns the deploy token and the resources it deploys to."
}

variable "name_prefix" {
  type        = string
  description = "Stable prefix for the token name."
}

variable "permission_group_names" {
  type        = set(string)
  description = "Exact account permission-group names granted to the deploy token: what `wrangler d1 migrations apply`, `wrangler deploy` and the OpenNext cache upload need. Every name must resolve exactly once or planning fails."
  default = [
    "D1 Write",
    "Queues Write",
    "Workers KV Storage Write",
    "Workers Scripts Write",
  ]
}
