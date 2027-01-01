# Private Administrator Provisioning & Recovery Guide

Ready Analyst AI enforces **strict private administrator access**:

- There is **no public Admin Login**, **no public admin registration endpoint**, and **no default/hardcoded administrator account**.
- Administrator privileges (`role = "admin"`) can **only** be assigned server-side.
- Every `/api/admin/*` and `/api/feedback/admin/*` endpoint verifies both a valid non-revoked JWT and a live database lookup confirming `user.role == "admin"` and `user.is_active == True`. Normal users receive `HTTP 403 Forbidden`.

---

## Option 1: Provision or Promote an Admin via Server CLI (Recommended)

Run the server-side provisioning script from the `backend/` directory (never pass passwords as CLI arguments; use the interactive prompt or temporary environment variables):

```bash
cd backend
python scripts/provision_admin.py --email your-admin@company.com --name "Platform Administrator"
```

Non-interactive (CI / container exec):

```bash
ADMIN_EMAIL="your-admin@company.com" \
ADMIN_FULL_NAME="Platform Administrator" \
ADMIN_PASSWORD="<strong-password>" \
python backend/scripts/provision_admin.py
```

Password policy enforced server-side: minimum 8 characters with uppercase, lowercase, number, and special symbol.

---

## Option 2: Controlled Environment Bootstrap (Cloud Hosting e.g. Render)

When shell access is unavailable (such as Render Free Tier), set these server-side environment variables temporarily in your Render service **Environment** settings:

- `BOOTSTRAP_ADMIN_EMAIL` — Your private administrator email
- `BOOTSTRAP_ADMIN_PASSWORD` — A strong password meeting the password policy
- `BOOTSTRAP_ADMIN_NAME` — Optional display name (default: `Platform Administrator`)

On startup, `bootstrap_admin_from_env()` creates or promotes that exact email to `role = "admin"`.
- If either variable is unset, startup does **nothing** (no default admin is ever created).
- After the initial admin account is provisioned (with persistent PostgreSQL `DATABASE_URL`), you may remove `BOOTSTRAP_ADMIN_PASSWORD` from the environment.

---

## Accessing the Private Admin Console

1. Sign in through the standard `/login` screen using your administrator email and password.
2. Only verified `ADMIN` accounts see **Admin Console** in the workspace sidebar (`/app/admin`).
3. Normal users (`user`, `analyst`, `viewer`) never see the Admin Console link, are redirected to `/app/overview` if they visit `/app/admin` directly, and receive `403 Forbidden` if they call any `/api/admin/*` endpoint directly.

---

## Administrator Account Recovery

If an administrator password is lost or compromised:

```bash
cd backend
python scripts/provision_admin.py --email your-admin@company.com --reset-password
```

Using `--reset-password` updates the PBKDF2-SHA256 password hash **and** increments `user.token_version`, immediately invalidating all previously issued access and refresh tokens for that account.
