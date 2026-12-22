provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

provider "github" {
  token = var.github_token
  owner = local.github_owner
}

provider "aws" {
  alias  = "r2"
  region = "auto"

  access_key = module.static_assets.r2_access_key_id
  secret_key = module.static_assets.r2_secret_access_key

  endpoints {
    s3 = "https://${var.cloudflare_account_id}.r2.cloudflarestorage.com"
  }

  skip_credentials_validation = true
  skip_region_validation      = true
  skip_requesting_account_id  = true
  skip_metadata_api_check     = true
  s3_use_path_style           = true
}
