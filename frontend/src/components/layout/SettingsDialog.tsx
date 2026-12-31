import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Brain,
  Check,
  Cpu,
  Download,
  Loader2,
  Palette,
  RotateCcw,
  Sparkles,
  User,
  Wallet,
  X,
  ZapOff,
  type LucideIcon,
} from 'lucide-react';
import { ProviderSelector } from '@/components/layout/ProviderSelector';
import { ReasoningSelector } from '@/components/chat/ReasoningSelector';
import {
  ACCENTS,
  applyAccent,
  applyReduceMotion,
  getStoredAccentId,
  loadReduceMotion,
} from '@/lib/accent';
import type { ReasoningEffort } from '@/types';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  email?: string | null;
  walletAddress?: string;
  isConnected: boolean;
  isAuthLoading?: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onLinkWallet?: () => Promise<{ migrated: { sessions: number; models: number } }>;
  onExportData?: () => void | Promise<void>;
  provider: string;
  setProvider: (id: string) => void;
  reasoningEffort: ReasoningEffort | null;
  setReasoningEffort: (value: ReasoningEffort) => void;
}

function truncateAddress(addr: string): string {
  if (addr.length <= 10) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

/** 24px rounded-square glyph tile, after BitChord settings' integration icons. */
function Tile({ icon: Icon, color }: { icon: LucideIcon; color: string }) {
  return (
    <span
      className="grid size-6 shrink-0 place-items-center rounded-[6px] text-white shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.22)]"
      style={{ backgroundColor: color }}
    >
      <Icon size={15} strokeWidth={2.1} />
    </span>
  );
}

function Row({
  icon,
  color,
  title,
  subtitle,
  value,
  trailing,
  chevron,
  onClick,
  disabled,
}: {
  icon: LucideIcon;
  color: string;
  title: string;
  subtitle?: string;
  value?: string;
  trailing?: ReactNode;
  chevron?: boolean;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const body = (
    <>
      <Tile icon={icon} color={color} />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="truncate text-[15px] font-medium leading-5 text-[color:var(--systemPrimary)]">
          {title}
        </span>
        {subtitle && (
          <span className="text-[12px] leading-[15px] text-[color:var(--systemSecondary)]">
            {subtitle}
          </span>
        )}
      </span>
      {trailing ?? (
        (value != null || chevron) && (
          <span className="flex shrink-0 items-center gap-1 text-[14px] leading-5 text-[color:var(--systemSecondary)]">
            {value}
            {chevron && <Chevron />}
          </span>
        )
      )}
    </>
  );

  const base =
    'flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`${base} hover:bg-white/[0.05] disabled:opacity-50`}
      >
        {body}
      </button>
    );
  }
  return <div className={base}>{body}</div>;
}

function Chevron() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 text-white/40"
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function Divider() {
  return <div className="ml-[52px] h-px bg-white/10" />;
}

function Group({
  header,
  footer,
  children,
}: {
  header: string;
  footer?: string;
  children: ReactNode;
}) {
  return (
    <>
      <h3 className="heading-section mx-5 mb-2 mt-6">
        {header}
      </h3>
      <section className="mx-4 overflow-hidden rounded-[14px] bg-white/[0.05] shadow-card ring-1 ring-white/10">
        {children}
      </section>
      {footer && (
        <p className="mx-5 mt-2 text-[12px] leading-[15px] text-white/60">{footer}</p>
      )}
    </>
  );
}

function PillButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-7 shrink-0 items-center justify-center rounded-full bg-white/[0.10] px-3 text-[12px] font-semibold leading-[15px] text-white transition-colors duration-150 hover:bg-white/[0.16] disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`group relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200 outline-none ${
        checked ? 'bg-[#30D158]' : 'bg-white/[0.10]'
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 size-[18px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.3)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-active:scale-x-110 ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function SettingsDialog({
  open,
  onClose,
  email,
  walletAddress,
  isConnected,
  isAuthLoading,
  onConnect,
  onDisconnect,
  onLinkWallet,
  onExportData,
  provider,
  setProvider,
  reasoningEffort,
  setReasoningEffort,
}: SettingsDialogProps) {
  const [accentId, setAccentId] = useState(getStoredAccentId);
  const [reduceMotion, setReduceMotion] = useState(loadReduceMotion);
  const [linking, setLinking] = useState(false);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      setAccentId(getStoredAccentId());
      setReduceMotion(loadReduceMotion());
      setLinkMessage(null);
    }
  }, [open]);

  if (!open) return null;

  const handleAccent = (id: string) => {
    setAccentId(id);
    applyAccent(id);
  };

  const handleMotion = (next: boolean) => {
    setReduceMotion(next);
    applyReduceMotion(next);
  };

  const handleLinkWallet = async () => {
    if (!onLinkWallet) return;
    setLinking(true);
    setLinkMessage(null);
    try {
      const res = await onLinkWallet();
      setLinkMessage(
        `Linked — moved ${res.migrated.sessions} chats and ${res.migrated.models} models`,
      );
    } catch (e) {
      setLinkMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setLinking(false);
    }
  };

  const handleResetComposer = () => {
    try {
      localStorage.removeItem('vibecad.composerHeight');
      localStorage.removeItem('vibecad.composerHeight.hero');
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event('chamfer:reset-composer'));
  };

  const handleResetPreferences = () => {
    setAccentId('pink');
    applyAccent('pink');
    setReduceMotion(false);
    applyReduceMotion(false);
  };

  const content = (
    <div
      className="animate-modal-fade fixed inset-0 z-[9000] flex justify-center overflow-y-auto bg-[#0000008c] p-4 backdrop-blur-sm sm:p-8"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="animate-modal-zoom my-auto h-fit w-full max-w-[720px] rounded-[20px] bg-page shadow-[0_24px_80px_rgba(0,0,0,0.6)] ring-1 ring-white/10">
        <div className="flex items-start justify-between gap-4 px-5 pb-1 pt-6">
          <div>
            <h2
              id="settings-title"
              className="type-header-emphasized text-[color:var(--systemPrimary)]"
            >
              Settings
            </h2>
            <p className="mt-1 text-[13px] leading-[18px] text-[color:var(--systemSecondary)]">
              Account, generation defaults and appearance.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-white/[0.06] text-white/70 transition-colors hover:bg-white/[0.12] hover:text-white"
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </div>

        <div className="pb-3">
          <Group
            header="Account & Integrations"
            footer={
              linkMessage ??
              (isConnected
                ? 'Your chats and models are tied to this account.'
                : 'Sign in to save projects and pick up where you left off.')
            }
          >
            <Row
              icon={User}
              color="#5E5CE6"
              title={isConnected ? email || 'Signed in' : 'Sign in to Chamfer AI'}
              subtitle={isConnected ? 'Google account' : 'Save and revisit your designs'}
              trailing={
                isConnected ? (
                  <PillButton onClick={onDisconnect}>Sign out</PillButton>
                ) : (
                  <PillButton onClick={onConnect} disabled={isAuthLoading}>
                    {isAuthLoading ? 'Connecting…' : 'Sign in'}
                  </PillButton>
                )
              }
            />
            <Divider />
            <Row
              icon={Wallet}
              color="#FF9F0A"
              title="Wallet"
              subtitle={
                walletAddress
                  ? 'Linked to your account'
                  : 'Link a wallet to claim legacy chats and models'
              }
              value={walletAddress ? truncateAddress(walletAddress) : undefined}
              trailing={
                !walletAddress && onLinkWallet ? (
                  <PillButton onClick={() => void handleLinkWallet()} disabled={linking}>
                    {linking ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 size={12} className="animate-spin" /> Linking…
                      </span>
                    ) : (
                      'Link'
                    )}
                  </PillButton>
                ) : undefined
              }
            />
            <Divider />
            <Row
              icon={Download}
              color="#30D158"
              title="Download my data"
              subtitle="Chats and models as a ZIP archive"
              value="Export"
              chevron
              onClick={() => void onExportData?.()}
            />
          </Group>

          <Group header="Generation">
            <Row
              icon={Cpu}
              color="#0A84FF"
              title="Model"
              subtitle="Used for new designs"
              trailing={
                <ProviderSelector selected={provider} onSelect={setProvider} />
              }
            />
            <Divider />
            <Row
              icon={Brain}
              color="#BF5AF2"
              title="Reasoning depth"
              subtitle="How long the model thinks before answering"
              trailing={
                <ReasoningSelector
                  provider={provider}
                  value={reasoningEffort}
                  onChange={setReasoningEffort}
                />
              }
            />
          </Group>

          <Group
            header="Appearance"
            footer="Preferences are stored on this device."
          >
            <Row
              icon={Palette}
              color="var(--keyColor)"
              title="Accent color"
              subtitle="Key colour for buttons, highlights and active states"
              trailing={
                <div className="flex max-w-[170px] shrink-0 flex-wrap items-center justify-end gap-1.5">
                  {ACCENTS.map((accent) => {
                    const selected = accent.id === accentId;
                    return (
                      <button
                        key={accent.id}
                        type="button"
                        aria-label={accent.name}
                        title={accent.name}
                        aria-pressed={selected}
                        onClick={() => handleAccent(accent.id)}
                        className={`grid size-[22px] place-items-center rounded-full transition-transform duration-150 hover:scale-110 ${
                          selected
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-[#2a2a2b]'
                            : 'ring-1 ring-white/20'
                        }`}
                        style={{ backgroundColor: accent.key }}
                      >
                        {selected && (
                          <Check size={11} strokeWidth={3.2} className="text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              }
            />
            <Divider />
            <Row
              icon={ZapOff}
              color="#40C8E0"
              title="Reduce motion"
              subtitle="Disable transitions, shimmer and panel animation"
              trailing={
                <Switch
                  checked={reduceMotion}
                  onChange={handleMotion}
                  label="Reduce motion"
                />
              }
            />
            <Divider />
            <Row
              icon={RotateCcw}
              color="#8E8E93"
              title="Composer height"
              subtitle="Restore the default input size"
              trailing={<PillButton onClick={handleResetComposer}>Reset</PillButton>}
            />
          </Group>

          <Group header="About">
            <Row
              icon={Sparkles}
              color="var(--keyColor)"
              title="Chamfer AI"
              subtitle="Parametric CAD copilot · BitChord-inspired interface"
              value="v0.1"
            />
            <Divider />
            <Row
              icon={RotateCcw}
              color="#FF453A"
              title="Reset preferences"
              subtitle="Restore pink accents and default motion"
              trailing={<PillButton onClick={handleResetPreferences}>Reset</PillButton>}
            />
          </Group>
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
