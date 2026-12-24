resource "cloudflare_dns_record" "spf" {
  zone_id = var.zone_id
  name    = var.domain
  type    = "TXT"
  ttl     = 1
  content = "\"v=spf1 ~all\""
  comment = "Terraform-managed. A domain has one SPF record: add a provider's include here, not in a second one"
}

resource "cloudflare_dns_record" "dmarc" {
  for_each = toset([var.domain, var.sending_domain])

  zone_id = var.zone_id
  name    = "_dmarc.${each.key}"
  type    = "TXT"
  ttl     = 1
  content = "\"v=DMARC1; p=reject\""
  comment = "Terraform-managed. Publish a mail provider's DKIM key before sending through it"
}
