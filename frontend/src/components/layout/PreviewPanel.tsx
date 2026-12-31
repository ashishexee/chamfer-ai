import { useRef, useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { STLModel } from "@/components/cad/STLModel";
import { GLBModel } from "@/components/cad/GLBModel";
import { PosePanel } from "@/components/cad/PosePanel";
import { PartInfoCard } from "@/components/cad/PartInfoCard";
import { AxisLines } from "@/components/cad/AxisLines";
import { ViewportHUD } from "@/components/cad/ViewportHUD";
import { ProgressiveFluxLoader } from "@/components/ui/progressive-flux-loader";
import { PARAM_PHASES } from "@/lib/constants";
import { initialValues } from "@/lib/kinematics";
import { analyzePartVisibility } from "@/lib/partVisibility";
import { useViewPresets } from "@/hooks/useViewPresets";
import type { AppStore } from "@/hooks/useAppStore";
import { cn } from "@/lib/utils";
import type { ViewPresetId } from "@/lib/constants";

interface PreviewPanelProps {
  store: AppStore;
  stlUrl: string | null;
  paramUpdateKey: number;
  isParamUpdating: boolean;
  isCollapsed?: boolean;
  /** Session hydration in flight — show a shimmer until the mesh arrives. */
  isModelLoading?: boolean;
  /** When set, the viewport shows a stored iteration instead of the working model. */
  previewStlUrl?: string | null;
}

function CanvasSetup({
  onReady,
}: {
  onReady: (camera: THREE.Camera, controls: OrbitControlsImpl) => void;
}) {
  const { camera } = useThree();
  const controls = useThree(
    (state) => state.controls,
  ) as OrbitControlsImpl | null;
  useEffect(() => {
    if (camera && controls) onReady(camera, controls);
  }, [camera, controls, onReady]);
  return null;
}

function ViewTracker({ onChange }: { onChange: (id: ViewPresetId) => void }) {
  const lastRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const { camera } = useThree();
  useFrame(() => {
    const dist = camera.position.distanceTo(lastRef.current);
    if (dist > 0.5) {
      lastRef.current.copy(camera.position);
      const dir = camera.position.clone().normalize();
      const ax = Math.abs(dir.x),
        ay = Math.abs(dir.y),
        az = Math.abs(dir.z);
      let id: ViewPresetId;
      if (ax < 0.3 && ay < 0.3) id = "iso";
      else if (ay > ax && ay > az) id = dir.y > 0 ? "top" : "bottom";
      else if (ax > az) id = dir.x > 0 ? "right" : "left";
      else id = dir.z > 0 ? "front" : "back";
      onChange(id);
    }
  });
  return null;
}

export function PreviewPanel({
  store,
  stlUrl,
  paramUpdateKey,
  isParamUpdating,
  isCollapsed,
  isModelLoading = false,
  previewStlUrl,
}: PreviewPanelProps) {
  const cameraRef = useRef<THREE.Camera | null>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [axesVisible, setAxesVisible] = useState(true);
  const [activeView, setActiveView] = useState<ViewPresetId>("iso");
  const [bounds, setBounds] = useState<THREE.Sphere | null>(null);
  const [boxSize, setBoxSize] = useState<THREE.Vector3 | null>(null);
  const [activeMotion, setActiveMotion] = useState<string | null>(null);
  const [motionPlaying, setMotionPlaying] = useState(false);
  const [showInside, setShowInside] = useState(false);
  const hasAutoFitted = useRef(false);

  const previewActive = previewStlUrl != null || store.previewGlbUrl != null;
  const effDesign = previewActive
    ? store.previewIteration?.design ?? null
    : store.design;
  const effGlbUrl = previewActive ? store.previewGlbUrl : store.glbUrl;
  const effAppearance = previewActive
    ? store.previewIteration?.design?.appearance ?? {}
    : store.appearanceOverrides;
  const useGlb = !!(
    effGlbUrl &&
    effDesign &&
    ((effDesign.parts?.length ?? 0) > 1 || effDesign.kinematics)
  );

  // Local pose state keeps slider dragging off the global store (no whole-app
  // re-render per input event) and resets whenever the displayed design swaps.
  const [localPose, setLocalPose] = useState<Record<string, number[]>>(() =>
    initialValues(effDesign?.kinematics ?? null),
  );
  useEffect(() => {
    setLocalPose(initialValues(effDesign?.kinematics ?? null));
    setActiveMotion(null);
    setMotionPlaying(false);
  }, [effDesign]);
  const effPoseValues = previewActive
    ? initialValues(effDesign?.kinematics ?? null)
    : localPose;

  const partVisibility = useMemo(
    () => analyzePartVisibility(effDesign?.parts ?? []),
    [effDesign],
  );
  const canPeekInside = useGlb && partVisibility.shellParts.size > 0;
  const partSignature = useMemo(
    () => (effDesign?.parts ?? []).map((p) => p.name).join('|'),
    [effDesign],
  );

  const effectiveStlUrl = previewActive ? previewStlUrl : stlUrl;
  const effectiveModelUrl = useGlb ? effGlbUrl : effectiveStlUrl;

  // A preview swap (in or out) is a new model — drop the old bounds and re-fit
  // once the new mesh reports its own, so we never fit to a stale radius.
  const prevPreviewRef = useRef<string | null>(null);
  useEffect(() => {
    const next = previewStlUrl ?? store.previewGlbUrl ?? null;
    if (prevPreviewRef.current !== next) {
      prevPreviewRef.current = next;
      hasAutoFitted.current = false;
      setBounds(null);
    }
  }, [previewStlUrl, store.previewGlbUrl]);

  // Reset motion playback when the displayed model changes.
  useEffect(() => {
    setActiveMotion(null);
    setMotionPlaying(false);
  }, [effGlbUrl]);

  // Reset the inside view only when the assembly's part list changes, so
  // parameter updates keep the user's chosen shell-ghost state.
  useEffect(() => {
    setShowInside(false);
  }, [partSignature]);

  // Selecting an enclosed part in the Parts list automatically ghosts the
  // outer shell so the chosen part is immediately visible in the viewport;
  // selecting an outer part brings the opaque shell back.
  useEffect(() => {
    if (!useGlb || !store.selectedPart) return;
    setShowInside(partVisibility.innerParts.has(store.selectedPart));
  }, [useGlb, store.selectedPart, partVisibility]);

  const { animateTo, fitToView, resetCamera } = useViewPresets(
    cameraRef,
    controlsRef,
    isParamUpdating,
  );

  const handleReady = useCallback(
    (camera: THREE.Camera, controls: OrbitControlsImpl) => {
      cameraRef.current = camera;
      controlsRef.current = controls;
    },
    [],
  );

  const handleBoundsReady = useCallback(
    (sphere: THREE.Sphere, size: THREE.Vector3) => {
      setBounds(sphere);
      setBoxSize(size);
    },
    [],
  );

  // Auto-fit camera only on first load, not on subsequent param updates
  useEffect(() => {
    if (!effectiveModelUrl || !bounds || !controlsRef.current || !cameraRef.current || isParamUpdating) {
      return;
    }
    if (hasAutoFitted.current) return;
    hasAutoFitted.current = true;
    const timeout = setTimeout(() => {
      fitToView(bounds.radius);
    }, 100);
    return () => clearTimeout(timeout);
  }, [effectiveModelUrl, bounds, isParamUpdating, fitToView]);

  const handleFit = useCallback(() => {
    const r = bounds?.radius ?? 30;
    fitToView(r);
  }, [fitToView, bounds]);

  const handleColorChange = useCallback(
    (partName: string, hex: string) => {
      if (previewActive) return;
      const base = effDesign?.parts.find((p) => p.name === partName)?.color?.toLowerCase();
      store.setAppearanceOverrides((prev) => {
        const next = { ...prev };
        if (base && hex.toLowerCase() === base) delete next[partName];
        else next[partName] = hex.toLowerCase();
        return next;
      });
    },
    [previewActive, effDesign, store],
  );

  const selectedPart =
    useGlb && store.selectedPart
      ? effDesign?.parts.find((p) => p.name === store.selectedPart) ?? null
      : null;

  const hasKinematics = !!effDesign?.kinematics?.pairs?.length;

  return (
    <div className="relative flex h-full w-full flex-1 items-center justify-center overflow-hidden bg-page">
      {/* Content layer — hidden when collapsed */}
      <div className={cn("absolute inset-0", isCollapsed && "invisible")}>
        <Canvas
          key="main-canvas"
          camera={{ position: [30, 30, 30], fov: 30, near: 0.1, far: 200000 }}
          gl={{ preserveDrawingBuffer: true, antialias: true }}
          className="w-full h-full"
          style={{ touchAction: 'none' }}
          onPointerMissed={() => store.setSelectedPart(null)}
        >
          <CanvasSetup onReady={handleReady} />
          <ViewTracker onChange={setActiveView} />

          <color attach="background" args={["#1F1F1F"]} />

          <ambientLight intensity={0.45} />
          <directionalLight
            position={[50, 80, 50]}
            intensity={1.1}
          />
          <directionalLight position={[-50, 30, -40]} intensity={0.5} />
          <directionalLight position={[0, -20, -30]} intensity={0.15} />

          {axesVisible && !isModelLoading && (
            <AxisLines
              extents={
                boxSize ? [boxSize.x / 2, boxSize.y / 2, boxSize.z / 2] : undefined
              }
            />
          )}
          {/*
            Loader isolation. The model loaders suspend on every new blob URL
            (each param tweak produces one). Without a dedicated boundary, the
            Canvas-level Suspense discards the whole scene — including
            `OrbitControls` — and three-stdlib's controls do not re-bind their
            pointer listeners after that, so orbiting dies. Keeping the loader
            in its own boundary leaves the controls mounted.
          */}
          <Suspense fallback={null}>
            {useGlb && effGlbUrl ? (
              <GLBModel
                key={`glb-${effGlbUrl}-${paramUpdateKey}`}
                url={effGlbUrl}
                design={effDesign}
                appearance={effAppearance}
                selectedPart={store.selectedPart}
                onSelectPart={store.setSelectedPart}
                poseValues={effPoseValues}
                activeMotion={activeMotion}
                motionPlaying={motionPlaying}
                updating={isParamUpdating}
                showInside={showInside}
                onBoundsReady={handleBoundsReady}
              />
            ) : effectiveStlUrl ? (
              <STLModel
                key={`${effectiveStlUrl}-${paramUpdateKey}`}
                url={effectiveStlUrl}
                updating={isParamUpdating}
                onBoundsReady={handleBoundsReady}
              />
            ) : null}
          </Suspense>
          <OrbitControls
            enableDamping
            dampingFactor={0.1}
            zoomSpeed={0.4}
            enableRotate
            enablePan
            enableZoom
            makeDefault
          />
        </Canvas>

        <div className="absolute inset-0 vignette" />

        {isModelLoading && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <div className="relative h-48 w-48">
              <div className="absolute inset-0 rounded-[20px] bg-white/[0.06] ring-1 ring-white/10" />
              <div className="absolute inset-7 rounded-[14px] bg-white/[0.05] ring-1 ring-white/[0.07]" />
              <div className="absolute inset-0 overflow-hidden rounded-[20px]">
                <div className="absolute inset-y-0 left-0 w-full animate-shimmer bg-gradient-to-r from-transparent via-key/25 to-transparent" />
              </div>
            </div>
            <span className="mt-5 type-callout-medium text-white/60">
              Loading model…
            </span>
          </div>
        )}

        {!effectiveModelUrl && !isModelLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <div className="glass-hud mb-4 flex h-16 w-16 items-center justify-center rounded-[16px]">
              <svg
                className="h-8 w-8 text-key"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9"
                />
              </svg>
            </div>
            <span className="type-callout text-white/60">
              Send a message to start creating
            </span>
          </div>
        )}

        {!isModelLoading && useGlb && hasKinematics && (
          <PosePanel
            kin={effDesign?.kinematics ?? null}
            values={effPoseValues}
            onChange={(next) => {
              if (!previewActive) setLocalPose(next);
            }}
            activeMotion={activeMotion}
            onActiveMotion={(name) => {
              setActiveMotion(name);
              if (!name) setMotionPlaying(false);
            }}
            playing={motionPlaying}
            onPlayingChange={setMotionPlaying}
            onReset={() => {
              if (previewActive) return;
              setActiveMotion(null);
              setMotionPlaying(false);
              setLocalPose(initialValues(effDesign?.kinematics ?? null));
            }}
            disabled={previewActive}
          />
        )}

        {!isModelLoading && useGlb && selectedPart && (
          <PartInfoCard
            part={selectedPart}
            overrideColor={effAppearance[selectedPart.name]}
            onColorChange={(hex) => handleColorChange(selectedPart.name, hex)}
            onClose={() => store.setSelectedPart(null)}
          />
        )}

        {isParamUpdating && (
          <div className="glass-pill pointer-events-none absolute bottom-6 left-1/2 w-80 -translate-x-1/2 rounded-full px-6 py-3.5">
            <ProgressiveFluxLoader
              phases={PARAM_PHASES}
              showLabel
              className="gap-3"
              barClassName="h-2"
              textClassName="text-sm"
            />
          </div>
        )}

        {!isModelLoading && (
        <ViewportHUD
          activeView={activeView}
          onSelectView={animateTo}
          onFit={handleFit}
          onReset={resetCamera}
          axesVisible={axesVisible}
          onToggleAxes={() => setAxesVisible((v) => !v)}
          hasModel={!!effectiveModelUrl}
          canPeekInside={canPeekInside}
          insideActive={showInside}
          onToggleInside={() => setShowInside((v) => !v)}
        />
        )}
      </div>
    </div>
  );
}
