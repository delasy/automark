variable "cloudflare_account_id" {
  type        = string
  description = "32-character hex Cloudflare account ID."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.cloudflare_account_id))
    error_message = "cloudflare_account_id must be your 32-character hex Cloudflare account ID."
  }
}

variable "cloudflare_zone_id" {
  type        = string
  description = "Cloudflare zone ID for the huglead.com apex domain."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.cloudflare_zone_id))
    error_message = "cloudflare_zone_id must be your 32-character hex Cloudflare zone ID."
  }
}

variable "cloudflare_api_token" {
  description = "Cloudflare API token used by the Cloudflare provider. Set in terraform.tfvars (or via TF_VAR_cloudflare_api_token)."
  type        = string
  sensitive   = true
}

variable "github_token" {
  description = "GitHub token used by the GitHub provider. Set in terraform.tfvars (or via TF_VAR_github_token)."
  type        = string
  sensitive   = true
}

variable "github_repository" {
  type        = string
  description = "GitHub repo (owner/repo) whose Actions variables and secrets this environment publishes."
}

variable "web_hostname" {
  type        = string
  description = "Public hostname for the web app. A worker custom domain binds it straight to the web worker; there is no origin server behind it."
  default     = "huglead.com"
}

variable "api_hostname" {
  type        = string
  description = "Public hostname for the API and its WebSocket upgrades. A worker custom domain binds it straight to the api worker."
  default     = "api.huglead.com"
}

variable "mcp_hostname" {
  type        = string
  description = "Public hostname for the MCP server. A worker custom domain binds it to the api worker, which gets it as MCP_BASE_URL and answers only the MCP server's paths on it. Must match MCP_URL in packages/shared/src/constants/mcp.constant.ts, the address the site shows."
  default     = "mcp.huglead.com"
}

variable "web_worker_name" {
  type        = string
  description = "Worker script name serving web_hostname. Must match the `name` in apps/web/wrangler.jsonc — wrangler owns the script, Terraform only attaches the hostname to it."
  default     = "huglead-web"
}

variable "api_worker_name" {
  type        = string
  description = "Worker script name serving api_hostname and mcp_hostname. Must match the `name` in apps/api/wrangler.jsonc — wrangler owns the script (and its Durable Object, D1 and KV bindings), Terraform only attaches the hostnames to it."
  default     = "huglead-api"
}

variable "cdn_hostname" {
  type        = string
  description = "Public hostname for the static-asset CDN bucket. CDN_URL is \"https://<cdn_hostname>\". This value is also the cdn_domain of the cdn-response-headers module, so it defines the domain whose responses get X-Robots-Tag, X-Content-Type-Options and the sandboxing Content-Security-Policy for the whole zone — dev's bucket is covered only because dev.cdn.huglead.com is a subdomain of it. The validation below therefore pins this to the parent host rather than mirroring the rule's expression: any deeper value would serve prod correctly while narrowing cdn_domain until the other environments' hostnames fall outside the rule."
  default     = "cdn.huglead.com"

  validation {
    condition     = var.cdn_hostname == "cdn.huglead.com"
    error_message = "cdn_hostname must be exactly \"cdn.huglead.com\", the parent host. It feeds the cdn-response-headers module as cdn_domain, and that ruleset is the huglead.com zone's single response-header entrypoint, so prod's value alone defines the coverage for every environment's CDN host in the shared zone: the rule matches that domain and its subdomains (http.host eq \"cdn.huglead.com\" or ends_with(http.host, \".cdn.huglead.com\")), and every other environment sits on a subdomain of it (dev is \"dev.cdn.huglead.com\") with no ruleset of its own. Pinning the parent is what guarantees they stay covered. A deeper host (\"foo.cdn.huglead.com\") would leave prod covered while dropping every sibling hostname out of the rule, and a host outside the domain (\"evilcdn.huglead.com\", \"assets.huglead.com\") would drop them all — each still planning and applying cleanly in BOTH environments while the buckets serve user-uploaded avatars with no X-Robots-Tag, no X-Content-Type-Options, and no sandboxing Content-Security-Policy. Moving the CDN to a different parent domain means moving every environment's hostname with it and updating this check and dev's together."
  }
}

variable "d1_database_name" {
  type        = string
  description = "Name of the production D1 database. It must match the `database_name` of the d1_databases binding in packages/db/wrangler.jsonc, because that is the name `wrangler d1 migrations apply` and `wrangler d1 export` are given in CI."
  default     = "huglead"
}

