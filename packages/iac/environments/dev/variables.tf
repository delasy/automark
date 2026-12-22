variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account ID. Set in terraform.tfvars (or via TF_VAR_cloudflare_account_id)."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.cloudflare_account_id))
    error_message = "cloudflare_account_id must be your 32-character hex Cloudflare account ID (fill it in terraform.tfvars)."
  }
}

variable "cloudflare_zone_id" {
  type        = string
  description = "Cloudflare zone ID for the automark.example domain. Used to bind the dev CDN custom domain. Set in terraform.tfvars (or via TF_VAR_cloudflare_zone_id)."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.cloudflare_zone_id))
    error_message = "cloudflare_zone_id must be your 32-character hex Cloudflare zone ID (fill it in terraform.tfvars)."
  }
}

variable "cloudflare_api_token" {
  description = "Cloudflare API token used by the Cloudflare provider. Set in terraform.tfvars (or via TF_VAR_cloudflare_api_token)."
  type        = string
  sensitive   = true
}

variable "cdn_hostname" {
  type        = string
  description = "Public hostname for the dev static-asset CDN bucket. CDN_URL is \"https://<cdn_hostname>\". Must stay inside the domain prod's cdn-response-headers module matches (prod's own cdn_hostname, \"cdn.automark.example\"), because that zone-wide ruleset is what sets X-Robots-Tag, X-Content-Type-Options and the sandboxing Content-Security-Policy on this bucket's responses; dev owns no ruleset of its own. The validation below mirrors that rule's expression, and prod's own check pins its cdn_hostname to exactly \"cdn.automark.example\", so the domain this one has to sit inside cannot be narrowed underneath it."
  default     = "dev.cdn.automark.example"

  validation {
    condition     = var.cdn_hostname == "cdn.automark.example" || endswith(var.cdn_hostname, ".cdn.automark.example")
    error_message = "cdn_hostname must be \"cdn.automark.example\" or a subdomain of it (e.g. \"dev.cdn.automark.example\"). Prod's cdn-response-headers module owns the automark.example zone's response-header phase and matches exactly that domain and its subdomains (http.host eq \"cdn.automark.example\" or ends_with(http.host, \".cdn.automark.example\")); dev has no ruleset of its own. A hostname outside that domain — \"evilcdn.automark.example\" or \"assets.automark.example\" — still plans and applies cleanly in BOTH environments while this bucket serves user-uploaded avatars with no X-Robots-Tag, no X-Content-Type-Options, and no sandboxing Content-Security-Policy. The other half of this pair lives in environments/prod, whose own check pins its cdn_hostname to exactly \"cdn.automark.example\" so that domain cannot be narrowed out from under this hostname."
  }
}

variable "dev_port_base" {
  type        = number
  description = "Web port of the main checkout's dev server. Must match DEV_PORT_BASE in scripts/port-offset.sh: the bucket CORS policy allows http://localhost:<dev_port_base> and every worktree's web port (dev_port_base + 100 to + 999)."
  default     = 26440

  validation {
    condition     = var.dev_port_base >= 1024 && var.dev_port_base + 4999 < 65536
    error_message = "dev_port_base must be at least 1024 and leave room for the +4999 port span below 65536."
  }
}

variable "cors_allowed_origins" {
  type        = list(string)
  description = "Extra browser origins allowed to upload directly to the dev bucket, on top of the main checkout's and every worktree's http://localhost web port, which main.tf adds from dev_port_base."
  default     = []
}
