variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account ID that owns the worker scripts."
}

variable "cloudflare_zone_id" {
  type        = string
  description = "Zone ID owning every hostname in var.domains. A custom domain creates and manages the proxied DNS record and the edge certificate itself, so no separate cloudflare_dns_record belongs alongside it."
}

variable "domains" {
  type = map(object({
    service = string
  }))

  description = "Hostnames to attach to worker scripts, keyed by hostname. `service` is the worker script name from that worker's wrangler config. The script has to exist before the custom domain can be attached, so the first deploy of a new worker runs before this module can apply — that ordering is the price of the hybrid split (wrangler owns worker code and bindings, Terraform owns account-level resources including ingress)."

  validation {
    condition     = alltrue([for hostname, domain in var.domains : length(domain.service) > 0])
    error_message = "Every domain needs a non-empty worker script name in `service`."
  }
}
