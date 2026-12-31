import { ArrowUp, ImagePlus, Square, X } from 'lucide-react';
import { useState, useRef, useCallback, useLayoutEffect, useEffect } from 'react';
import { AnimatedPlaceholder } from './AnimatedPlaceholder';
import { ProviderSelector } from '@/components/layout/ProviderSelector';
import { ReasoningSelector } from './ReasoningSelector';
import { fileToBase64, validateImage, compressImage } from '@/lib/imageUtils';
import { cn } from '@/lib/utils';
import type { ReasoningEffort } from '@/types';

const MIN_CHAT_HEIGHT = 40;
const MIN_HERO_HEIGHT = 44;
const MAX_COMPOSER_HEIGHT = 420;
const HEIGHT_KEY = 'vibecad.composerHeight';

function readStoredHeight(key: string): number | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return Math.min(MAX_COMPOSER_HEIGHT, Math.max(MIN_CHAT_HEIGHT, value));
}

function persistHeight(key: string, height: number | null) {
  if (typeof window === 'undefined') return;
  if (height === null) window.localStorage.removeItem(key);
  else window.localStorage.setItem(key, String(height));
}

interface ChatInputProps {
  prompt: string;
  setPrompt: (v: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isGenerating: boolean;
  isFocused: boolean;
  setIsFocused: (v: boolean) => void;
  provider: string;
  setProvider: (v: string) => void;
  placeholder: string;
  reasoningEffort: ReasoningEffort | null;
  setReasoningEffort: (v: ReasoningEffort) => void;
  showAnimatedPlaceholder?: boolean;
  images: string[];
  onImagesChange: (images: string[]) => void;
  providerSupportsVision: boolean;
  isConnected?: boolean;
  /** Landing-page hero sizing — taller rest height, larger text. */
  hero?: boolean;
}

/**
 * Composer, after BitChord's search field and floating glass pill: a rounded
 * field on the page with a hairline border, white circular send, and quiet
 * controls. No coloured glow — focus simply brightens the rim.
 */
export function ChatInput({
  prompt, setPrompt, onSubmit, onStop, isGenerating, isFocused, setIsFocused,
  provider, setProvider, placeholder, reasoningEffort, setReasoningEffort,
  showAnimatedPlaceholder, images, onImagesChange,
  providerSupportsVision, isConnected = true, hero = false,
}: ChatInputProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const heightKey = hero ? `${HEIGHT_KEY}.hero` : HEIGHT_KEY;
  const [manualHeight, setManualHeight] = useState<number | null>(() => readStoredHeight(heightKey));

  const minHeight = hero ? MIN_HERO_HEIGHT : MIN_CHAT_HEIGHT;

  useEffect(() => {
    const reset = () => {
      setManualHeight(null);
      persistHeight(heightKey, null);
    };
    window.addEventListener('chamfer:reset-composer', reset);
    return () => window.removeEventListener('chamfer:reset-composer', reset);
  }, [heightKey]);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;

    if (manualHeight !== null) {
      el.style.height = `${manualHeight}px`;
      el.style.overflowY = 'auto';
      return;
    }

    el.style.height = '0px';
    const content = el.scrollHeight;
    const max = hero ? 220 : 140;
    el.style.height = `${Math.min(Math.max(content, minHeight), max)}px`;
    el.style.overflowY = content > max ? 'auto' : 'hidden';
  }, [prompt, manualHeight, minHeight, hero]);

  const startResize = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = textareaRef.current?.offsetHeight ?? minHeight;

    const onMove = (ev: PointerEvent) => {
      const next = Math.min(
        MAX_COMPOSER_HEIGHT,
        Math.max(minHeight, startHeight - (ev.clientY - startY)),
      );
      setManualHeight(next);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setManualHeight((current) => {
        persistHeight(heightKey, current);
        return current;
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, [minHeight, heightKey]);

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    const newImages: string[] = [...images];
    setImageError(null);

    for (const file of Array.from(files)) {
      const validation = validateImage(file);
      if (!validation.valid) {
        setImageError(validation.error ?? null);
        continue;
      }

      try {
        let dataUrl = await fileToBase64(file);
        if (dataUrl.length > 8 * 1024 * 1024) {
          dataUrl = await compressImage(dataUrl, 1024);
        }
        newImages.push(dataUrl);
      } catch {
        setImageError('Failed to process image');
      }
    }

    onImagesChange(newImages);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [images, onImagesChange]);

  const removeImage = useCallback((index: number) => {
    onImagesChange(images.filter((_, i) => i !== index));
  }, [images, onImagesChange]);

  const canSend = !!prompt.trim() || images.length > 0;

  return (
    <div
      className={cn(
        'relative flex flex-col overflow-hidden border bg-page transition-[border-color,background-color] duration-150',
        hero ? 'gap-1.5 rounded-[24px] p-3' : 'gap-1 rounded-[22px] p-2.5',
        isFocused
          ? 'border-key/70 shadow-[0_0_0_3px_rgba(var(--key-rgb),0.12)]'
          : 'border-white/[0.15] hover:border-white/[0.25]',
      )}
    >
      {/* Drag-to-resize grip */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize message box"
        onPointerDown={startResize}
        title="Drag to resize"
        className="group/handle -mt-1.5 flex h-3 cursor-ns-resize touch-none select-none items-center justify-center"
      >
        <span className="h-1 w-8 rounded-full bg-white/15 transition-colors group-hover/handle:bg-white/40" />
      </div>

      {/* Reference image chips */}
      {images.length > 0 && (
        <div className={cn('flex flex-wrap gap-2', hero ? 'px-1 pt-1' : 'px-0.5 pt-0.5')}>
          {images.map((img, i) => (
            <div
              key={i}
              className="relative shrink-0"
              style={{ animation: 'pop-in 200ms cubic-bezier(0.23,1,0.32,1) both' }}
            >
              <img
                src={img}
                alt={`Reference ${i + 1}`}
                className="h-12 w-12 rounded-[7px] object-cover shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.25)] ring-1 ring-white/15"
              />
              <button
                onClick={() => removeImage(i)}
                aria-label={`Remove reference image ${i + 1}`}
                className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-[#3A3A3C] text-white/80 transition-colors hover:bg-[#48484A] hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="relative w-full">
        {showAnimatedPlaceholder && !prompt && !isFocused && (
          <AnimatedPlaceholder
            visible
            className={cn(
              'pointer-events-none absolute inset-x-0 top-0 select-none',
              hero
                ? 'px-2 py-2 text-[15px] leading-[20px] font-normal'
                : 'px-1.5 py-1 text-[13px] leading-[18px] font-normal',
            )}
          />
        )}
        <textarea
          ref={textareaRef}
          rows={1}
          className={cn(
            'w-full resize-none bg-transparent outline-none placeholder:text-white/40 [overflow-wrap:anywhere]',
            hero
              ? 'px-2 py-2 text-[15px] leading-[20px] font-normal'
              : 'px-1.5 py-1 text-[13px] leading-[18px] font-normal',
            'text-[color:var(--systemPrimary)] caret-key',
          )}
          placeholder={showAnimatedPlaceholder ? '' : placeholder}
          value={prompt}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onChange={e => setPrompt(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSubmit(); } }}
        />
      </div>

      {imageError && (
        <div className="px-2 pb-0.5 text-[11px] leading-[14px] text-[#FF453A]">{imageError}</div>
      )}

      {/* Controls row */}
      <div className={cn('composer-controls flex items-center gap-1', hero ? 'px-1 pb-0.5' : 'px-0.5')}>
        {providerSupportsVision && (
          <>
            <button
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload reference images"
              className={cn(
                'inline-flex h-8 shrink-0 items-center justify-center rounded-full text-[12px] font-medium leading-[15px] transition-colors duration-150',
                hero ? 'gap-1.5 px-2.5' : 'w-8 px-0',
                images.length > 0
                  ? 'bg-key/15 text-key'
                  : 'text-white/60 hover:bg-white/[0.05] hover:text-white'
              )}
              title="Upload reference images"
            >
              <ImagePlus className="h-4 w-4 shrink-0" strokeWidth={2} />
              {hero && 'Image'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleFileChange}
            />
          </>
        )}

        <div className="ml-auto flex min-w-0 shrink items-center gap-1">
          <ProviderSelector selected={provider} onSelect={setProvider} requireVision={images.length > 0} />
          <ReasoningSelector provider={provider} value={reasoningEffort} onChange={setReasoningEffort} />
          <button
            onClick={() => (isGenerating ? onStop() : onSubmit())}
            disabled={!isConnected || (!isGenerating && !canSend)}
            aria-label={isGenerating ? 'Stop generation' : 'Send'}
            className={cn(
              'ml-1 grid size-8 shrink-0 place-items-center rounded-full transition-[background-color,opacity,transform] duration-150 enabled:active:scale-[0.95]',
              isGenerating
                ? 'bg-key-bg text-white hover:opacity-90'
                : canSend && isConnected
                  ? 'bg-key text-white hover:opacity-90'
                  : 'cursor-not-allowed bg-white/[0.10] text-white/40'
            )}
            title={!isConnected ? 'Please connect your wallet first' : isGenerating ? 'Stop generation' : ''}
          >
            {isGenerating
              ? <Square className="h-3.5 w-3.5 fill-current" />
              : <ArrowUp className="h-4 w-4" strokeWidth={2.6} />}
          </button>
        </div>
      </div>
    </div>
  );
}
