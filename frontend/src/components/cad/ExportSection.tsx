import { Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { API_URL, MODEL_ENDPOINTS } from '@/lib/constants';
import type { ArtifactReceipts } from '@/types';

type ExportFormat = 'stl' | 'step' | 'glb';

interface ExportSectionProps {
  stlBase64?: string;
  stepBase64?: string;
  glbBase64?: string;
  exportFilename: string;
  setExportFilename: (v: string) => void;
  rootHashStl?: string;
  rootHashStep?: string;
  rootHashGlb?: string;
  modelId?: string;
  artifacts?: ArtifactReceipts | null;
  authHeaders?: () => Record<string, string>;
  /** User part colour overrides — triggers a fresh coloured export when set. */
  colorOverrides?: Record<string, string>;
  currentCode?: string;
  paramValues?: Record<string, number>;
}

export function ExportSection({
  stlBase64,
  stepBase64,
  glbBase64,
  exportFilename,
  setExportFilename,
  rootHashStl,
  rootHashStep,
  rootHashGlb,
  modelId,
  artifacts,
  authHeaders,
  colorOverrides,
  currentCode,
  paramValues,
}: ExportSectionProps) {
  const [downloading, setDownloading] = useState<string | null>(null);

  const hasOverrides = !!(colorOverrides && Object.keys(colorOverrides).length > 0);
  if (!stlBase64 && !stepBase64 && !glbBase64 && !artifacts?.stl && !artifacts?.step && !artifacts?.glb) {
    return null;
  }

  const downloadArtifact = async (kind: ExportFormat) => {
    if (!modelId) return;
    const filename = `${exportFilename || 'model'}.${kind}`;
    const res = await fetch(
      `${API_URL}${MODEL_ENDPOINTS.ARTIFACT_URL(modelId, kind, filename)}`,
      { headers: authHeaders?.() ?? {} },
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      throw new Error(data.error || `Download failed: ${res.status}`);
    }
    const a = document.createElement('a');
    a.href = data.url;
    a.download = data.filename || filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const downloadFrom0G = async (rootHash: string, ext: string) => {
    const res = await fetch(`${API_URL}/api/models/fetch-from-0g/${rootHash}?isBase64=true`);
    if (!res.ok) throw new Error(`Download failed: ${res.status}`);
    const data = await res.json();
    const bytes = Uint8Array.from(atob(data.data), c => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportFilename || 'model'}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadLocal = (base64: string, ext: string) => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportFilename || 'model'}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** Re-run the model with the user's colour overrides to get a coloured STEP/GLB. */
  const fetchColoredExport = async (ext: 'step' | 'glb'): Promise<string | null> => {
    if (!hasOverrides || !currentCode) return null;
    const res = await fetch(`${API_URL}/api/update-params`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(authHeaders?.() ?? {}) },
      body: JSON.stringify({
        code: currentCode,
        params: paramValues ?? {},
        color_overrides: colorOverrides,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) return null;
    return ext === 'step' ? data.stepBase64 ?? null : data.glbBase64 ?? null;
  };

  const handleDownload = async (ext: ExportFormat) => {
    setDownloading(ext);
    try {
      if ((ext === 'step' || ext === 'glb') && hasOverrides) {
        try {
          const colored = await fetchColoredExport(ext);
          if (colored) {
            downloadLocal(colored, ext);
            return;
          }
        } catch (err) {
          console.error('[export] coloured export failed, falling back:', err);
        }
      }
      if (artifacts?.[ext] && modelId) {
        await downloadArtifact(ext);
        return;
      }
      const rootHash = ext === 'stl' ? rootHashStl : ext === 'step' ? rootHashStep : rootHashGlb;
      const base64 = ext === 'stl' ? stlBase64 : ext === 'step' ? stepBase64 : glbBase64;
      if (rootHash) {
        await downloadFrom0G(rootHash, ext);
      } else if (base64) {
        downloadLocal(base64, ext);
      }
    } catch (err) {
      console.error('[storage] Download failed:', err);
    } finally {
      setDownloading(null);
    }
  };

  const formats = [
    artifacts?.stl || stlBase64 ? 'stl' : null,
    artifacts?.step || stepBase64 ? 'step' : null,
    artifacts?.glb || glbBase64 ? 'glb' : null,
  ].filter(Boolean) as ExportFormat[];

  return (
    <div className="px-4 pb-4">
      <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.02]">
        <div className="px-3.5 py-2.5">
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-adam-text-tertiary">
            Filename
          </label>
          <input
            type="text"
            value={exportFilename}
            onChange={e => setExportFilename(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
            className="w-full border-b border-white/[0.08] bg-transparent px-0.5 py-1 font-mono text-[12px] text-adam-text-primary outline-none transition-colors placeholder:text-adam-text-tertiary/60 hover:border-white/[0.15] focus:border-adam-accent/60"
            placeholder="model"
          />
        </div>
        <div className="flex gap-2 border-t border-white/[0.04] px-3.5 py-2.5">
          {formats.map(ext => (
            <button
              key={ext}
              onClick={() => void handleDownload(ext)}
              disabled={downloading === ext}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-1.5 text-[11.5px] font-medium uppercase tracking-wide text-adam-text-secondary transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-50"
            >
              {downloading === ext ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              {ext}
            </button>
          ))}
        </div>
        <div className="border-t border-white/[0.04] px-3.5 py-1.5 text-[10px] text-adam-text-tertiary/70">
          {hasOverrides ? 'Exports include your part colours' : 'Downloads from storage, with a legacy 0G fallback'}
        </div>
      </div>
    </div>
  );
}
