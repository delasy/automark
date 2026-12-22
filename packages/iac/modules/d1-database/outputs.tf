output "database_id" {
  description = "D1 database UUID. Terraform owns the database; wrangler owns the binding, so this value has to reach the `database_id` of the d1_databases entry in packages/db/wrangler.jsonc (and any worker that binds the same database) before a `--remote` command or a deploy can find it."
  value       = cloudflare_d1_database.this.uuid
}

output "database_name" {
  description = "D1 database name (the `database_name` of the wrangler binding and the argument every `wrangler d1 …` command takes)."
  value       = cloudflare_d1_database.this.name
}
