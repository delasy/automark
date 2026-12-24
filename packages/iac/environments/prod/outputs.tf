output "d1_database_id" {
  description = "Production D1 database UUID. CI reads it from the CLOUDFLARE_D1_DATABASE_ID Actions variable and writes it into the wrangler configs before migrating and deploying."
  value       = module.database.database_id
}

output "d1_database_name" {
  description = "Production D1 database name (the argument `wrangler d1 migrations apply` takes)."
  value       = module.database.database_name
}

output "kv_namespace_ids" {
  description = "KV namespace IDs, keyed by the worker binding name they belong to in wrangler config."
  value       = module.kv.namespace_ids
}

output "queue_names" {
  description = "Queue names, keyed by suffix (the `queue` a wrangler producer or consumer entry takes)."
  value       = module.queues.queue_names
}

output "worker_custom_domains" {
  description = "Public hostnames and the worker script each is attached to."
  value       = module.worker_domains.hostnames
}

output "api_worker_vars" {
  description = "Non-secret API Worker vars. Terraform also publishes each entry as a WORKER_VAR_* GitHub Actions variable consumed by the deploy workflow."
  value       = local.api_worker_vars
}

output "static_assets_bucket" {
  description = "Prod public static-assets (CDN) bucket name."
  value       = module.static_assets.bucket
}

output "cdn_url" {
  description = "CDN_URL for the prod api (https://cdn.huglead.com, no trailing slash). Also published in the api_worker_vars output."
  value       = module.static_assets.cdn_url
}

output "cdn_robots_url" {
  description = "Public URL of the CDN's default-deny robots.txt. Curl it after an apply, alongside \"curl -sI <cdn_url>/images/og.jpg | grep -i x-robots-tag\", to confirm the hardening is live."
  value       = module.static_assets.robots_url
}

output "cdn_response_headers_ruleset_id" {
  description = "ID of the http_response_headers_transform entrypoint ruleset prod owns for the whole huglead.com zone. Terraform owns every rule in that phase zone-wide, so read the phase back by this ID after an apply to confirm the rules that survived."
  value       = module.cdn_response_headers.ruleset_id
}

output "logo_url" {
  description = "Public URL of the published logo asset."
  value       = module.static_assets.asset_urls["email/logo.png"]
}

output "og_image_url" {
  description = "Public URL of the published Open Graph image."
  value       = module.static_assets.asset_urls["images/og.jpg"]
}

output "turnstile_site_key" {
  description = "Turnstile site key (public; published to CI as NEXT_PUBLIC_TURNSTILE_SITE_KEY)."
  value       = module.turnstile.site_key
}
