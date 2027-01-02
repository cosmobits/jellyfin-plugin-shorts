import { type Ref, useImperativeHandle, useEffect, useRef, useState } from 'react';

interface NativeShell { enableFullscreen(): void; disableFullscreen(): void }

function nativeShell() {
  const shell = (window as Window & { NativeShell?: Partial<NativeShell> }).NativeShell;
  if (typeof shell?.enableFullscreen === 'function' && typeof shell.disableFullscreen === 'function') return shell as NativeShell;
}

export interface FullscreenHandle { exit(): Promise<void> }

export function FullscreenControl({ref}: {ref?: Ref<FullscreenHandle>}) {
  const button = useRef<HTMLButtonElement>(null);
  const leaveShell = useRef<(() => void) | undefined>(undefined);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const sync = () => setActive(!!leaveShell.current || document.fullscreenElement === button.current?.closest('.shorts-stage'));
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && leaveShell.current) {
        event.preventDefault();
        leaveShell.current();
      }
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('keydown', escape);
      leaveShell.current?.();
    };
  }, []);
  useImperativeHandle(ref, () => ({
    async exit() {
      if (leaveShell.current) leaveShell.current();
      else if (document.fullscreenElement === button.current?.closest('.shorts-stage')) await document.exitFullscreen();
    }
  }), []);
  if (!nativeShell() && !document.fullscreenEnabled) return null;

  const toggle = async () => {
    const frame = button.current?.closest<HTMLElement>('.shorts-stage');
    if (!frame) return;
    setError('');
    try {
      const shell = nativeShell();
      if (leaveShell.current) leaveShell.current();
      else if (document.fullscreenElement === frame) await document.exitFullscreen();
      else if (shell) {
        shell.enableFullscreen();
        leaveShell.current = () => {
          leaveShell.current = undefined;
          frame.hidePopover?.();
          frame.removeAttribute('popover');
          frame.classList.remove('shorts-shell-fullscreen');
          setActive(false);
          shell.disableFullscreen();
        };
        frame.classList.add('shorts-shell-fullscreen');
        if (frame.showPopover) {
          frame.setAttribute('popover', 'manual');
          frame.showPopover();
        }
        setActive(true);
      } else await frame.requestFullscreen();
    } catch {
      leaveShell.current?.();
      setError('Fullscreen could not be opened. Please try again.');
    }
  };
  return <><button ref={button} className="shorts-fullscreen" aria-label={active?'Exit fullscreen':'Enter fullscreen'} aria-pressed={active} onClick={() => void toggle()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={active?'M4 9h5V4M15 4v5h5M20 15h-5v5M9 20v-5H4':'M9 4H4v5M20 9V4h-5M15 20h5v-5M4 15v5h5'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></button>{error && <div className="shorts-status" role="status">{error}</div>}</>;
}
