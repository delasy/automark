output "ruleset_id" {
  description = "ID of the zone's Terraform-owned http_response_headers_transform entrypoint ruleset. Look the phase up by this ID in the Cloudflare API or dashboard to see the rules an apply actually left in place."
  value       = cloudflare_ruleset.this.id
}
