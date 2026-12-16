"""parking_and_security_staff

Revision ID: 0003_parking_and_security_staff
Revises: 0002_reviews_and_ai_scores
Create Date: 2026-12-13 22:25:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0003_parking_and_security_staff"
down_revision: Union[str, None] = "0002_reviews_and_ai_scores"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "assigned_restaurant_id",
            postgresql.UUID(as_uuid=True),
            nullable=True,
        ),
    )
    op.create_foreign_key(
        "fk_users_assigned_restaurant_id_restaurants",
        "users",
        "restaurants",
        ["assigned_restaurant_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        op.f("ix_users_assigned_restaurant_id"),
        "users",
        ["assigned_restaurant_id"],
        unique=False,
    )

    op.create_table(
        "parking_slots",
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("slot_code", sa.String(length=16), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'vacant'"),
        ),
        sa.Column("booking_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reserved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("release_after", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["booking_id"], ["bookings.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "restaurant_id",
            "slot_code",
            name="uq_parking_slots_restaurant_slot_code",
        ),
    )
    op.create_index(
        op.f("ix_parking_slots_booking_id"),
        "parking_slots",
        ["booking_id"],
        unique=True,
    )
    op.create_index(
        op.f("ix_parking_slots_restaurant_id"),
        "parking_slots",
        ["restaurant_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_parking_slots_status"),
        "parking_slots",
        ["status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_parking_slots_status"), table_name="parking_slots")
    op.drop_index(op.f("ix_parking_slots_restaurant_id"), table_name="parking_slots")
    op.drop_index(op.f("ix_parking_slots_booking_id"), table_name="parking_slots")
    op.drop_table("parking_slots")

    op.drop_index(op.f("ix_users_assigned_restaurant_id"), table_name="users")
    op.drop_constraint(
        "fk_users_assigned_restaurant_id_restaurants",
        "users",
        type_="foreignkey",
    )
    op.drop_column("users", "assigned_restaurant_id")
