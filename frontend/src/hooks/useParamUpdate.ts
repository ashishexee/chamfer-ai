import { useState, useRef, useCallback } from 'react';
import type { Design, ParameterSchema, ValidationContract } from '@/types';
import { API_URL } from '@/lib/constants';

interface UseParamUpdateOptions {
  currentCode: string;
  validationContract?: ValidationContract | null;
  stlObjectUrl: string | null;
  onStlUpdate: (url: string) => void;
  /** Keep the store's revocable object URL in sync with the live URL. */
  onStlObjectUrlUpdate?: (url: string | null) => void;
  onStepUpdate: (base64: string) => void;
  onGlbBase64Update?: (base64: string) => void;
  onStlBase64Update: (base64: string) => void;
  onRevokeUrl: (url: string) => void;
  /** Substituted source from the server, so the code preview stays in sync. */
  onCodeUpdate?: (code: string) => void;
  onParametersUpdate: (params: Record<string, ParameterSchema>) => void;
  onSnapshotsUpdate?: (snapshots: Record<string, string>) => void;
  onDimViewsUpdate?: (dimViews: Record<string, string>) => void;
  onInspectionUpdate?: (inspection: any) => void;
  onDesignUpdate?: (design: Design | null) => void;
  onUpdateComplete?: (data: any) => void;
  getAuthHeaders: () => Record<string, string>;
}

export function useParamUpdate({
  currentCode,
  validationContract,
  stlObjectUrl,
  onStlUpdate,
  onStlObjectUrlUpdate,
  onStepUpdate,
  onGlbBase64Update,
  onStlBase64Update,
  onRevokeUrl,
  onCodeUpdate,
  onParametersUpdate,
  onSnapshotsUpdate,
  onDimViewsUpdate,
  onInspectionUpdate,
  onDesignUpdate,
  onUpdateComplete,
  getAuthHeaders,
}: UseParamUpdateOptions) {
  const [paramValues, setParamValues] = useState<Record<string, number>>({});
  const [isParamUpdating, setIsParamUpdating] = useState(false);
  const [paramUpdateKey, setParamUpdateKey] = useState(0);
  const [paramError, setParamError] = useState<string | null>(null);
  const paramDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paramValuesRef = useRef(paramValues);

  // Keep ref in sync
  const updateParamValues = useCallback((vals: Record<string, number> | ((prev: Record<string, number>) => Record<string, number>)) => {
    setParamValues(prev => {
      const next = typeof vals === 'function' ? vals(prev) : vals;
      paramValuesRef.current = next;
      return next;
    });
  }, []);

  const handleParamChange = useCallback((name: string, value: number | string | boolean) => {
    if (typeof value !== 'number') {
      // Non-numeric params (bool, enum, string) — local state only, no server round-trip
      updateParamValues(prev => ({ ...prev, [name]: value as any }));
      return;
    }

    const newVals = { ...paramValuesRef.current, [name]: value };
    updateParamValues(newVals);
    setParamError(null);

    if (paramDebounceRef.current) clearTimeout(paramDebounceRef.current);

    paramDebounceRef.current = setTimeout(async () => {
      setIsParamUpdating(true);
      try {
        const res = await fetch(`${API_URL}/api/update-params`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            code: currentCode,
            params: newVals,
            qaContract: validationContract ?? null,
          }),
        });
        const data = await res.json();

        if (!data.success) {
          setParamError(data.error || 'Update failed');
          return;
        }

        if (data.stlBase64) {
          const bytes = Uint8Array.from(atob(data.stlBase64), c => c.charCodeAt(0));
          const blob = new Blob([bytes], { type: 'application/octet-stream' });
          const url = URL.createObjectURL(blob);
          if (stlObjectUrl) onRevokeUrl(stlObjectUrl);
          // Both states must point at the live blob so the next update can
          // revoke it instead of leaking one URL per slider change.
          onStlUpdate(url);
          onStlObjectUrlUpdate?.(url);
          onStlBase64Update(data.stlBase64);
        }

        if (typeof data.code === 'string') onCodeUpdate?.(data.code);
        if (data.stepBase64) onStepUpdate(data.stepBase64);
        if (data.glbBase64) onGlbBase64Update?.(data.glbBase64);
        if (data.snapshots) onSnapshotsUpdate?.(data.snapshots);
        if (data.dimViews) onDimViewsUpdate?.(data.dimViews);
        if (data.inspection) onInspectionUpdate?.(data.inspection);
        if (data.design) onDesignUpdate?.(data.design);

        if (data.parameters) {
          const paramsObj = Array.isArray(data.parameters)
            ? Object.fromEntries(data.parameters.map((p: any) => [p.name, p]))
            : data.parameters;
          // Only overwrite if the response actually contains parameters
          if (Object.keys(paramsObj).length > 0) {
            onParametersUpdate(paramsObj);
            const vals: Record<string, number> = {};
            Object.entries(paramsObj).forEach(([name, schema]: [string, any]) => {
              if (typeof schema.default === 'number') {
                vals[name] = newVals[name] ?? schema.default;
              }
            });
            updateParamValues(prev => ({ ...prev, ...vals }));
          }
        }

        setParamUpdateKey(k => k + 1);
        onUpdateComplete?.(data);
      } catch (e) {
        console.error('Param update failed:', e);
        setParamError(String(e));
      } finally {
        setIsParamUpdating(false);
      }
    }, 300);
  }, [
    currentCode,
    validationContract,
    stlObjectUrl,
    updateParamValues,
    onStlUpdate,
    onStlObjectUrlUpdate,
    onStepUpdate,
    onGlbBase64Update,
    onStlBase64Update,
    onRevokeUrl,
    onCodeUpdate,
    onParametersUpdate,
    onSnapshotsUpdate,
    onDimViewsUpdate,
    onInspectionUpdate,
    onDesignUpdate,
    onUpdateComplete,
    getAuthHeaders,
  ]);

  const resetParams = useCallback(() => {
    updateParamValues({});
    setParamError(null);
    setParamUpdateKey(0);
    if (paramDebounceRef.current) clearTimeout(paramDebounceRef.current);
  }, [updateParamValues]);

  return {
    paramValues,
    setParamValues: updateParamValues,
    isParamUpdating,
    paramUpdateKey,
    paramError,
    handleParamChange,
    resetParams,
  };
}
