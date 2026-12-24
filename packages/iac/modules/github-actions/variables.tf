variable "repository" {
  type        = string
  description = "GitHub repository name (without the owner) whose Actions config is managed."
}

variable "environment" {
  type        = string
  description = "Existing GitHub environment that receives the secrets; the deploy job in main.yml runs in it."
  default     = "production"
}

variable "variables" {
  type        = map(string)
  description = "GitHub Actions repository variables (non-secret), name => value."
  default     = {}
}

variable "secrets" {
  type        = map(string)
  sensitive   = true
  description = "GitHub Actions secrets, name => value, published to the environment and to the repository."
  default     = {}
}
