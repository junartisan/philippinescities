import time

from sqlalchemy import inspect
from sqlalchemy.engine import Engine
from sqlalchemy.exc import OperationalError


def ensure_schema(engine: Engine) -> None:
    for attempt in range(6):
        try:
            if engine.dialect.name == "postgresql":
                with engine.connect() as lock_connection:
                    lock_connection.exec_driver_sql("SELECT pg_advisory_lock(784512345)")
                    try:
                        _ensure_schema_unlocked(engine)
                    finally:
                        lock_connection.exec_driver_sql("SELECT pg_advisory_unlock(784512345)")
            else:
                _ensure_schema_unlocked(engine)
            return
        except OperationalError as exc:
            if attempt == 5 or "deadlock" not in str(exc).lower():
                raise
            time.sleep(1 + attempt)


def _ensure_schema_unlocked(engine: Engine) -> None:
    inspector = inspect(engine)
    timestamp_type = (
        "TIMESTAMP WITH TIME ZONE" if engine.dialect.name == "postgresql" else "DATETIME"
    )
    json_type = "JSONB" if engine.dialect.name == "postgresql" else "JSON"
    if "users" not in inspector.get_table_names():
        return

    existing = {column["name"] for column in inspector.get_columns("users")}
    with engine.begin() as connection:
        if "has_password" not in existing:
            connection.exec_driver_sql("ALTER TABLE users ADD COLUMN has_password BOOLEAN")
        if "avatar_url" not in existing:
            connection.exec_driver_sql("ALTER TABLE users ADD COLUMN avatar_url VARCHAR(500)")
        if "google_id" not in existing:
            connection.exec_driver_sql("ALTER TABLE users ADD COLUMN google_id VARCHAR(255)")
        if "facebook_id" not in existing:
            connection.exec_driver_sql("ALTER TABLE users ADD COLUMN facebook_id VARCHAR(255)")
        if "stripe_customer_id" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN stripe_customer_id VARCHAR(255)"
            )
        if "display_name" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN display_name VARCHAR(120)"
            )
        if "phone_e164" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN phone_e164 VARCHAR(30)"
            )
        if "additional_phones" not in existing:
            connection.exec_driver_sql(
                f"ALTER TABLE users ADD COLUMN additional_phones {json_type}"
            )
        connection.exec_driver_sql(
            "UPDATE users SET additional_phones = '[]' "
            "WHERE additional_phones IS NULL"
        )
        if "primary_psgc_code" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN primary_psgc_code VARCHAR(20)"
            )
        if "address" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN address VARCHAR(300)"
            )
        if "address_line2" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN address_line2 VARCHAR(200)"
            )
        if "barangay" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN barangay VARCHAR(120)"
            )
        if "postal_code" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN postal_code VARCHAR(20)"
            )
        if "google_maps_url" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN google_maps_url VARCHAR(500)"
            )
        if "landmark_note" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN landmark_note VARCHAR(500)"
            )
        if "is_provider_active" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN is_provider_active BOOLEAN NOT NULL DEFAULT FALSE"
            )
        added_email_verified_at = "email_verified_at" not in existing
        if added_email_verified_at:
            connection.exec_driver_sql(
                f"ALTER TABLE users ADD COLUMN email_verified_at {timestamp_type}"
            )
        if "totp_secret_encrypted" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN totp_secret_encrypted VARCHAR(500)"
            )
        if "totp_enabled_at" not in existing:
            connection.exec_driver_sql(
                f"ALTER TABLE users ADD COLUMN totp_enabled_at {timestamp_type}"
            )
        if "totp_recovery_codes" not in existing:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN totp_recovery_codes TEXT"
            )
        connection.exec_driver_sql(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_google_id ON users (google_id)"
        )
        connection.exec_driver_sql(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_facebook_id ON users (facebook_id)"
        )
        connection.exec_driver_sql(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_stripe_customer_id "
            "ON users (stripe_customer_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_users_primary_psgc_code "
            "ON users (primary_psgc_code)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_users_is_provider_active "
            "ON users (is_provider_active)"
        )
        if added_email_verified_at:
            connection.exec_driver_sql(
                "UPDATE users SET email_verified_at = COALESCE(email_verified_at, created_at) "
                "WHERE email_verified_at IS NULL"
            )

    if "user_verifications" in inspector.get_table_names():
        existing = {
            column["name"] for column in inspector.get_columns("user_verifications")
        }
        if "admin_notes" not in existing:
            with engine.begin() as connection:
                connection.exec_driver_sql(
                    "ALTER TABLE user_verifications ADD COLUMN admin_notes VARCHAR(1000)"
                )

    if "businesses" in inspector.get_table_names():
        existing = {column["name"] for column in inspector.get_columns("businesses")}
        with engine.begin() as connection:
            if "address_line2" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN address_line2 VARCHAR(200)"
                )
            if "barangay" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN barangay VARCHAR(120)"
                )
            if "postal_code" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN postal_code VARCHAR(20)"
                )
            if "stripe_subscription_id" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN stripe_subscription_id VARCHAR(255)"
                )
            if "stripe_price_id" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN stripe_price_id VARCHAR(255)"
                )
            if "subscription_plan_key" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN subscription_plan_key VARCHAR(50)"
                )
            if "subscription_status" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN subscription_status VARCHAR(32)"
                )
            if "subscription_current_period_end" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN "
                    f"subscription_current_period_end {timestamp_type}"
                )
            if "manual_paid_until" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN "
                    f"manual_paid_until {timestamp_type}"
                )
            if "article_access_override" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN article_access_override VARCHAR(20)"
                )
            if "article_access_notes" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN article_access_notes VARCHAR(1000)"
                )
            if "featured_until" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN "
                    f"featured_until {timestamp_type}"
                )
            if "parent_id" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN parent_id INTEGER"
                )
            if "hours" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN hours VARCHAR(500)"
                )
            if "google_maps_url" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN google_maps_url VARCHAR(500)"
                )
            if "promo_headline" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN promo_headline VARCHAR(200)"
                )
            if "promo_details" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN promo_details TEXT"
                )
            if "verification_status" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN verification_status VARCHAR(20) "
                    "NOT NULL DEFAULT 'unverified'"
                )
            if "verification_method" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN verification_method VARCHAR(20)"
                )
            if "verification_reference" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN verification_reference VARCHAR(500)"
                )
            if "verification_notes" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN verification_notes VARCHAR(1000)"
                )
            if "verified_by_id" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE businesses ADD COLUMN verified_by_id INTEGER"
                )
            if "verified_at" not in existing:
                connection.exec_driver_sql(
                    f"ALTER TABLE businesses ADD COLUMN verified_at {timestamp_type}"
                )
            connection.exec_driver_sql(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_businesses_stripe_subscription_id "
                "ON businesses (stripe_subscription_id)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_businesses_featured_until "
                "ON businesses (featured_until)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_businesses_parent_id "
                "ON businesses (parent_id)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_businesses_verification_status "
                "ON businesses (verification_status)"
            )
            if engine.dialect.name == "postgresql":
                foreign_keys = {
                    foreign_key["name"]
                    for foreign_key in inspector.get_foreign_keys("businesses")
                }
                if "fk_businesses_parent_id" not in foreign_keys:
                    connection.exec_driver_sql(
                        "ALTER TABLE businesses ADD CONSTRAINT fk_businesses_parent_id "
                        "FOREIGN KEY (parent_id) REFERENCES businesses(id) ON DELETE SET NULL"
                    )

    if "categories" in inspector.get_table_names():
        existing = {column["name"] for column in inspector.get_columns("categories")}
        with engine.begin() as connection:
            if "parent_id" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE categories ADD COLUMN parent_id INTEGER"
                )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_categories_parent_id "
                "ON categories (parent_id)"
            )
            if engine.dialect.name == "postgresql":
                foreign_keys = {
                    foreign_key["name"]
                    for foreign_key in inspector.get_foreign_keys("categories")
                }
                if "fk_categories_parent_id" not in foreign_keys:
                    connection.exec_driver_sql(
                        "ALTER TABLE categories ADD CONSTRAINT fk_categories_parent_id "
                        "FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL"
                    )

    if "city_posts" in inspector.get_table_names():
        existing = {column["name"] for column in inspector.get_columns("city_posts")}
        columns = {column["name"]: column for column in inspector.get_columns("city_posts")}
        with engine.begin() as connection:
            if "blog_category_id" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE city_posts ADD COLUMN blog_category_id INTEGER"
                )
            if "parent_id" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE city_posts ADD COLUMN parent_id INTEGER"
                )
            if columns.get("city_id", {}).get("nullable") is False:
                if engine.dialect.name == "postgresql":
                    connection.exec_driver_sql(
                        "ALTER TABLE city_posts ALTER COLUMN city_id DROP NOT NULL"
                    )
                elif engine.dialect.name == "sqlite":
                    # SQLite cannot alter column nullability in-place; app/schema handles this for fresh DBs.
                    pass
            if "review_status" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE city_posts ADD COLUMN review_status VARCHAR(20) "
                    "NOT NULL DEFAULT 'approved'"
                )
            if "review_notes" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE city_posts ADD COLUMN review_notes VARCHAR(1000)"
                )
            if "reviewed_by_id" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE city_posts ADD COLUMN reviewed_by_id INTEGER"
                )
            if "reviewed_at" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE city_posts ADD COLUMN "
                    f"reviewed_at {timestamp_type}"
                )
            if "source_id" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE city_posts ADD COLUMN source_id VARCHAR(100)"
                )
            if "source_url" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE city_posts ADD COLUMN source_url VARCHAR(500)"
                )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_city_posts_source_id "
                "ON city_posts (source_id)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_city_posts_source_url "
                "ON city_posts (source_url)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_city_posts_parent_id "
                "ON city_posts (parent_id)"
            )
            if engine.dialect.name == "postgresql":
                foreign_keys = {
                    foreign_key["name"]
                    for foreign_key in inspector.get_foreign_keys("city_posts")
                }
                if "fk_city_posts_parent_id" not in foreign_keys:
                    connection.exec_driver_sql(
                        "ALTER TABLE city_posts ADD CONSTRAINT fk_city_posts_parent_id "
                        "FOREIGN KEY (parent_id) REFERENCES city_posts(id) ON DELETE SET NULL"
                    )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_city_posts_blog_category_id "
                "ON city_posts (blog_category_id)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_city_posts_review_status "
                "ON city_posts (review_status)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_city_posts_reviewed_by_id "
                "ON city_posts (reviewed_by_id)"
            )

    if "city_post_comments" in inspector.get_table_names():
        with engine.begin() as connection:
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_city_post_comments_city_post_id "
                "ON city_post_comments (city_post_id)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_city_post_comments_user_id "
                "ON city_post_comments (user_id)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_city_post_comments_created_at "
                "ON city_post_comments (created_at)"
            )

    if "manual_payments" in inspector.get_table_names():
        existing = {column["name"] for column in inspector.get_columns("manual_payments")}
        with engine.begin() as connection:
            if "paid_until" not in existing:
                connection.exec_driver_sql(
                    f"ALTER TABLE manual_payments ADD COLUMN paid_until {timestamp_type}"
                )
            if "plan_key" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE manual_payments ADD COLUMN plan_key VARCHAR(50)"
                )
            if "amount_php" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE manual_payments ADD COLUMN amount_php INTEGER"
                )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_manual_payments_plan_key "
                "ON manual_payments (plan_key)"
            )

    if "featured_requests" in inspector.get_table_names():
        existing = {column["name"] for column in inspector.get_columns("featured_requests")}
        with engine.begin() as connection:
            if "plan_key" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE featured_requests ADD COLUMN plan_key VARCHAR(50)"
                )
            if "amount_php" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE featured_requests ADD COLUMN amount_php INTEGER"
                )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_featured_requests_plan_key "
                "ON featured_requests (plan_key)"
            )

    if "blog_contributor_profiles" in inspector.get_table_names():
        existing = {
            column["name"] for column in inspector.get_columns("blog_contributor_profiles")
        }
        with engine.begin() as connection:
            if "headline" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE blog_contributor_profiles ADD COLUMN headline VARCHAR(120)"
                )
            if "bio" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE blog_contributor_profiles ADD COLUMN bio VARCHAR(1000)"
                )
            if "credentials" not in existing:
                connection.exec_driver_sql(
                    "ALTER TABLE blog_contributor_profiles ADD COLUMN credentials VARCHAR(1000)"
                )

    inspector = inspect(engine)
    table_names = inspector.get_table_names()
    id_type = "SERIAL PRIMARY KEY" if engine.dialect.name == "postgresql" else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with engine.begin() as connection:
        if "site_settings" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS site_settings ("
                "key VARCHAR(100) PRIMARY KEY, "
                "value TEXT, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        if "subscription_plans" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS subscription_plans ("
                f"id {id_type}, "
                "key VARCHAR(50) NOT NULL UNIQUE, "
                "name VARCHAR(120) NOT NULL, "
                "interval VARCHAR(20) NOT NULL, "
                "amount_php INTEGER NOT NULL DEFAULT 0, "
                "max_categories INTEGER NOT NULL DEFAULT 1, "
                "is_active BOOLEAN NOT NULL DEFAULT TRUE, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        else:
            plan_columns = {
                column["name"]
                for column in inspector.get_columns("subscription_plans")
            }
            if "max_categories" not in plan_columns:
                connection.exec_driver_sql(
                    "ALTER TABLE subscription_plans ADD COLUMN max_categories INTEGER NOT NULL DEFAULT 1"
                )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_subscription_plans_key ON subscription_plans (key)"
        )
        if "business_categories" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS business_categories ("
                f"id {id_type}, "
                "business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, "
                "category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE, "
                "UNIQUE(business_id, category_id))"
            )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_categories_business_id ON business_categories (business_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_categories_category_id ON business_categories (category_id)"
        )
        if "featured_plans" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS featured_plans ("
                f"id {id_type}, "
                "key VARCHAR(50) NOT NULL UNIQUE, "
                "name VARCHAR(120) NOT NULL, "
                "interval VARCHAR(20) NOT NULL, "
                "amount_php INTEGER NOT NULL DEFAULT 0, "
                "is_active BOOLEAN NOT NULL DEFAULT TRUE, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_featured_plans_key ON featured_plans (key)"
        )
        if "user_roles" not in table_names:
            connection.exec_driver_sql(
                "CREATE TABLE IF NOT EXISTS user_roles ("
                "user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, "
                "role VARCHAR(20) NOT NULL, "
                "PRIMARY KEY (user_id, role))"
            )
        connection.exec_driver_sql(
            "INSERT INTO user_roles (user_id, role) "
            "SELECT id, role FROM users "
            "WHERE NOT EXISTS ("
            "SELECT 1 FROM user_roles ur WHERE ur.user_id = users.id"
            ")"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_user_roles_role ON user_roles (role)"
        )
        if "business_team_members" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS business_team_members ("
                f"id {id_type}, "
                "business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, "
                "user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, "
                "role VARCHAR(20) NOT NULL, "
                "created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL, "
                "CONSTRAINT uq_business_team_business_user UNIQUE (business_id, user_id))"
            )
        if "business_invitations" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS business_invitations ("
                f"id {id_type}, "
                "business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, "
                "email VARCHAR(255) NOT NULL, "
                "role VARCHAR(20) NOT NULL, "
                "token_hash VARCHAR(64) NOT NULL UNIQUE, "
                "status VARCHAR(20) NOT NULL DEFAULT 'pending', "
                "message VARCHAR(1000), "
                f"expires_at {timestamp_type} NOT NULL, "
                "invited_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL, "
                "accepted_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        if "business_verifications" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS business_verifications ("
                f"id {id_type}, "
                "business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, "
                "method VARCHAR(20) NOT NULL, "
                "status VARCHAR(20) NOT NULL DEFAULT 'pending', "
                "reference VARCHAR(500), "
                "document_url VARCHAR(500), "
                "notes VARCHAR(1000), "
                "admin_notes VARCHAR(1000), "
                "submitted_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL, "
                "reviewed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL, "
                f"reviewed_at {timestamp_type}, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_team_members_business_id "
            "ON business_team_members (business_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_team_members_user_id "
            "ON business_team_members (user_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_invitations_business_id "
            "ON business_invitations (business_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_invitations_email "
            "ON business_invitations (email)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_invitations_status "
            "ON business_invitations (status)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_verifications_business_id "
            "ON business_verifications (business_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_verifications_status "
            "ON business_verifications (status)"
        )
        if "service_notifications" not in table_names:
            connection.exec_driver_sql(
                "CREATE TABLE IF NOT EXISTS service_notifications ("
                "id VARCHAR(36) PRIMARY KEY, "
                "user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, "
                "type VARCHAR(40) NOT NULL, "
                "title VARCHAR(200) NOT NULL, "
                "body TEXT NOT NULL, "
                "link VARCHAR(500), "
                "related_booking_id VARCHAR(36), "
                "related_business_id INTEGER, "
                "related_article_id INTEGER, "
                "related_message_id INTEGER, "
                "is_read BOOLEAN NOT NULL DEFAULT FALSE, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_service_notifications_user_id "
            "ON service_notifications (user_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_service_notifications_is_read "
            "ON service_notifications (is_read)"
        )
        if "service_notifications" in inspector.get_table_names():
            notification_columns = {
                column["name"] for column in inspector.get_columns("service_notifications")
            }
            if "related_business_id" not in notification_columns:
                connection.exec_driver_sql(
                    "ALTER TABLE service_notifications ADD COLUMN related_business_id INTEGER"
                )
            if "related_article_id" not in notification_columns:
                connection.exec_driver_sql(
                    "ALTER TABLE service_notifications ADD COLUMN related_article_id INTEGER"
                )
            if "related_message_id" not in notification_columns:
                connection.exec_driver_sql(
                    "ALTER TABLE service_notifications ADD COLUMN related_message_id INTEGER"
                )
            # widen type for new notification kinds
            if engine.dialect.name == "postgresql":
                connection.exec_driver_sql(
                    "ALTER TABLE service_notifications ALTER COLUMN type TYPE VARCHAR(40)"
                )

        table_names = set(inspector.get_table_names())
        if "business_messages" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS business_messages ("
                f"id {id_type}, "
                "business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, "
                "sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, "
                "sender_name VARCHAR(120) NOT NULL, "
                "sender_email VARCHAR(255) NOT NULL, "
                "sender_phone VARCHAR(30), "
                "subject VARCHAR(200) NOT NULL, "
                "body VARCHAR(4000) NOT NULL, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_messages_business_id ON business_messages (business_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_messages_sender_id ON business_messages (sender_id)"
        )

        if "business_message_replies" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS business_message_replies ("
                f"id {id_type}, "
                "message_id INTEGER NOT NULL REFERENCES business_messages(id) ON DELETE CASCADE, "
                "user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, "
                "body VARCHAR(4000) NOT NULL, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_message_replies_message_id ON business_message_replies (message_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_business_message_replies_user_id ON business_message_replies (user_id)"
        )

        if "article_event_responses" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS article_event_responses ("
                f"id {id_type}, "
                "article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE, "
                "user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, "
                "body VARCHAR(2000) NOT NULL, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL, "
                "UNIQUE(article_id, user_id))"
            )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_article_event_responses_article_id ON article_event_responses (article_id)"
        )

        if "visit_events" not in inspector.get_table_names():
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS visit_events ("
                f"id {id_type}, "
                "kind VARCHAR(20) NOT NULL, "
                "method VARCHAR(10), "
                "path VARCHAR(500) NOT NULL, "
                "referrer_host VARCHAR(255), "
                "utm_source VARCHAR(120), "
                "utm_medium VARCHAR(120), "
                "utm_campaign VARCHAR(120), "
                "status_code INTEGER, "
                "duration_ms INTEGER, "
                "device_type VARCHAR(20), "
                "browser VARCHAR(50), "
                "os VARCHAR(50), "
                "country VARCHAR(10), "
                "is_bot BOOLEAN NOT NULL DEFAULT FALSE, "
                "visitor_hash VARCHAR(64), "
                "session_hash VARCHAR(64), "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_visit_events_created_at ON visit_events (created_at)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_visit_events_kind_created_at ON visit_events (kind, created_at)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_visit_events_path_created_at ON visit_events (path, created_at)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_visit_events_visitor_hash ON visit_events (visitor_hash)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_visit_events_session_hash ON visit_events (session_hash)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_visit_events_is_bot ON visit_events (is_bot)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_article_event_responses_user_id ON article_event_responses (user_id)"
        )

        if "article_event_response_replies" not in table_names:
            connection.exec_driver_sql(
                f"CREATE TABLE IF NOT EXISTS article_event_response_replies ("
                f"id {id_type}, "
                "response_id INTEGER NOT NULL REFERENCES article_event_responses(id) ON DELETE CASCADE, "
                "user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, "
                "body VARCHAR(2000) NOT NULL, "
                f"created_at {timestamp_type} NOT NULL, "
                f"updated_at {timestamp_type} NOT NULL)"
            )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_article_event_response_replies_response_id ON article_event_response_replies (response_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_article_event_response_replies_user_id ON article_event_response_replies (user_id)"
        )
