locals {
  cdn_host_expression = "http.host eq ${jsonencode(var.cdn_domain)} or ends_with(http.host, ${jsonencode(".${var.cdn_domain}")})"
}

resource "cloudflare_ruleset" "this" {
  zone_id     = var.zone_id
  name        = var.name
  kind        = "zone"
  phase       = "http_response_headers_transform"
  description = "TERRAFORM OWNS THE http_response_headers_transform PHASE FOR THIS ENTIRE ZONE. This is the zone's single entrypoint ruleset for the phase, so its rules list is the whole phase, not just the CDN hostnames its single rule matches. Cloudflare allows one entrypoint ruleset per zone per phase and rejects a second at create time, so if the zone already has one the FIRST apply fails with HTTP 400 code 20217 — it replaces nothing. Adopt the existing ruleset with `terraform import` and port its rules into the list below rather than deleting it in the dashboard. Once Terraform owns the ruleset, every apply rewrites the whole rules list, so a rule added out of band afterwards (a dashboard edit, an emergency incident header) is removed by the next apply. That removal is not silent: the refresh reads the full rules list back into state, so it shows up as a deletion in the plan before it happens. Port such a rule into this module's rules list, or lose it."

  rules = [{
    action      = "rewrite"
    enabled     = true
    description = "Deny search-engine indexing of the public asset CDN, stop MIME sniffing on it, and neutralize directly-navigated user-uploaded active content on it. The bucket also serves a default-deny robots.txt, but X-Robots-Tag is what keeps the deliberately crawlable prefixes (and anything a crawler reached before this shipped) out of search results. The Content-Security-Policy is the reason this rule is a security control and not just an SEO one: this hostname serves user-uploaded avatars, the presigned PUT does not bind Content-Type, so an authenticated user can store an object that declares text/html or image/svg+xml and then open it directly. nosniff does not help against a declared script-capable type, and this hostname is same-site with the session-cookie domain, so such a document would run script alongside the session. \"default-src 'none'; sandbox\" forces an opaque origin and blocks script, forms and top-level navigation in that document; it is inert on a subresource response, so <img>, the Next image optimizer, og:image crawlers, and the logo in email clients are unaffected. Matching the CDN domain and every subdomain of it covers each environment's CDN hostname without any environment naming another's, so a new environment's bucket is covered the moment its hostname exists."
    expression  = local.cdn_host_expression

    action_parameters = {
      headers = {
        "Content-Security-Policy" = {
          operation = "set"
          value     = "default-src 'none'; sandbox"
        }
        "X-Content-Type-Options" = {
          operation = "set"
          value     = "nosniff"
        }
        "X-Robots-Tag" = {
          operation = "set"
          value     = "noindex, nofollow, noimageindex, noarchive"
        }
      }
    }
  }]
}
