"""reviews_and_ai_scores

Revision ID: 0002_reviews_and_ai_scores
Revises: 0001_initial
Create Date: 2026-12-13 16:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0002_reviews_and_ai_scores"
down_revision: Union[str, None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "reviews",
        sa.Column("restaurant_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("booking_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False),
        sa.Column("absa_scores", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("nrc_score", sa.Float(), nullable=False),
        sa.Column("liwc_score", sa.Float(), nullable=False),
        sa.Column("dominant_emotion", sa.String(length=32), nullable=False),
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["booking_id"], ["bookings.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_reviews_booking_id"), "reviews", ["booking_id"], unique=True)
    op.create_index(op.f("ix_reviews_restaurant_id"), "reviews", ["restaurant_id"], unique=False)
    op.create_index(op.f("ix_reviews_user_id"), "reviews", ["user_id"], unique=False)

    op.add_column(
        "restaurants",
        sa.Column("ai_absa_food", sa.Float(), nullable=False, server_default=sa.text("0.5")),
    )
    op.add_column(
        "restaurants",
        sa.Column("ai_absa_service", sa.Float(), nullable=False, server_default=sa.text("0.5")),
    )
    op.add_column(
        "restaurants",
        sa.Column("ai_absa_ambience", sa.Float(), nullable=False, server_default=sa.text("0.5")),
    )
    op.add_column(
        "restaurants",
        sa.Column("ai_absa_value", sa.Float(), nullable=False, server_default=sa.text("0.5")),
    )
    op.add_column(
        "restaurants",
        sa.Column("ai_nrc_score", sa.Float(), nullable=False, server_default=sa.text("0.5")),
    )
    op.add_column(
        "restaurants",
        sa.Column("ai_liwc_score", sa.Float(), nullable=False, server_default=sa.text("0.5")),
    )
    op.add_column(
        "restaurants",
        sa.Column(
            "ai_dominant_emotion",
            sa.String(length=32),
            nullable=False,
            server_default=sa.text("'neutral'"),
        ),
    )


def downgrade() -> None:
    op.drop_column("restaurants", "ai_dominant_emotion")
    op.drop_column("restaurants", "ai_liwc_score")
    op.drop_column("restaurants", "ai_nrc_score")
    op.drop_column("restaurants", "ai_absa_value")
    op.drop_column("restaurants", "ai_absa_ambience")
    op.drop_column("restaurants", "ai_absa_service")
    op.drop_column("restaurants", "ai_absa_food")

    op.drop_index(op.f("ix_reviews_user_id"), table_name="reviews")
    op.drop_index(op.f("ix_reviews_restaurant_id"), table_name="reviews")
    op.drop_index(op.f("ix_reviews_booking_id"), table_name="reviews")
    op.drop_table("reviews")
