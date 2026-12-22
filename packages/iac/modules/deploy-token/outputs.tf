output "token" {
  description = "Scoped account-owned token the deploy workflow runs wrangler with (the CLOUDFLARE_API_TOKEN GitHub Actions secret)."
  value       = cloudflare_account_token.deploy.value
  sensitive   = true
}
