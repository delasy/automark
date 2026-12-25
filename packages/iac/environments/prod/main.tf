locals {
  name        = "huglead-prod"
  api_url     = "https://${var.api_hostname}"
  app_url     = "https://${var.web_hostname}"
  cdn_url     = "https://${var.cdn_hostname}"
  mcp_url     = "https://${var.mcp_hostname}"
  cors_origin = "https://${var.web_hostname}"

  github_owner = split("/", var.github_repository)[0]
  github_repo  = split("/", var.github_repository)[1]

  kv_namespaces = {
    "CACHE" = "cache"
  }

  queues = ["jobs", "jobs-dlq"]

  api_worker_vars = merge({
    APP_URL                     = local.app_url
    BASE_URL                    = local.api_url
    BETTER_AUTH_URL             = local.api_url
    CDN_URL                     = local.cdn_url
    COOKIE_DOMAIN               = var.web_hostname
    CORS_ORIGIN                 = local.cors_origin
    E2E                         = "false"
    GOOGLE_OAUTH_CLIENT_ID      = var.google_oauth_client_id
    MCP_BASE_URL                = local.mcp_url
    NODE_ENV                    = "production"
    PADDLE_ENVIRONMENT          = var.paddle_environment
    PADDLE_TEAM_PLAN_PRODUCT_ID = var.paddle_team_plan_product_id
    R2_ACCOUNT_ID               = var.cloudflare_account_id
    R2_PUBLIC_BUCKET            = module.static_assets.bucket
  }, var.posthog_key == "" ? {} : { POSTHOG_KEY = var.posthog_key })

  api_worker_secrets = {
    APIFY_TOKEN                 = var.apify_token
    BETTER_AUTH_SECRET          = random_bytes.better_auth_secret.base64
    CONTEXT_DEV_API_KEY         = var.context_dev_api_key
    GOOGLE_OAUTH_CLIENT_SECRET  = var.google_oauth_client_secret
    OPENROUTER_API_KEY          = var.openrouter_api_key
    PADDLE_API_KEY              = var.paddle_api_key
    PADDLE_WEBHOOK_SECRET       = var.paddle_webhook_secret
    R2_PUBLIC_ACCESS_KEY_ID     = module.static_assets.r2_access_key_id
    R2_PUBLIC_SECRET_ACCESS_KEY = module.static_assets.r2_secret_access_key
    RESEND_API_KEY              = var.resend_api_key
    SOCIALDATA_API_KEY          = var.socialdata_api_key
    TREG_TOKEN                  = var.treg_token
    TURNSTILE_SECRET_KEY        = module.turnstile.secret_key
    WEBHOOK_SECRET              = random_bytes.webhook_secret.base64
  }
}

resource "random_bytes" "better_auth_secret" {
  length = 32
}

resource "random_bytes" "webhook_secret" {
  length = 32
}

module "static_assets" {
  source = "../../modules/r2-static-assets"

  providers = {
    aws.r2 = aws.r2
  }

  cloudflare_account_id = var.cloudflare_account_id
  cloudflare_zone_id    = var.cloudflare_zone_id
  environment           = "prod"
  cdn_hostname          = var.cdn_hostname
  cors_allowed_origins  = [local.cors_origin]
  assets = {
    "email/logo.png" = {
      source_path  = "${path.module}/../../assets/email/logo.png"
      content_type = "image/png"
    }
    "images/og.jpg" = {
      source_path  = "${path.module}/../../assets/images/og.jpg"
      content_type = "image/jpeg"
    }
  }
}

module "cdn_response_headers" {
  source = "../../modules/cdn-response-headers"

  zone_id    = var.cloudflare_zone_id
  name       = "${local.name}-cdn-response-headers"
  cdn_domain = var.cdn_hostname
}

module "zone_tls" {
  source = "../../modules/zone-tls"

  zone_id = var.cloudflare_zone_id
}

module "dmarc" {
  source = "../../modules/dmarc"

  zone_id = var.cloudflare_zone_id
  policies = {
    (var.web_hostname)         = "reject"
    "mail.${var.web_hostname}" = "reject"
  }
}

module "turnstile" {
  source = "../../modules/turnstile"

  cloudflare_account_id = var.cloudflare_account_id
  name                  = local.name
  domains               = [var.web_hostname]
}

module "database" {
  source = "../../modules/d1-database"

  cloudflare_account_id = var.cloudflare_account_id
  name                  = var.d1_database_name
  primary_location_hint = var.d1_primary_location_hint
}

module "kv" {
  source = "../../modules/workers-kv"

  cloudflare_account_id = var.cloudflare_account_id
  name_prefix           = local.name
  namespaces            = local.kv_namespaces
}

module "queues" {
  source = "../../modules/queues"

  cloudflare_account_id = var.cloudflare_account_id
  name_prefix           = "huglead"
  queues                = local.queues
}

module "deploy_token" {
  source = "../../modules/deploy-token"

  cloudflare_account_id = var.cloudflare_account_id
  name_prefix           = local.name
}

module "worker_domains" {
  source = "../../modules/worker-domains"

  cloudflare_account_id = var.cloudflare_account_id
  cloudflare_zone_id    = var.cloudflare_zone_id

  domains = {
    (var.web_hostname) = { service = var.web_worker_name }
    (var.api_hostname) = { service = var.api_worker_name }
    (var.mcp_hostname) = { service = var.api_worker_name }
  }
}

module "github_actions" {
  source = "../../modules/github-actions"

  repository = local.github_repo

  variables = merge({
    CLOUDFLARE_ACCOUNT_ID           = var.cloudflare_account_id
    CLOUDFLARE_D1_DATABASE_ID       = module.database.database_id
    CLOUDFLARE_KV_CACHE_ID          = module.kv.namespace_ids["CACHE"]
    NEXT_PUBLIC_API_URL             = local.api_url
    NEXT_PUBLIC_APP_URL             = local.app_url
    NEXT_PUBLIC_CDN_URL             = local.cdn_url
    NEXT_PUBLIC_PADDLE_CLIENT_TOKEN = var.paddle_client_token
    NEXT_PUBLIC_PADDLE_ENVIRONMENT  = var.paddle_environment
    NEXT_PUBLIC_POSTHOG_KEY         = var.posthog_key
    NEXT_PUBLIC_R2_ACCOUNT_ID       = var.cloudflare_account_id
    NEXT_PUBLIC_R2_BUCKETS          = module.static_assets.bucket
    NEXT_PUBLIC_TURNSTILE_SITE_KEY  = module.turnstile.site_key
    }, {
    for name, value in local.api_worker_vars : "WORKER_VAR_${name}" => value
  })

  secrets = {
    CLOUDFLARE_API_TOKEN = module.deploy_token.token
    WORKER_SECRETS_JSON  = jsonencode(local.api_worker_secrets)
  }
}
