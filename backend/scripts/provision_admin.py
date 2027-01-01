"""Controlled server-side CLI to provision or recover a Ready Analyst AI Administrator account.

Usage (interactive):
    python scripts/provision_admin.py --email admin@yourcompany.com --name "Platform Admin"

Usage (non-interactive via environment variables — never pass passwords on CLI args):
    ADMIN_EMAIL=admin@yourcompany.com ADMIN_PASSWORD="Strong@Password1" python scripts/provision_admin.py

Recovery (reset existing admin password and revoke all prior sessions):
    python scripts/provision_admin.py --email admin@yourcompany.com --reset-password
"""

import argparse
import getpass
import os
import sys
from pathlib import Path

# Ensure backend/ is on sys.path when invoked from repo root or backend/
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database import SessionLocal, init_db
from app.services.admin_bootstrap import provision_admin_account


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Provision or recover a private Ready Analyst AI Administrator account."
    )
    parser.add_argument("--email", default=os.environ.get("ADMIN_EMAIL", ""), help="Administrator email")
    parser.add_argument(
        "--name",
        default=os.environ.get("ADMIN_FULL_NAME", "Platform Administrator"),
        help="Administrator full name",
    )
    parser.add_argument(
        "--reset-password",
        action="store_true",
        help="Reset the password if the account already exists (invalidates previous sessions).",
    )
    args = parser.parse_args()

    email = (args.email or "").strip()
    if not email:
        email = input("Administrator email: ").strip()

    password = os.environ.get("ADMIN_PASSWORD", "")
    if not password:
        password = getpass.getpass("Administrator password (min 8 chars, upper, lower, digit, symbol): ")
        confirm = getpass.getpass("Confirm administrator password: ")
        if password != confirm:
            print("ERROR: Passwords do not match.", file=sys.stderr)
            return 1

    init_db()
    db = SessionLocal()
    try:
        user = provision_admin_account(
            db=db,
            email=email,
            password=password,
            full_name=args.name,
            reset_password_if_exists=args.reset_password,
        )
        print(f"SUCCESS: Administrator account ready for {user.email} (role={user.role}, active={user.is_active}).")
        return 0
    except Exception as exc:
        print(f"ERROR: Failed to provision administrator: {exc}", file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
