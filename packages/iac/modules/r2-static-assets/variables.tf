variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account ID that owns the R2 bucket."
}

variable "cloudflare_zone_id" {
  type        = string
  description = "Cloudflare zone ID that owns the CDN hostname (the automark.example zone). Used by the R2 custom-domain binding to manage the public DNS record."

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.cloudflare_zone_id))
    error_message = "cloudflare_zone_id must be your 32-character hex Cloudflare zone ID."
  }
}

variable "environment" {
  type        = string
  description = "Environment name used as a resource-name prefix (e.g. \"dev\")."
}

variable "bucket_base_name" {
  type        = string
  description = "Base bucket name; the environment is prefixed to it to form the final bucket name. This is a PUBLIC bucket: brand assets and user avatars."
  default     = "automark-static"
}

variable "location" {
  type        = string
  description = "Optional R2 location hint (apac, eeur, enam, weur, wnam, oc). null = automatic."
  default     = null

  validation {
    condition     = var.location == null || contains(["apac", "eeur", "enam", "weur", "wnam", "oc"], coalesce(var.location, "wnam"))
    error_message = "location must be one of apac, eeur, enam, weur, wnam, oc (or null for automatic)."
  }
}

variable "cdn_hostname" {
  type        = string
  description = "Public hostname served by this bucket (e.g. \"cdn.automark.example\"). Bound to the bucket via cloudflare_r2_custom_domain, which enables public access and manages the DNS record. CDN_URL is https://<cdn_hostname> with no trailing slash."

  validation {
    condition     = can(regex("^[a-z0-9.-]+$", var.cdn_hostname)) && !can(regex("/", var.cdn_hostname))
    error_message = "cdn_hostname must be a bare hostname with no scheme and no trailing slash."
  }
}

variable "min_tls" {
  type        = string
  description = "Minimum TLS version the custom domain accepts."
  default     = "1.2"

  validation {
    condition     = contains(["1.0", "1.1", "1.2", "1.3"], var.min_tls)
    error_message = "min_tls must be one of 1.0, 1.1, 1.2, 1.3."
  }
}

variable "cors_allowed_origins" {
  type        = list(string)
  description = "Browser origins allowed to upload directly to this bucket via presigned PUT (avatar upload)."
}

variable "cors_allowed_methods" {
  type        = list(string)
  description = "HTTP methods allowed by the bucket CORS policy."
  default     = ["GET", "PUT", "HEAD"]
}

variable "cors_allowed_headers" {
  type        = list(string)
  description = "Request headers the browser is allowed to send (the upload PUT sends Content-Type)."
  default     = ["Content-Type"]
}

variable "cors_expose_headers" {
  type        = list(string)
  description = "Response headers exposed to cross-origin browser JS."
  default     = ["ETag"]
}

variable "cors_max_age_seconds" {
  type        = number
  description = "How long the browser may cache the CORS preflight response."
  default     = 3600
}

variable "r2_read_permission_group_name" {
  type        = string
  description = "Account permission-group name granting R2 read. Override only if Cloudflare renames it."
  default     = "Workers R2 Storage Read"
}

variable "r2_write_permission_group_name" {
  type        = string
  description = "Account permission-group name granting R2 write. Override only if Cloudflare renames it."
  default     = "Workers R2 Storage Write"
}

variable "assets" {
  type = map(object({
    source_path   = string
    content_type  = string
    cache_control = optional(string, "public, max-age=31536000, immutable")
  }))

  description = "Brand assets to publish, keyed by object key (e.g. \"email/logo.png\"). Each value gives the local source path and Content-Type; cache_control defaults to long-lived immutable. Keys must match the shared contract so the app can build CDN_URL + '/' + key."

  validation {
    condition     = length(var.assets) > 0
    error_message = "assets must contain at least one entry."
  }

  validation {
    condition     = !contains(keys(var.assets), "robots.txt")
    error_message = "robots.txt is owned by this module and published from robots_allowed_prefixes; an assets entry must not shadow it."
  }
}

variable "robots_allowed_prefixes" {
  type        = list(string)
  description = "Object-key prefixes (no leading or trailing slash) that stay crawlable in the robots.txt this module publishes at the bucket root. Everything on the CDN hostname is disallowed by default so a new prefix is closed until it is listed here. A prefix earns a place here only if something that reads robots.txt has to fetch it: \"images\" qualifies because the web app's metadataBase is CDN_URL, so every og:image resolves to this hostname and a blanket disallow makes the social preview crawlers drop it. A prefix fetched only server-side has no such consumer and stays disallowed — \"email\" is the example, since email/logo.png is substituted into the mail HTML by the api and rendered by mail clients, none of which reads robots.txt. Crawlable is not indexable: the zone's response-header ruleset sets X-Robots-Tag on this hostname, which keeps even these prefixes out of search results."
  default     = ["images"]

  validation {
    condition     = alltrue([for prefix in var.robots_allowed_prefixes : !endswith(prefix, "/")])
    error_message = "robots_allowed_prefixes entries must not end with a slash; the published robots.txt adds the trailing slash itself (write \"images\", not \"images/\")."
  }

  validation {
    condition     = alltrue([for prefix in var.robots_allowed_prefixes : can(regex("^[A-Za-z0-9][A-Za-z0-9._/-]*$", prefix))])
    error_message = "robots_allowed_prefixes entries must start with a letter or digit and contain only letters, digits, dots, underscores, hyphens, and slashes (e.g. \"images\" or \"images/brand\"). Each entry is interpolated straight into the published robots.txt, so a character outside this set — a newline above all — would inject arbitrary directives and could turn the default-deny policy into allow-all."
  }
}
