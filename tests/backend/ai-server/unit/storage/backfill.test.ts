import { describe, expect, it } from 'vitest';
import { planBackfill } from '../../../../../backend/ai-server/src/lib/backfill';

const row = (over: Record<string, unknown>) => ({
  id: 'm1',
  chat_session_id: 's1',
  user_wallet: '0xwallet',
  version: 1,
  upload_status: 'complete',
  storage_backend: '0g',
  root_hash_code: 'rh-code',
  ...over,
});

describe('planBackfill', () => {
  it('selects complete 0G rows with a code hash', () => {
    const plan = planBackfill([row({})], { force: false });
    expect(plan.candidates).toHaveLength(1);
  });

  it('skips B2 rows, failed rows, and rows without a code hash', () => {
    const plan = planBackfill(
      [
        row({ id: 'b2', storage_backend: 'b2' }),
        row({ id: 'failed', upload_status: 'failed' }),
        row({ id: 'no-code', root_hash_code: null }),
      ],
      { force: false },
    );
    expect(plan.candidates).toHaveLength(0);
    expect(plan.skipped).toEqual({ alreadyB2: 1, notComplete: 1, noCode: 1 });
  });

  it('re-selects B2 rows when force is true', () => {
    const plan = planBackfill([row({ storage_backend: 'b2' })], { force: true });
    expect(plan.candidates).toHaveLength(1);
  });
});
