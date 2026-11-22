import 'dotenv/config';
import { supabase } from '../src/services/db';
import { fetchModelContents } from '../src/services/modelContents';

async function main() {
  const targetId = process.argv[2];
  if (targetId) {
    const { data: row } = await supabase
      .from('saved_models')
      .select('*')
      .eq('id', targetId)
      .single();
    if (!row) throw new Error(`No row ${targetId}`);
    const contents = await fetchModelContents(row);
    console.log(
      'TARGET',
      row.id,
      'backend=' + row.storage_backend,
      'code=' + (contents.code?.length ?? 0),
      'stl=' + (contents.stlBase64?.length ?? 0),
      'step=' + (contents.stepBase64?.length ?? 0),
      'glb=' + (contents.glbBase64?.length ?? 0),
      'dimViews=' + Object.keys(contents.dimViews ?? {}).length,
    );
    return;
  }

  const { data: b2Rows } = await supabase
    .from('saved_models')
    .select('*')
    .eq('storage_backend', 'b2')
    .eq('upload_status', 'complete')
    .order('updated_at', { ascending: false })
    .limit(3);

  for (const row of b2Rows ?? []) {
    try {
      const contents = await fetchModelContents(row);
      console.log(
        'B2 OK',
        row.id,
        'code=' + (contents.code?.length ?? 0),
        'stl=' + (contents.stlBase64?.length ?? 0),
        'step=' + (contents.stepBase64?.length ?? 0),
        'glb=' + (contents.glbBase64?.length ?? 0),
        'dimViews=' + Object.keys(contents.dimViews ?? {}).length,
      );
    } catch (err) {
      console.log('B2 FAIL', row.id, err instanceof Error ? err.message : err);
    }
  }

  const { data: legacyRows } = await supabase
    .from('saved_models')
    .select('*')
    .eq('storage_backend', '0g')
    .eq('upload_status', 'complete')
    .order('updated_at', { ascending: false })
    .limit(5);

  for (const row of legacyRows ?? []) {
    try {
      const contents = await fetchModelContents(row);
      console.log(
        '0G OK',
        row.id,
        'code=' + (contents.code?.length ?? 0),
        'stl=' + (contents.stlBase64?.length ?? 0),
      );
      break;
    } catch (err) {
      console.log('0G FAIL', row.id, err instanceof Error ? err.message : err);
    }
  }
}

main().catch((err) => {
  console.error('verify failed:', err);
  process.exitCode = 1;
});
