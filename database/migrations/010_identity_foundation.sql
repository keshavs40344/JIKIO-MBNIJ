BEGIN;
CREATE TABLE public.jikio_users (
 id text PRIMARY KEY CHECK (btrim(id)<>''),
 email text NOT NULL CHECK (btrim(email)<>''),
 phone text,
 password_hash text NOT NULL,
 role text NOT NULL DEFAULT 'CUSTOMER' CHECK(role IN ('CUSTOMER','SELLER_APPLICANT','APPROVED_SELLER','CATALOG_MODERATOR','FINANCE_OPERATOR','SUPER_ADMIN')),
 is_active boolean NOT NULL DEFAULT true,
 is_mfa_enabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX jikio_users_email_unique ON public.jikio_users(lower(email));
CREATE TABLE public.jikio_sessions (
 id text PRIMARY KEY,
 user_id text NOT NULL REFERENCES public.jikio_users(id) ON DELETE CASCADE,
 token_hash text NOT NULL,
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 ip_hash text,
 user_agent text,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(expires_at>created_at)
);
CREATE INDEX jikio_sessions_user_idx ON public.jikio_sessions(user_id);
ALTER TABLE public.jikio_sellers ADD COLUMN user_id text UNIQUE REFERENCES public.jikio_users(id);
ALTER TABLE public.jikio_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jikio_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jikio_users,public.jikio_sessions FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
 EXECUTE format('REVOKE ALL ON public.jikio_users,public.jikio_sessions FROM %I',r);
 END LOOP;
END $$;
COMMIT;
