import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { CeoCompany, CeoMode } from 'librechat-data-provider';
import type { ReactNode } from 'react';

interface CeoHost {
  company: CeoCompany;
  mode: CeoMode;
  /** Shows a short confirmation at the bottom of the screen for 8 s. */
  toast: (message: string) => void;
  /** Puts text into the chat composer (switching to Trò chuyện if needed) without sending it. */
  askAdvisor: (prefill: string) => void;
  /** Opens the file picker of the chat composer (switching to Trò chuyện if needed). */
  attachFile: () => void;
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
  children,
}: {
  company: CeoCompany;
  mode: CeoMode;
  askAdvisor: (prefill: string) => void;
  attachFile: () => void;
  children: ReactNode;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const toast = useCallback((text: string) => {
    setMessage(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 4000);
  }, []);
  const value = useMemo(
    () => ({ company, mode, toast, askAdvisor, attachFile }),
    [company, mode, toast, askAdvisor, attachFile],
  );
  return (
    <CeoContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="sr-only">
        {message}
      </div>
      {message && (
        <div className="cos-toast" aria-hidden="true">
          {message}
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
  askAdvisor: (prefill: string) => void;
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
