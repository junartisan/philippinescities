from urllib.parse import urlparse

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Philippines Business Directory API"
    app_version: str = "1.0.0"
    api_prefix: str = "/api"
    environment: str = "development"

    secret_key: str = "change-this-secret-key-in-production"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7

    database_url: str = "sqlite:///./directory.db"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    allowed_hosts: str = ""
    trusted_client_ips: str = ""

    admin_email: str | None = None
    admin_password: str | None = None

    backend_url: str = "http://localhost:8000"
    frontend_url: str = "http://localhost:3000"
    upload_dir: str = "uploads"
    max_json_body_bytes: int = 2 * 1024 * 1024
    max_multipart_body_bytes: int = 8 * 1024 * 1024
    max_cover_image_bytes: int = 5 * 1024 * 1024
    cache_enabled: bool = True
    cache_ttl_seconds: int = 60
    cache_max_entries: int = 512
    cache_max_item_bytes: int = 2 * 1024 * 1024
    max_avatar_image_bytes: int = 5 * 1024 * 1024
    google_client_id: str | None = None
    google_client_secret: str | None = None
    facebook_app_id: str | None = None
    facebook_app_secret: str | None = None
    facebook_graph_version: str = "v23.0"

    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    smtp_from_name: str = "Philippines Cities"
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False
    email_verification_expire_minutes: int = 60 * 24
    password_reset_expire_minutes: int = 60
    two_factor_challenge_expire_minutes: int = 10
    profile_confirmation_expire_minutes: int = 10

    turnstile_secret_key: str | None = None
    auth_rate_limit_enabled: bool = True
    auth_register_rate_limit: str = "5/minute"
    rate_limit_storage_uri: str = "memory://"
    auth_rate_limit_window_minutes: int = 60
    auth_rate_limit_retention_hours: int = 24
    auth_register_ip_limit: int = 5
    auth_register_email_limit: int = 2
    auth_login_ip_limit: int = 40
    auth_login_email_limit: int = 12
    auth_email_ip_limit: int = 10
    auth_email_email_limit: int = 3
    unverified_account_retention_hours: int = 24
    unverified_cleanup_interval_minutes: int = 15
    unverified_cleanup_batch_size: int = 100

    stripe_secret_key: str | None = None
    stripe_webhook_secret: str | None = None
    stripe_price_id: str | None = None
    stripe_featured_price_id: str | None = None
    stripe_currency: str = "php"
    stripe_plan_name: str = "Business article plan"
    stripe_featured_plan_name: str = "Featured listing"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        if self.cors_origins.strip() == "*":
            return ["*"]
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def trusted_client_ip_list(self) -> list[str]:
        return [ip.strip() for ip in self.trusted_client_ips.split(",") if ip.strip()]

    @property
    def allowed_host_list(self) -> list[str]:
        if self.allowed_hosts.strip():
            return [
                host.strip()
                for host in self.allowed_hosts.split(",")
                if host.strip()
            ]

        hosts = {"localhost", "127.0.0.1", "testserver"}
        for url in (self.backend_url, self.frontend_url):
            hostname = urlparse(url).hostname
            if not hostname:
                continue
            hosts.add(hostname)
            if hostname.startswith("www."):
                hosts.add(hostname[4:])
            elif hostname.count(".") == 1:
                hosts.add(f"www.{hostname}")
        return sorted(hosts)


settings = Settings()
