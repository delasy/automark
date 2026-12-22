locals {
  r2_access_key_id     = cloudflare_account_token.r2.id
  r2_secret_access_key = sha256(cloudflare_account_token.r2.value)
}

output "bucket" {
  description = "Name of the public static-assets R2 bucket (environment-prefixed). R2_PUBLIC_BUCKET value."
  value       = cloudflare_r2_bucket.this.name
}

output "r2_access_key_id" {
  description = "R2_PUBLIC_ACCESS_KEY_ID value (the S3 API token id for this bucket)."
  value       = local.r2_access_key_id
}

output "r2_secret_access_key" {
  description = "R2_PUBLIC_SECRET_ACCESS_KEY value (sha256 of the token value)."
  value       = local.r2_secret_access_key
  sensitive   = true
}

output "cdn_hostname" {
  description = "Public hostname bound to the bucket."
  value       = var.cdn_hostname
}

output "cdn_url" {
  description = "CDN_URL value: absolute base URL with NO trailing slash (https://<cdn_hostname>)."
  value       = local.cdn_url
}

output "robots_url" {
  description = "Public URL of the robots.txt published at the bucket root. Curl it after an apply to confirm the CDN hostname denies crawlers."
  value       = "${local.cdn_url}/${aws_s3_object.robots.key}"
}

output "asset_urls" {
  description = "Absolute public URLs of the published brand assets (CDN_URL + key), keyed by object key."
  value       = { for key, obj in aws_s3_object.asset : key => "${local.cdn_url}/${obj.key}" }
}
