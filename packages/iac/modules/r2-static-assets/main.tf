locals {
  bucket_name = "${var.environment}-${var.bucket_base_name}"
  cdn_url     = "https://${var.cdn_hostname}"

  permission_groups = data.cloudflare_account_api_token_permission_groups_list.this.result
  r2_read_ids       = [for pg in local.permission_groups : pg.id if pg.name == var.r2_read_permission_group_name]
  r2_write_ids      = [for pg in local.permission_groups : pg.id if pg.name == var.r2_write_permission_group_name]

  robots_body = "${join("\n", concat(
    ["User-agent: *", "Disallow: /"],
    [for prefix in var.robots_allowed_prefixes : "Allow: /${prefix}/"],
  ))}\n"
}

data "cloudflare_account_api_token_permission_groups_list" "this" {
  account_id = var.cloudflare_account_id
}

resource "cloudflare_r2_bucket" "this" {
  account_id = var.cloudflare_account_id
  name       = local.bucket_name
  location   = var.location
}

# Keep the r2.dev domain off: the zone ruleset that sets the sandboxing CSP, nosniff and
# X-Robots-Tag only matches the CDN hostname, so r2.dev would serve uploads without them.
resource "cloudflare_r2_managed_domain" "this" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.this.name
  enabled     = false
}

resource "cloudflare_r2_custom_domain" "this" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.this.name
  zone_id     = var.cloudflare_zone_id
  domain      = var.cdn_hostname
  enabled     = true
  min_tls     = var.min_tls
}

resource "cloudflare_r2_bucket_cors" "this" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.this.name

  rules = [{
    id = "${local.bucket_name}-web-uploads"
    allowed = {
      methods = var.cors_allowed_methods
      origins = var.cors_allowed_origins
      headers = var.cors_allowed_headers
    }
    expose_headers  = var.cors_expose_headers
    max_age_seconds = var.cors_max_age_seconds
  }]
}

resource "cloudflare_account_token" "r2" {
  account_id = var.cloudflare_account_id
  name       = "${local.bucket_name}-s3"

  policies = [{
    effect            = "allow"
    permission_groups = [{ id = one(local.r2_read_ids) }, { id = one(local.r2_write_ids) }]
    resources = jsonencode({
      "com.cloudflare.edge.r2.bucket.${var.cloudflare_account_id}_default_${cloudflare_r2_bucket.this.name}" = "*"
    })
  }]

  lifecycle {
    precondition {
      condition     = length(local.r2_read_ids) == 1 && length(local.r2_write_ids) == 1
      error_message = "Could not resolve the R2 permission-group IDs by name. Check r2_read_permission_group_name / r2_write_permission_group_name against your account's permission groups."
    }
  }
}

resource "aws_s3_object" "robots" {
  provider = aws.r2

  bucket        = cloudflare_r2_bucket.this.name
  key           = "robots.txt"
  content       = local.robots_body
  content_type  = "text/plain; charset=utf-8"
  cache_control = "public, max-age=300"
}

resource "aws_s3_object" "asset" {
  for_each = var.assets
  provider = aws.r2

  bucket        = cloudflare_r2_bucket.this.name
  key           = each.key
  source        = each.value.source_path
  source_hash   = filemd5(each.value.source_path)
  content_type  = each.value.content_type
  cache_control = each.value.cache_control
}
