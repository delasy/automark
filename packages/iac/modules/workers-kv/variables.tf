variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account ID that owns the KV namespaces."
}

variable "name_prefix" {
  type        = string
  description = "Prefix joined to every namespace suffix with a dash to form the namespace title. Titles are account-global, so this is what keeps two environments in one account apart."
}

variable "namespaces" {
  type        = map(string)
  description = "KV namespaces to create, keyed by the worker binding name the id is wired to in wrangler config, valued by the title suffix. KV is only ever the right home for a TTL cache that tolerates ~60 s of eventual consistency, cached negative lookups and one write per second per key; anything atomic (rate limits, locks, single-use claims, webhook dedup) belongs in a Durable Object instead."
}
