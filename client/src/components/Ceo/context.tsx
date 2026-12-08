import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { CeoCompany, CeoMode, CeoSkillMode } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { CosTheme } from './archify/theme';

export interface CeoToastOptions {
  detail?: string;
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
}

interface ToastState extends CeoToastOptions {
  id: number;
  message: string;
}

interface CeoHost {
  company: CeoCompany;
  mode: CeoMode;
  /** Shows a tactile confirmation at the bottom-left (8 s when undoable, 4.5 s otherwise). */
  toast: (message: string, options?: CeoToastOptions) => void;
  /** Dismisses any active toast (e.g. when opening a drawer/sheet). */
  dismissToast: () => void;
  /** Puts text into the chat composer (switching to Trò chuyện if needed) without sending it; optionally preselects a skill mode. */
  askAdvisor: (prefill: string, skill?: CeoSkillMode) => void;
  /** Opens the file picker of the chat composer (switching to Trò chuyện if needed). */
  attachFile: () => void;
  /** Workspace color theme (persisted to `cos-theme`, overridable with `?theme=`). */
  theme: CosTheme;
  setTheme: (theme: CosTheme) => void;
  toggleTheme: () => void;
}

const CeoContext = createContext<CeoHost | null>(null);

export function useCeo(): CeoHost {
  const value = useContext(CeoContext);
  if (!value) {
    throw new Error('useCeo outside CeoProvider');
  }
  return value;
}

export function CeoProvider({
  company,
  mode,
  askAdvisor,
  attachFile,
  theme,
  setTheme,
  toggleTheme,
  children,
}: {
  company: CeoCompany;
  mode: CeoMode;
  askAdvisor: (prefill: string, skill?: CeoSkillMode) => void;
  attachFile: () => void;
  theme: CosTheme;
  setTheme: (theme: CosTheme) => void;
  toggleTheme: () => void;
  children: ReactNode;
}) {
  const [activeToast, setActiveToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const seq = useRef(0);

  const dismissToast = useCallback(() => {
    clearTimeout(timer.current);
    setActiveToast(null);
  }, []);

  const toast = useCallback((message: string, options?: CeoToastOptions) => {
    clearTimeout(timer.current);
    seq.current += 1;
    const next: ToastState = { id: seq.current, message, ...options };
    setActiveToast(next);
    const ms = options?.durationMs ?? (options?.onUndo ? 8000 : 4500);
    timer.current = setTimeout(() => setActiveToast(null), ms);
  }, []);

  const value = useMemo(
    () => ({
      company,
      mode,
      toast,
      dismissToast,
      askAdvisor,
      attachFile,
      theme,
      setTheme,
      toggleTheme,
    }),
    [company, mode, toast, dismissToast, askAdvisor, attachFile, theme, setTheme, toggleTheme],
  );

  return (
    <CeoContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="sr-only">
        {activeToast?.message}
      </div>
      {activeToast && (
        <div key={activeToast.id} className="cos-toast" role="status">
          <div className="cos-toast-copy">
            <b>{activeToast.message}</b>
            {activeToast.detail && <span>{activeToast.detail}</span>}
          </div>
          {activeToast.onUndo && (
            <button
              type="button"
              className="cos-toast-undo"
              onClick={() => {
                const fn = activeToast.onUndo;
                dismissToast();
                fn?.();
              }}
            >
              {activeToast.undoLabel ?? 'Hoàn tác'}
            </button>
          )}
          <button
            type="button"
            className="cos-toast-close"
            onClick={dismissToast}
            aria-label="Đóng thông báo"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </CeoContext.Provider>
  );
}

/** Re-points the advisor shortcuts for a subtree (the chat screen talks to its own composer). */
export function CeoScope({
  askAdvisor,
  attachFile,
  children,
}: {
  askAdvisor: (prefill: string, skill?: CeoSkillMode) => void;
  attachFile: () => void;
  children: ReactNode;
}) {
  const parent = useCeo();
  const value = useMemo(
    () => ({ ...parent, askAdvisor, attachFile }),
    [parent, askAdvisor, attachFile],
  );
  return <CeoContext.Provider value={value}>{children}</CeoContext.Provider>;
}
