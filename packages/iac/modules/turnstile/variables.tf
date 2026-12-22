variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account ID that owns the Turnstile widget."
}

variable "name" {
  type        = string
  description = "Turnstile widget name (shown in the Cloudflare dashboard)."
}

variable "domains" {
  type        = list(string)
  description = "Hostnames the widget is allowed to run on."
}

variable "mode" {
  type        = string
  description = "Turnstile widget mode: managed, non-interactive, or invisible."
  default     = "managed"

  validation {
    condition     = contains(["managed", "non-interactive", "invisible"], var.mode)
    error_message = "mode must be one of: managed, non-interactive, invisible."
  }
}
