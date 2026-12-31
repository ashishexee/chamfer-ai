import { useEffect, useRef, useState } from 'react';
import { Plus, LogOut, Wallet, Copy, Check, Search, X, ChevronsUpDown, PanelLeftClose, PanelLeftOpen, Pencil, Download, MessageSquare, Settings, Loader2 } from 'lucide-react';
import { WalletAvatar } from '@/components/layout/WalletAvatar';
import { NutIcon } from '@/components/hardware/NutIcon';
import { GlideMenu } from '@/components/ui/glide-menu';
import type { SessionListItem } from '@/types';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';

interface SidebarProps {
  isOpen: boolean;
  onNewTask: () => void;
  onToggleSidebar?: () => void;
  walletAddress?: string;
  isConnected?: boolean;
  isAuthLoading?: boolean;
  onConnect?: () => void;
  onDisconnect?: () => void;
  email?: string | null;
  onLinkWallet?: () => Promise<{ migrated: { sessions: number; models: number } }>;
  sessions?: SessionListItem[];
  activeSessionId?: string | null;
  loadingSessionId?: string | null;
  onSelectSession?: (id: string) => void;
  onRenameSession?: (id: string, title: string) => void | Promise<void>;
  onExportData?: () => void | Promise<void>;
  onOpenSettings?: () => void;
}

const SIDEBAR_MOTION = {
  duration: 300,
  easing: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
};

