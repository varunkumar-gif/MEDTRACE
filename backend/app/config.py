from pathlib import Path
from typing import List
from urllib.parse import parse_qsl, quote, unquote, urlencode
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = ""
    # Dual Gemini API key configuration with automatic failover (server-side only)
    gemini_primary_api_key: str = ""
    gemini_secondary_api_key: str = ""
    gemini_primary_model: str = "gemini-3.5-flash-lite"
    gemini_secondary_model: str = "gemini-3.5-flash-lite"
    gemini_api_failover_enabled: bool = True
    # Legacy single-key fallback (kept for backward compatibility)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    secret_key: str = "medtrace-dev-secret-change-in-production-9f4a2e"
    access_token_expire_minutes: int = 60 * 24  # 24h for smooth hackathon demo
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    upload_dir: str = "uploads"
    seed_demo_data: bool = True

    # Supabase Storage (medical report files — private bucket, server-side only)
    storage_backend: str = "local"
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = "medtrace-medical-reports"

    @property
    def resolved_database_url(self) -> str:
        raw = (self.database_url or "").strip().strip('"').strip("'")
        if raw:
            # Split scheme and remainder safely so passwords with unencoded '@' parse cleanly
            if "://" not in raw:
                return raw
            scheme, rest = raw.split("://", 1)
            scheme_low = scheme.lower()
            if scheme_low in {"postgres", "postgresql"}:
                scheme = "postgresql+psycopg2"
            elif scheme_low == "postgresql+psycopg2":
                scheme = "postgresql+psycopg2"

            # Separate path and query string
            query = ""
            if "?" in rest:
                rest, query = rest.split("?", 1)
            path = ""
            if "/" in rest:
                authority, path_rest = rest.split("/", 1)
                path = "/" + path_rest
            else:
                authority = rest

            # Handle unencoded special characters (e.g., '@') inside password by splitting from the right
            if "@" in authority:
                userinfo, hostport = authority.rsplit("@", 1)
                if ":" in userinfo:
                    user, password = userinfo.split(":", 1)
                    # Decode once first so already-encoded sequences aren't double-encoded
                    password_encoded = quote(unquote(password), safe="")
                    authority = f"{user}:{password_encoded}@{hostport}"
                else:
                    authority = f"{userinfo}@{hostport}"
            else:
                hostport = authority

            # Enforce SSL for Supabase PostgreSQL connections unless explicitly configured
            is_supabase = "supabase.co" in hostport.lower() or "supabase.com" in hostport.lower()
            if is_supabase and scheme.startswith("postgresql"):
                q_params = dict(parse_qsl(query, keep_blank_values=True))
                q_params.setdefault("sslmode", "require")
                query = urlencode(q_params)

            return f"{scheme}://{authority}{path}" + (f"?{query}" if query else "")
        db_path = BACKEND_DIR / "medtrace_local.db"
        return f"sqlite:///{db_path.as_posix()}"

    @property
    def database_backend_label(self) -> str:
        return "postgresql (supabase)" if "postgres" in self.resolved_database_url else "sqlite (local fallback)"

    @property
    def resolved_upload_dir(self) -> Path:
        p = Path(self.upload_dir)
        if not p.is_absolute():
            p = BACKEND_DIR / p
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def resolved_primary_api_key(self) -> str:
        return (self.gemini_primary_api_key or "").strip() or (self.gemini_api_key or "").strip()

    @property
    def resolved_secondary_api_key(self) -> str:
        return (self.gemini_secondary_api_key or "").strip()

    @property
    def resolved_primary_model(self) -> str:
        return (self.gemini_primary_model or "").strip() or (self.gemini_model or "").strip() or "gemini-3.5-flash-lite"

    @property
    def resolved_secondary_model(self) -> str:
        return (self.gemini_secondary_model or "").strip() or self.resolved_primary_model

    @property
    def gemini_primary_configured(self) -> bool:
        return bool(self.resolved_primary_api_key)

    @property
    def gemini_secondary_configured(self) -> bool:
        return bool(self.resolved_secondary_api_key)

    @property
    def gemini_keys_independent(self) -> bool:
        p = self.resolved_primary_api_key
        s = self.resolved_secondary_api_key
        return bool(p and s and p != s)

    @property
    def supabase_storage_configured(self) -> bool:
        return bool(
            (self.supabase_url or "").strip()
            and (self.supabase_service_role_key or "").strip()
            and (self.supabase_storage_bucket or "").strip()
        )

    @property
    def gemini_configured(self) -> bool:
        return bool(self.resolved_primary_api_key or self.resolved_secondary_api_key)


settings = Settings()
