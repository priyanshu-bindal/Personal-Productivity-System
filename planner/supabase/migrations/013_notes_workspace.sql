-- Migration: 013_notes_workspace.sql
-- Add workspace organization metadata to notes table

ALTER TABLE notes
ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS folder TEXT,
ADD COLUMN IF NOT EXISTS sort_order INTEGER;

CREATE INDEX IF NOT EXISTS idx_notes_workspace
ON notes(user_id, is_pinned DESC, sort_order ASC NULLS LAST, updated_at DESC);
