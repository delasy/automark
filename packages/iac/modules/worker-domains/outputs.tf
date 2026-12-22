output "custom_domain_ids" {
  description = "Map of hostname to the custom-domain ID Cloudflare assigned."
  value       = { for hostname, domain in cloudflare_workers_custom_domain.this : hostname => domain.id }
}

output "hostnames" {
  description = "Map of hostname to the worker script serving it."
  value       = { for hostname, domain in cloudflare_workers_custom_domain.this : hostname => domain.service }
}