function truncateAddress(addr: string): string {
  if (addr.length <= 10) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

/** A sidebar row, after BitChord's navigation-item recipe. */
const navItem =
  'group relative flex h-9 w-full items-center gap-2.5 rounded-[11px] px-2.5 text-left type-body-reduced text-[color:var(--systemPrimary)] transition-colors duration-150 hover:bg-white/[0.05]';
const navIcon =
  'grid size-5 flex-none place-items-center transition-[color,transform] duration-200';
const navIconIdle = 'text-white/60 group-hover:text-white group-hover/row:scale-105';
const navIconActive = 'scale-110 text-key group-hover:text-key';

export function Sidebar({
  isOpen, onNewTask, onToggleSidebar, walletAddress, isConnected,
  isAuthLoading, onConnect, onDisconnect, email, onLinkWallet,
  sessions, activeSessionId, loadingSessionId, onSelectSession, onRenameSession, onExportData, onOpenSettings,
}: SidebarProps) {
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState('');
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const renameCancelledRef = useRef(false);

  useEffect(() => {
    if (!walletMenuOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!target.closest('[data-wallet-menu]') && !target.closest('[data-wallet-trigger]')) {
        setWalletMenuOpen(false);
      }
    };
    const keyClose = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWalletMenuOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', keyClose);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', keyClose);
    };
  }, [walletMenuOpen]);

  useEffect(() => {
    if (!isOpen) setWalletMenuOpen(false);
  }, [isOpen]);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!walletAddress) return;
    navigator.clipboard.writeText(walletAddress);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const [linkStatus, setLinkStatus] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);

  const handleLinkWallet = async () => {
    if (!onLinkWallet) return;
    setLinking(true);
    setLinkStatus(null);
    try {
      const res = await onLinkWallet();
      setLinkStatus(`Linked — moved ${res.migrated.sessions} chats and ${res.migrated.models} models`);
    } catch (e) {
      setLinkStatus(e instanceof Error ? e.message : String(e));
    } finally {
      setLinking(false);
    }
  };

  const copyCls = `transition-[opacity,transform] ${
    isOpen
      ? 'translate-x-0 opacity-100 duration-[220ms] delay-[120ms]'
      : 'pointer-events-none -translate-x-2 opacity-0 duration-[140ms]'
  }`;

  const filteredSessions = (sessions ?? []).filter((s) =>
    s.title.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const startRename = (session: SessionListItem) => {
    renameCancelledRef.current = false;
    setRenamingId(session.id);
    setRenameValue(session.title || '');
  };

  const finishRename = (id: string) => {
    const title = renameValue.trim();
    if (title) void onRenameSession?.(id, title);
    renameCancelledRef.current = false;
    setRenamingId(null);
    setRenameValue('');
  };

  const cancelRename = () => {
    renameCancelledRef.current = true;
    setRenamingId(null);
    setRenameValue('');
  };

  return (
    <TooltipProvider delayDuration={0}>
      <aside
        data-sidebar-collapsed={!isOpen}
        aria-label="Workspace navigation"
        className="glass-material relative flex h-full shrink-0 flex-col overflow-hidden border-r border-white/10 pb-2 transition-[width] ease-[cubic-bezier(0.215,0.61,0.355,1)]"
        style={{
          width: isOpen ? 260 : 56,
          transitionDuration: `${SIDEBAR_MOTION.duration}ms`,
        }}
      >
        <div className="flex min-h-0 w-[260px] flex-1 flex-col">
          {/* Header — mark + wordmark, 60px tall like BitChord's sidebar */}
          <div className="relative flex h-[60px] shrink-0 items-center px-4">
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Expand sidebar"
              tabIndex={isOpen ? -1 : 0}
              aria-hidden={isOpen}
              className={`absolute left-3 grid size-8 place-items-center rounded-full text-white/60 transition-[opacity,background-color,color] duration-150 hover:bg-white/[0.08] hover:text-white ${
                isOpen ? 'pointer-events-none opacity-0' : 'opacity-100'
              }`}
            >
              <PanelLeftOpen className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={onNewTask}
              className={`inline-flex min-w-0 items-center gap-2 rounded-[6px] ${copyCls}`}
              aria-label="Chamfer AI, New Creation"
            >
              <NutIcon className="h-[22px] w-[22px] shrink-0 text-white" />
              <span className="truncate text-[19px] font-bold leading-6 text-white">
                Chamfer AI
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Collapse sidebar"
              tabIndex={isOpen ? 0 : -1}
              aria-hidden={!isOpen}
              className={`ml-auto grid size-8 place-items-center rounded-full text-white/60 transition-[opacity,background-color,color] duration-150 hover:bg-white/[0.08] hover:text-white ${
                isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            >
              <PanelLeftClose className="h-[18px] w-[18px]" />
            </button>
          </div>

          {/* New Creation — BitChord navigation item */}
          <div className="relative px-3 pb-1" style={{ minHeight: 40 }}>
            <div className={`absolute inset-x-3 top-0 ${copyCls}`}>
              <button
                type="button"
                onClick={onNewTask}
                className={`${navItem} ${!activeSessionId ? 'bg-key/[0.12]' : ''}`}
              >
                <span className={`${navIcon} ${!activeSessionId ? navIconActive : navIconIdle}`}>
                  <Plus className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </span>
                <span className="min-w-0 truncate">New Creation</span>
              </button>
            </div>

            <div
              className={`absolute left-2 top-0 flex justify-center ${
                isOpen ? 'pointer-events-none opacity-0' : 'opacity-100'
              }`}
            >
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={onNewTask}
                    className={`grid size-9 place-items-center rounded-[11px] transition-colors ${!activeSessionId ? 'bg-key/[0.12] text-key' : 'text-white/60 hover:bg-white/[0.05] hover:text-white'}`}
                  >
                    <Plus className="h-[18px] w-[18px]" strokeWidth={2.2} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" className="flex flex-col">
                  <span className="font-semibold">New Creation</span>
                  <span className="text-xs text-muted-foreground">Start a new creation</span>
                </TooltipContent>
              </Tooltip>
            </div>
          </div>

          {/* Search + chat history */}
          <div className="mt-1 min-h-0 flex-1 overflow-y-auto chat-scroll">
            {isOpen && isConnected && (
              <>
                <div className="px-3 pb-1">
                  <div className="relative flex h-[34px] items-center">
                    <Search className="pointer-events-none absolute left-2.5 h-[14px] w-[14px] text-white/60" strokeWidth={2.2} />
                    <input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Search chats"
                      aria-label="Search chat history"
                      className="h-[34px] w-full rounded-full border border-white/[0.15] bg-page pl-8 pr-8 text-[12px] leading-[15px] text-white outline-none transition-colors placeholder:text-white/40 focus:border-key/60"
                    />
                    {query && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => setQuery('')}
                        className="absolute right-2 grid size-4 place-items-center rounded-full bg-white/40 text-page transition-colors hover:bg-white/60"
                      >
                        <X className="h-3 w-3" strokeWidth={3} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="px-3">
                  <div className="heading-section mt-3 px-2 py-1">
                    Chat History
                  </div>

                  {isConnected && sessions && sessions.length > 0 ? (
                    <GlideMenu className="group/glide flex flex-col gap-0.5" highlightClassName="inset-x-0 rounded-[11px] bg-white/[0.06]" activeKey={activeSessionId} activeClassName="inset-x-0 rounded-[11px] bg-key/[0.12]">
                      {filteredSessions.slice(0, 30).map((s) => {
                        const active = activeSessionId === s.id;
                        const loading = loadingSessionId === s.id;
                        return (
                          <div
                            key={s.id}
                            data-row
                            data-row-key={s.id}
                            title={s.title}
                            className={`group/row relative z-10 flex h-9 w-full items-center gap-2.5 rounded-[11px] px-2.5 text-left transition-colors duration-150 ${
                              active
                                ? 'text-white'
                                : 'text-[color:var(--systemPrimary)] hover:text-white'
                            }`}
                          >
                            <span className={`${navIcon} ${active ? navIconActive : navIconIdle}`}>
                              {loading ? (
                                <Loader2 className="h-[15px] w-[15px] animate-spin" />
                              ) : (
                                <MessageSquare className="h-[16px] w-[16px]" strokeWidth={1.9} />
                              )}
                            </span>
                            {renamingId === s.id ? (
                              <>
                                <input
                                  autoFocus
                                  value={renameValue}
                                  maxLength={120}
                                  onChange={(event) => setRenameValue(event.target.value)}
                                  onFocus={(event) => event.currentTarget.select()}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                      event.preventDefault();
                                      finishRename(s.id);
                                    } else if (event.key === 'Escape') {
                                      event.preventDefault();
                                      cancelRename();
                                    }
                                  }}
                                  onBlur={() => {
                                    if (renameCancelledRef.current) {
                                      renameCancelledRef.current = false;
                                      return;
                                    }
                                    finishRename(s.id);
                                  }}
                                  aria-label="Chat title"
                                  className="min-w-0 flex-1 rounded-[8px] bg-key/[0.12] px-2 py-0.5 text-[13px] text-white outline-none ring-1 ring-key/60"
                                />
                                <button
                                  type="button"
                                  onMouseDown={(event) => event.preventDefault()}
                                  onClick={() => finishRename(s.id)}
                                  aria-label="Save chat name"
                                  className="grid size-6 shrink-0 place-items-center rounded-full text-white transition-colors hover:bg-white/10"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(event) => event.preventDefault()}
                                  onClick={cancelRename}
                                  aria-label="Cancel rename"
                                  className="grid size-6 shrink-0 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onSelectSession?.(s.id)}
                                  className="min-w-0 flex-1 truncate text-left type-body-reduced outline-none"
                                >
                                  {s.title}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startRename(s)}
                                  disabled={loading}
                                  aria-label="Rename chat"
                                  title="Rename chat"
                                  className="grid size-6 shrink-0 place-items-center rounded-full text-white/60 opacity-60 transition-all hover:bg-white/10 hover:text-white md:opacity-0 md:group-hover/row:opacity-100 md:focus-visible:opacity-100"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}
                      {filteredSessions.length === 0 && (
                        <div className="relative z-10 px-2.5 py-2 text-[12px] text-white/60">No chats found</div>
                      )}
                    </GlideMenu>
                  ) : isConnected ? (
                    <div className="px-2 py-2 text-[12px] leading-[15px] text-white/60">
                      Your creations will appear here.
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </div>

          {/* Bottom account section — glass sidebar footer */}
          <div className={`mt-auto pt-2 ${isOpen ? 'px-3' : 'px-0'}`}>
            {isOpen ? (
              isConnected ? (
                <div className="flex items-center gap-1">
                <div className="relative min-w-0 flex-1">
                  <button
                    type="button"
                    data-wallet-trigger
                    aria-expanded={walletMenuOpen}
                    onClick={() => setWalletMenuOpen((open) => !open)}
                    className="flex h-9 w-full items-center gap-2.5 rounded-[11px] px-2.5 text-left transition-colors duration-150 hover:bg-white/[0.05]"
                  >
                    {walletAddress ? (
                      <WalletAvatar address={walletAddress} size={24} />
                    ) : (
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/[0.10] text-[11px] font-semibold text-white">
                        {(email || 'G').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-[14px] leading-5 text-[color:var(--systemPrimary)]">
                      {email || (walletAddress ? truncateAddress(walletAddress) : 'Signed in')}
                    </span>
                    <ChevronsUpDown
                      className={`h-4 w-4 shrink-0 text-white/60 transition-transform duration-200 ${
                        walletMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {walletMenuOpen && (
                    <div
                      data-wallet-menu
                      className="surface-menu absolute bottom-full left-0 right-0 z-50 mb-2 overflow-hidden rounded-[16px] p-[6px]"
                      style={{
                        animation: 'pop-in 160ms cubic-bezier(0.23,1,0.32,1) both',
                        transformOrigin: 'bottom left',
                      }}
                    >
                      <div className="flex items-center gap-2.5 rounded-[10px] px-2 py-1.5">
                        {walletAddress ? (
                          <WalletAvatar address={walletAddress} size={30} />
                        ) : (
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.10] text-[12px] font-semibold text-white">
                            {(email || 'G').slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold leading-4 text-white">
                            {email || (walletAddress ? truncateAddress(walletAddress) : 'Signed in')}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-[14px] text-white/60">
                            {walletAddress
                              ? `Linked · ${truncateAddress(walletAddress)}`
                              : 'Google account'}
                          </span>
                        </span>
                      </div>
                      <div className="mx-2 my-[5px] border-t-[0.5px] border-t-white/20" />
                      {!walletAddress && onLinkWallet && (
                        <button
                          type="button"
                          onClick={() => { void handleLinkWallet(); }}
                          disabled={linking}
                          className="flex min-h-8 w-full items-center gap-2 rounded-[9px] px-2 py-1 text-left text-[13px] leading-4 text-white transition-colors duration-100 hover:bg-white/[0.05] disabled:opacity-45"
                        >
                          <Wallet className="h-4 w-4 shrink-0 text-white/60" />
                          {linking ? 'Waiting for wallet…' : 'Link wallet to claim data'}
                        </button>
                      )}
                      {linkStatus && (
                        <div className="px-2 py-1 text-[11px] leading-[14px] text-white/60">
                          {linkStatus}
                        </div>
                      )}
                      {walletAddress && (
                        <button
                          type="button"
                          onClick={handleCopy}
                          className="flex min-h-8 w-full items-center gap-2 rounded-[9px] px-2 py-1 text-left text-[13px] leading-4 text-white transition-colors duration-100 hover:bg-white/[0.05]"
                        >
                          {copied ? (
                            <Check className="h-4 w-4 shrink-0 text-white/60" />
                          ) : (
                            <Copy className="h-4 w-4 shrink-0 text-white/60" />
                          )}
                          {copied ? 'Copied' : 'Copy address'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setWalletMenuOpen(false);
                          void onExportData?.();
                        }}
                        className="flex min-h-8 w-full items-center gap-2 rounded-[9px] px-2 py-1 text-left text-[13px] leading-4 text-white transition-colors duration-100 hover:bg-white/[0.05]"
                      >
                        <Download className="h-4 w-4 shrink-0 text-white/60" />
                        Download my data
                      </button>
                      <div className="mx-2 my-[5px] border-t-[0.5px] border-t-white/20" />
                      <button
                        type="button"
                        onClick={() => {
                          setWalletMenuOpen(false);
                          onDisconnect?.();
                        }}
                        className="flex min-h-8 w-full items-center gap-2 rounded-[9px] px-2 py-1 text-left text-[13px] leading-4 text-[#FF453A] transition-colors duration-100 hover:bg-white/[0.05]"
                      >
                        <LogOut className="h-4 w-4 shrink-0" />
                        Sign out
                      </button>
                    </div>
                  )}
                  </div>
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      aria-label="Settings"
                      title="Settings"
                      className="grid size-9 shrink-0 place-items-center rounded-[11px] text-white/60 transition-colors duration-150 hover:bg-white/[0.05] hover:text-white"
                    >
                      <Settings className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    </button>
                  )}
                </div>
              ) : (
                <div className="pb-2">
                  <div className="flex items-start justify-between gap-2 px-2.5 pb-2">
                    <div>
                      <p className="text-[13px] font-semibold leading-4 text-white">Sign in to Chamfer AI</p>
                      <p className="mt-1 text-[11px] leading-[14px] text-white/60">
                        Save and revisit your designs.
                      </p>
                    </div>
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        aria-label="Settings"
                        title="Settings"
                        className="grid size-8 shrink-0 place-items-center rounded-[10px] text-white/60 transition-colors duration-150 hover:bg-white/[0.05] hover:text-white"
                      >
                        <Settings className="h-[18px] w-[18px]" strokeWidth={1.9} />
                      </button>
                    )}
                  </div>
                  <button
                    onClick={onConnect}
                    disabled={isAuthLoading}
                    className="btn-key h-8 w-full text-[13px]"
                  >
                    <Wallet className="h-4 w-4" />
                    {isAuthLoading ? 'Connecting…' : 'Continue with Google'}
                  </button>
                </div>
              )
            ) : (
              <div className="flex w-14 flex-col items-center gap-2 py-2">
                {isConnected ? (
                  <>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          onClick={onToggleSidebar}
                          className="grid place-items-center rounded-full p-0.5 transition-colors hover:bg-white/[0.06]"
                        >
                          {walletAddress ? (
                            <WalletAvatar address={walletAddress} size={26} />
                          ) : (
                            <span className="grid size-[26px] place-items-center rounded-full bg-white/[0.10] text-[11px] font-semibold text-white">
                              {(email || 'G').slice(0, 1).toUpperCase()}
                            </span>
                          )}
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="flex flex-col">
                        <span className="font-semibold">Signed in</span>
                        <span className="text-xs text-muted-foreground">
                          {email || (walletAddress ? truncateAddress(walletAddress) : '')}
                        </span>
                      </TooltipContent>
                    </Tooltip>
                    {onDisconnect && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            onClick={onDisconnect}
                            aria-label="Sign out"
                            className="grid size-8 place-items-center rounded-full text-white/60 transition-colors duration-150 hover:bg-white/[0.06] hover:text-[#FF453A]"
                          >
                            <LogOut className="h-[17px] w-[17px]" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="right">
                          <span className="font-semibold">Sign out</span>
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </>
                ) : (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        onClick={onConnect}
                        disabled={isAuthLoading}
                        className="grid size-9 place-items-center rounded-full bg-key-bg text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
                      >
                        <Wallet className="h-4 w-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="flex flex-col">
                      <span className="font-semibold">Continue with Google</span>
                      <span className="text-xs text-muted-foreground">Sign in to save projects</span>
                    </TooltipContent>
                  </Tooltip>
                )}
                {onOpenSettings && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        onClick={onOpenSettings}
                        aria-label="Settings"
                        className="grid size-8 place-items-center rounded-full text-white/60 transition-colors duration-150 hover:bg-white/[0.06] hover:text-white"
                      >
                        <Settings className="h-[18px] w-[18px]" strokeWidth={1.9} />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      <span className="font-semibold">Settings</span>
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>
    </TooltipProvider>
  );
}
