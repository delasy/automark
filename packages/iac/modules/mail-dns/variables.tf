variable "zone_id" {
  type        = string
  description = "Cloudflare zone ID that holds the mail policy records (the huglead.com zone). Every environment shares the zone, so only prod instantiates this module."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.zone_id))
    error_message = "zone_id must be your 32-character hex Cloudflare zone ID."
  }
}

variable "domain" {
  type        = string
  description = "Apex domain whose SPF and DMARC records this module sets. Its DMARC policy also covers every subdomain without a record of its own. Before a mail provider sends as this domain, add its include to the SPF record and publish its DKIM key, or receivers reject that mail under p=reject."
}

variable "sending_domain" {
  type        = string
  description = "Subdomain the app sends from, the domain of emails.helloSender in packages/shared/src/constants/email.constant.ts. Its own DMARC record keeps its policy independent of the apex's. The email provider's DKIM and return-path records are created when the domain is verified there, not here."
}
