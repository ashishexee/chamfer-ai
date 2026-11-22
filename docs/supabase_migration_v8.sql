-- B2 artifact receipts. Safe to re-run.
ALTER TABLE saved_models
  ADD COLUMN IF NOT EXISTS storage_backend TEXT NOT NULL DEFAULT '0g',
  ADD COLUMN IF NOT EXISTS artifacts JSONB,
  ADD COLUMN IF NOT EXISTS backfill_error TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'saved_models_storage_backend_check'
  ) THEN
    ALTER TABLE saved_models
      ADD CONSTRAINT saved_models_storage_backend_check
      CHECK (storage_backend IN ('0g', 'b2'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_saved_models_backend
  ON saved_models(storage_backend, upload_status);

NOTIFY pgrst, 'reload schema';
