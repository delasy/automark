output "site_key" {
  description = "Turnstile site key (public; used as NEXT_PUBLIC_TURNSTILE_SITE_KEY)."
  value       = cloudflare_turnstile_widget.this.id
}

output "secret_key" {
  description = "Turnstile secret key (server-side; used as TURNSTILE_SECRET_KEY)."
  value       = cloudflare_turnstile_widget.this.secret
  sensitive   = true
}
