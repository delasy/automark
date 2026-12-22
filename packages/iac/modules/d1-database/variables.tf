variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account ID that owns the D1 database."
}

variable "name" {
  type        = string
  description = "D1 database name. This is the name every `wrangler d1 …` command and the `database_name` of the wrangler d1_databases binding refer to, so changing it forces a new (empty) database and a wrangler config change."
}

variable "primary_location_hint" {
  type        = string
  description = "Region hint for the single write leader (wnam, enam, weur, eeur, apac, oc). null lets Cloudflare place it near the first write. Read replication is pinned to disabled in main.tf, so every read goes to the primary."
  default     = null

  validation {
    condition     = var.primary_location_hint == null || contains(["wnam", "enam", "weur", "eeur", "apac", "oc"], coalesce(var.primary_location_hint, "weur"))
    error_message = "primary_location_hint must be one of wnam, enam, weur, eeur, apac, oc (or null for automatic placement)."
  }
}
