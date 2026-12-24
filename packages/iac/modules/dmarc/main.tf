resource "cloudflare_dns_record" "policy" {
  for_each = var.policies

  zone_id = var.zone_id
  name    = "_dmarc.${each.key}"
  type    = "TXT"
  ttl     = 1
  content = "\"v=DMARC1; p=${each.value}\""
  comment = "Terraform-managed (packages/iac/modules/dmarc). A dashboard edit is reverted on the next apply"
}
