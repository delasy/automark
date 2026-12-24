output "dotenv" {
  description = "Ready-to-paste .env lines. View with: terraform output -raw dotenv"
  sensitive   = true
  value       = <<-EOT
  R2_ACCOUNT_ID=${var.cloudflare_account_id}
  R2_PUBLIC_BUCKET=${module.static_assets.bucket}
  R2_PUBLIC_ACCESS_KEY_ID=${module.static_assets.r2_access_key_id}
  R2_PUBLIC_SECRET_ACCESS_KEY=${module.static_assets.r2_secret_access_key}
  TURNSTILE_SECRET_KEY=${module.turnstile.secret_key}
  NEXT_PUBLIC_TURNSTILE_SITE_KEY=${module.turnstile.site_key}
  NEXT_PUBLIC_APP_URL=http://localhost:${var.dev_port_base}
  NEXT_PUBLIC_R2_ACCOUNT_ID=${var.cloudflare_account_id}
  NEXT_PUBLIC_R2_BUCKETS=${module.static_assets.bucket}
  EOT
}

output "static_assets_bucket" {
  description = "The public static-assets (CDN) bucket name."
  value       = module.static_assets.bucket
}

output "cdn_url" {
  description = "CDN_URL for the dev api (https://dev.cdn.huglead.com, no trailing slash)."
  value       = module.static_assets.cdn_url
}

output "cdn_robots_url" {
  description = "Public URL of the CDN's default-deny robots.txt. The X-Robots-Tag header for this hostname is set by the zone ruleset that environments/prod owns."
  value       = module.static_assets.robots_url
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
  description = "Dev Turnstile site key (NEXT_PUBLIC_TURNSTILE_SITE_KEY for local .env)."
  value       = module.turnstile.site_key
}

output "turnstile_secret_key" {
  description = "Dev Turnstile secret key (TURNSTILE_SECRET_KEY for local .env)."
  value       = module.turnstile.secret_key
  sensitive   = true
}

output "d1_database_id" {
  description = "Dev D1 database UUID. Only needed to point a wrangler config at the remote dev database (`--remote`); ordinary local development uses the miniflare database `bun run --cwd packages/db db:migrate:dev` writes to."
  value       = module.database.database_id
}

output "d1_database_name" {
  description = "Dev D1 database name (the argument `wrangler d1 …` takes)."
  value       = module.database.database_name
}

output "kv_namespace_ids" {
  description = "Dev KV namespace IDs, keyed by the worker binding name they belong to in wrangler config."
  value       = module.kv.namespace_ids
}

output "queue_names" {
  description = "Dev queue names, keyed by suffix (the `queue` a wrangler producer or consumer entry takes)."
  value       = module.queues.queue_names
}
