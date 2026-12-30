import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import type { Preview } from '../core/preview';
import { VideoHold } from './VideoHold';
export interface SwipeHandle { navigate(direction: 1 | -1): void }
interface Props { children: ReactNode; preview?: Preview; enabled: boolean; canPrevious: boolean; onNavigate(direction: 1 | -1): void; onTap(): void; onDoubleTap?(): void; onHoldSeek(direction: -1 | 1): void; previousTitle?: string; nextTitle?: string }
/** Owns presentation gestures only; the parent owns feed history and selection. */
export const SwipeStage = forwardRef<SwipeHandle, Props>(function SwipeStage({ children, preview, enabled, canPrevious, onNavigate, onTap, onDoubleTap, onHoldSeek, previousTitle, nextTitle }, ref) {
  const stage = useRef<HTMLElement>(null);
  const [offset, setOffset] = useState(0);
  const [animated, setAnimated] = useState(false);
  const busy = useRef(false);
  const [hold] = useState(() => new VideoHold());
  const seek = useRef(onHoldSeek);
  seek.current = onHoldSeek;
  const drag = useRef<{ x: number; y: number; time: number; pointer: number; delta: number } | null>(null);
  const suppressClick = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pendingTap = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const cancelTap = () => {
    clearTimeout(pendingTap.current?.timer);
    pendingTap.current = null;
  };
  const lastWheel = useRef(0);
  const action = useRef(onNavigate); action.current = onNavigate;
  const animate = (direction: 1 | -1) => {
    if (!enabled || busy.current || (direction === -1 && !canPrevious)) return;
    if (drag.current) suppressClick.current = true;
    hold.stop();
    drag.current = null;
    cancelTap();
    busy.current = true; setAnimated(true);
    setOffset(-direction * (stage.current?.clientHeight || 600));
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260;
    timer.current = setTimeout(() => {
      action.current(direction);
      setAnimated(false); setOffset(0); busy.current = false;
    }, duration);
  };
  useImperativeHandle(ref, () => ({ navigate: animate }));
  useEffect(() => {
    const cancel = () => {
      cancelTap();
      if (drag.current) suppressClick.current = true;
      hold.stop();
      drag.current = null;
      setOffset(0);
    };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', cancel);
      cancelTap();
      clearTimeout(timer.current);
      hold.stop();
    };
  }, [hold]);
  useEffect(() => {
    cancelTap();
    hold.stop();
    drag.current = null;
    if (!enabled) { clearTimeout(timer.current); busy.current = false; setOffset(0); setAnimated(false); }
  }, [enabled, preview, hold]);
  return <section ref={stage} className="shorts-stage" aria-label="Shorts player"
    // A swipe may finish without a click. Clear its suppression before a
    // control handles the next pointerdown and stops it from bubbling here.
    onPointerDownCapture={e => {
      if (!e.isPrimary || (e.target as Element).closest('button:not(.shorts-tap-toggle), a, input, select, label, .shorts-video-title')) cancelTap();
      if (e.isPrimary) suppressClick.current = false;
      else { hold.stop(); drag.current = null; suppressClick.current = true; setOffset(0); }
    }}
    onPointerDown={e => {
      if (!enabled || busy.current || e.button !== 0 || !e.isPrimary) return;
      const target = e.target as Element;
      if (target.closest('button:not(.shorts-tap-toggle), a, input, select, label')) return;
      const bounds = e.currentTarget.getBoundingClientRect();
      target.setPointerCapture(e.pointerId);
      hold.start((e.clientX - bounds.left) / bounds.width, direction => seek.current(direction));
      drag.current = { x: e.clientX, y: e.clientY, time: performance.now(), pointer: e.pointerId, delta: 0 };
    }}
    onPointerMove={e => {
      const d = drag.current;
      if (!d || d.pointer !== e.pointerId || busy.current) return;
      if (hold.active) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 8) {
        hold.stop();
        suppressClick.current = true;
      }
      d.delta = e.clientY - d.y;
      if (Math.abs(d.delta) < 8) return;
      suppressClick.current = true;
      setAnimated(false);
      const height = stage.current?.clientHeight || 600;
      setOffset(Math.max(-height, Math.min(height, d.delta > 0 && !canPrevious ? d.delta * 0.2 : d.delta)));
    }}
    onPointerUp={e => {
      const d = drag.current; if (!d || d.pointer !== e.pointerId) return;
      drag.current = null;
      const held = hold.active;
      hold.stop();
      if (held) { suppressClick.current = true; return; }
      const elapsed = Math.max(1, performance.now() - d.time);
      const threshold = Math.min(120, (stage.current?.clientHeight || 600) * 0.2);
      if (Math.abs(d.delta) >= threshold || (Math.abs(d.delta) > 35 && Math.abs(d.delta) / elapsed > 0.45)) {
        const direction = d.delta < 0 ? 1 : -1;
        if (direction === 1 || canPrevious) { animate(direction); return; }
      }
      setAnimated(true); setOffset(0);
    }}
    onPointerCancel={e => {
      if (drag.current?.pointer !== e.pointerId) return;
      hold.stop(); drag.current = null; suppressClick.current = true; setAnimated(true); setOffset(0);
    }}
    onLostPointerCapture={e => {
      if (drag.current?.pointer !== e.pointerId || e.currentTarget.hasPointerCapture(e.pointerId)) return;
      hold.stop(); drag.current = null; suppressClick.current = true; setOffset(0);
    }}
    onContextMenu={e => { if (drag.current) e.preventDefault(); }}
    onClickCapture={e => { if ((suppressClick.current && e.detail > 0) || busy.current) { e.preventDefault(); e.stopPropagation(); suppressClick.current = false; } }}
    onClick={e => {
      if (!enabled || (e.target as Element).closest('button:not(.shorts-tap-toggle), a, input, select, label')) return;
      if (!onDoubleTap || e.detail === 0) { cancelTap(); onTap(); return; }
      const previous = pendingTap.current;
      cancelTap();
      if (previous && Math.hypot(e.clientX - previous.x, e.clientY - previous.y) <= 40) {
        onDoubleTap();
        return;
      }
      if (previous) onTap();
      pendingTap.current = { x: e.clientX, y: e.clientY, timer: setTimeout(() => {
        pendingTap.current = null;
        onTap();
      }, 280) };
    }}
    onWheel={e => { if (enabled && Math.abs(e.deltaY) > 25 && Date.now() - lastWheel.current > 650) { lastWheel.current = Date.now(); animate(e.deltaY > 0 ? 1 : -1); } }}>
    <div className={`shorts-reel-track ${animated ? 'shorts-reel-animated' : ''}`} style={{ transform: `translate3d(0,${offset}px,0)` }}>
      <div className="shorts-neighbor shorts-neighbor-previous" aria-hidden="true"><span>{canPrevious ? 'Previous video' : 'You’re at the beginning'}</span><h2>{previousTitle}</h2></div>
      <div className="shorts-reel-current">{children}</div>
      <div className="shorts-neighbor shorts-neighbor-next" aria-hidden="true"><span>Up next</span><h2>{nextTitle || 'Another moment from your library'}</h2></div>
    </div>
  </section>;
});