variable "d1_primary_location_hint" {
  type        = string
  description = "Region hint for D1's single write leader (wnam, enam, weur, eeur, apac, oc); null lets Cloudflare place it near the first write. Read replication stays off (beta, out of scope), so this hint decides where every read is served from too."
  default     = "weur"
}

variable "google_oauth_client_id" {
  type        = string
  description = "Google OAuth client identifier for Better Auth login, deployed as a Worker var."

  validation {
    condition     = trimspace(var.google_oauth_client_id) != ""
    error_message = "google_oauth_client_id must be set: the api Worker refuses to start without it."
  }
}

variable "google_oauth_client_secret" {
  type        = string
  description = "Google OAuth client secret for Better Auth login, deployed as a Worker secret."
  sensitive   = true

  validation {
    condition     = trimspace(var.google_oauth_client_secret) != ""
    error_message = "google_oauth_client_secret must be set: the api Worker refuses to start without it."
  }
}

variable "paddle_api_key" {
  type        = string
  description = "Optional Paddle server API key deployed as a Worker secret."
  sensitive   = true
  default     = ""
}

variable "paddle_webhook_secret" {
  type        = string
  description = "Optional Paddle webhook signing secret deployed as a Worker secret."
  sensitive   = true
  default     = ""
}

variable "resend_api_key" {
  type        = string
  description = "Optional Resend API key deployed as a Worker secret."
  sensitive   = true
  default     = ""
}

variable "context_dev_api_key" {
  type        = string
  description = "Optional context.dev API key deployed as a Worker secret. Empty turns that source off."
  sensitive   = true
  default     = ""
}

variable "socialdata_api_key" {
  type        = string
  description = "Optional SocialData API key deployed as a Worker secret. Empty turns that source off."
  sensitive   = true
  default     = ""
}

variable "treg_token" {
  type        = string
  description = "Optional treg token deployed as a Worker secret. Empty turns that source off."
  sensitive   = true
  default     = ""
}

variable "openrouter_api_key" {
  type        = string
  description = "Optional OpenRouter API key deployed as a Worker secret. Empty turns that source off."
  sensitive   = true
  default     = ""
}

variable "apify_token" {
  type        = string
  description = "Optional Apify token deployed as a Worker secret. Empty turns that source off."
  sensitive   = true
  default     = ""
}

variable "posthog_key" {
  type        = string
  description = "PostHog project token (phc_...) for product analytics and error tracking in the browser and the api. Not a secret (it ships in the client bundle); published as the NEXT_PUBLIC_POSTHOG_KEY GitHub Actions variable for the OpenNext build and, when set, as WORKER_VAR_POSTHOG_KEY, which the deploy passes to the api Worker as POSTHOG_KEY. Empty keeps PostHog off everywhere."
  default     = ""

  validation {
    condition     = var.posthog_key == "" || can(regex("^phc_[A-Za-z0-9]+$", var.posthog_key))
    error_message = "posthog_key must be empty or a PostHog project token: phc_ followed by letters and digits."
  }
}

variable "paddle_environment" {
  type        = string
  description = "Paddle environment for both api and web (sandbox | production). Published in the api_worker_vars output and as the NEXT_PUBLIC_PADDLE_ENVIRONMENT GitHub Actions variable."
  default     = "production"

  validation {
    condition     = contains(["sandbox", "production"], var.paddle_environment)
    error_message = "paddle_environment must be \"sandbox\" or \"production\"."
  }
}

variable "paddle_client_token" {
  type        = string
  description = "Paddle client-side token (live_... or test_...) used by Paddle.js in the browser. Not a secret (it ships in the client bundle); published as the NEXT_PUBLIC_PADDLE_CLIENT_TOKEN GitHub Actions variable for the OpenNext build."
  default     = ""
}

variable "paddle_team_plan_product_id" {
  type        = string
  description = "Paddle product id (pro_...) holding the one recurring price: 99 USD every 1 month, no trial, quantity 1-1, no country overrides, with lookup_key organization_month in its custom data. The former 100 USD price is still recognized but never sold; the api reports any other price. Not a secret (a product identifier); published in the api_worker_vars output. Empty or without that price, checkout returns 502."
  default     = ""
}
