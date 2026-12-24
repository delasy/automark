variable "zone_id" {
  type        = string
  description = "Cloudflare zone ID that holds the DMARC records (the huglead.com zone). Every environment shares the zone, so only prod instantiates this module."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.zone_id))
    error_message = "zone_id must be your 32-character hex Cloudflare zone ID."
  }
}

variable "policies" {
  type        = map(string)
  description = "DMARC policy (none, quarantine or reject) per mail domain. The apex's policy also covers every subdomain without an entry of its own. This module sets DMARC only: the MX, SPF, DKIM and MTA-STS records of the mail providers are managed outside Terraform."

  validation {
    condition     = alltrue([for policy in values(var.policies) : contains(["none", "quarantine", "reject"], policy)])
    error_message = "Every DMARC policy must be \"none\", \"quarantine\" or \"reject\"."
  }
}
