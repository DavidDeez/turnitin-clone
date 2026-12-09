"""Initial VeritasAI normalized schema.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-09
"""
from __future__ import annotations

from alembic import op
from app.db.base import Base
import app.db.models  # noqa: F401

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        # Enable pgvector extension when running on PostgreSQL if available
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    Base.metadata.create_all(bind=bind)


def downgrade() -> None:
    bind = op.get_bind()
    Base.metadata.drop_all(bind=bind)
