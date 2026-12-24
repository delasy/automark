variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account ID that owns the queues."
}

variable "name_prefix" {
  type        = string
  description = "Prefix joined to every queue suffix with a dash to form the queue name. Queue names are account-global, so this is what keeps two environments in one account apart."
}

variable "queues" {
  type        = set(string)
  description = "Queue name suffixes to create. A dead-letter queue is an ordinary queue here: which queue it serves, and every other consumer setting, belongs to the consuming worker's wrangler config."
}
