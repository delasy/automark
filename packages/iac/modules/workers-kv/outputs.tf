output "namespace_ids" {
  description = "Map of worker binding name to KV namespace ID. Terraform owns the namespace; wrangler owns the binding, so each id has to reach the matching kv_namespaces entry in the consuming worker's wrangler config."
  value       = { for binding, namespace in cloudflare_workers_kv_namespace.this : binding => namespace.id }
}

output "namespace_titles" {
  description = "Map of worker binding name to the created namespace title (as shown in the dashboard)."
  value       = { for binding, namespace in cloudflare_workers_kv_namespace.this : binding => namespace.title }
}
