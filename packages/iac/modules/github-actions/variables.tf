variable "repository" {
  type        = string
  description = "GitHub repository name (without the owner) whose Actions config is managed."
}

variable "variables" {
  type        = map(string)
  description = "GitHub Actions repository variables (non-secret), name => value."
  default     = {}
}

variable "secrets" {
  type        = map(string)
  sensitive   = true
  description = "GitHub Actions repository secrets, name => value."
  default     = {}
}
