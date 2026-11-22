export interface BackfillRow {
  id: string;
  chat_session_id: string;
  user_wallet: string;
  version: number;
  upload_status: string;
  storage_backend: string | null;
  root_hash_code: string | null;
  root_hash_stl?: string | null;
  root_hash_step?: string | null;
  root_hash_glb?: string | null;
  root_hash_dim_views?: string | null;
  [key: string]: unknown;
}

export interface BackfillPlan {
  candidates: BackfillRow[];
  skipped: { alreadyB2: number; notComplete: number; noCode: number };
}

export function planBackfill(
  rows: BackfillRow[],
  options: { force: boolean },
): BackfillPlan {
  const skipped = { alreadyB2: 0, notComplete: 0, noCode: 0 };
  const candidates: BackfillRow[] = [];

  for (const row of rows) {
    if (!options.force && row.storage_backend === 'b2') {
      skipped.alreadyB2 += 1;
      continue;
    }
    if (row.upload_status !== 'complete') {
      skipped.notComplete += 1;
      continue;
    }
    if (!row.root_hash_code) {
      skipped.noCode += 1;
      continue;
    }
    candidates.push(row);
  }

  return { candidates, skipped };
}
