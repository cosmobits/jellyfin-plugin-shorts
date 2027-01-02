import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ShortsHost, Library } from '../host/types';
import { chooseVideo, createPreview, locatePreviewTime, normalizePreviewSettings, type Preview, type Video } from '../core/preview';
import { SwipeStage, type SwipeHandle } from './SwipeStage';
import { PreviewSettingsDialog } from './PreviewSettingsDialog';
import { SeekBar } from './SeekBar';
import { Player, type PlayerHandle } from './Player';
import { Cast, useVideoDetails } from './VideoDetails';
import { MovieLink, VideoInfo } from './VideoInfo';
import { FullscreenControl, type FullscreenHandle } from './FullscreenControl';
import { VolumeControl } from './VolumeControl';
import { SessionQuality, type Quality } from '../core/quality';
import { QualityPicker, type QualityStatus } from './QualityOptions';
import './styles.css';
export function Shorts({ host }: { host: ShortsHost }) {
  const [settings, setSettings] = useState(() => normalizePreviewSettings(host.previewSettings));
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const fullscreen = useRef<FullscreenHandle>(null);
  const [expandedTitle, setExpandedTitle] = useState<Preview>();
  const [feedback, setFeedback] = useState(false);
  useEffect(() => { if (!feedback) return; const timer = setTimeout(() => setFeedback(false), 650); return () => clearTimeout(timer); }, [feedback]);
  const togglePlayback = () => { setPaused(p => !p); setFeedback(true); };
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [library, setLibrary] = useState('');
  const [videos, setVideos] = useState<Video[]>([]);
  const [history, setHistory] = useState<Preview[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(() => settings.startMuted !== false);
  const [fill, setFill] = useState(false);
  const [sessionQuality, setSessionQuality] = useState<Quality>();
  const [qualityInfo, setQualityInfo] = useState<QualityStatus>({});
  const [estimate] = useState(() => new SessionQuality());
  const quality = sessionQuality ?? settings.quality ?? 'auto';
  const [volume, setVolume] = useState(1);
  const [segments, setSegments] = useState(true);
  const [paused, setPaused] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [replay, setReplay] = useState(0);
  const player = useRef<PlayerHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const swipe = useRef<SwipeHandle>(null);
  useLayoutEffect(() => {
    if (!host.settingsPage || !root.current) return;
    const viewer = root.current;
    // Use the host's actual content position instead of assuming a header height.
    const fitViewport = () => {
      const top = Math.max(0, viewer.getBoundingClientRect().top);
      const height = `calc(100dvh - ${top}px)`;
      if (viewer.style.getPropertyValue('--shorts-available-height') !== height) {
        viewer.style.setProperty('--shorts-available-height', height);
      }
    };
    fitViewport();
    const observer = new ResizeObserver(fitViewport);
    if (viewer.parentElement) observer.observe(viewer.parentElement);
    const header = document.querySelector('.skinHeader');
    if (header) observer.observe(header);
    window.addEventListener('resize', fitViewport);
    return () => { observer.disconnect(); window.removeEventListener('resize', fitViewport); };
  }, [host]);
  useEffect(() => { const c = new AbortController(); host.libraries(c.signal).then(x => { setLibraries(x); setLibrary(x.find(l => l.id === host.libraryId)?.id ?? x[0]?.id ?? ''); if (!x.length) setLoading(false); }).catch(e => { if (!c.signal.aborted) { setError(e.message); setLoading(false); } }); return () => c.abort(); }, [host]);
  useEffect(() => {
    if (!library) return;
    const c = new AbortController(); setLoading(true); setError(''); setHistory([]); setVideos([]);
    host.videos(library, c.signal).then(items => {
      if (c.signal.aborted) return;
      setVideos(items); setIndex(0); setProgress(0); setPaused(false); setSegments(true);
      const first = chooseVideo(items, []); setHistory(first ? [createPreview(first, Math.random, settingsRef.current)] : []); setLoading(false);
    }).catch(e => { if (!c.signal.aborted) { setError(e.message); setLoading(false); } });
    return () => c.abort();
  }, [library, host]);
  const commitNext = () => {
    if (settingsOpen || loading || !videos.length) return;
    if (index + 1 < history.length) setIndex(index + 1);
    else {
      const v = chooseVideo(videos, history.slice(-40).map(p => p.video.id));
      if (v) { const updated = [...history, createPreview(v, Math.random, settings)].slice(-60); setHistory(updated); setIndex(updated.length - 1); }
    }
    setProgress(0); setPaused(false); setSegments(true);
  };
  const commitPrevious = () => { if (index > 0) { setIndex(index - 1); setProgress(0); setPaused(false); setSegments(true); } };
  const next = () => swipe.current?.navigate(1);
  const previous = () => swipe.current?.navigate(-1);
  const current = history[index];
  const metadata = useVideoDetails(host, loading ? undefined : current?.video.id);
  const title = metadata.titleFor(current?.video);
  const bottom = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const controls = bottom.current;
    if (!controls) return;
    const stage = controls.closest('.shorts-stage')!;
    const actions = controls.querySelector<HTMLElement>('.shorts-actions')!;
    const fit = () => {
      // Always measure the natural horizontal row, even when the rail is open.
      controls.removeAttribute('data-stacked');
      controls.toggleAttribute('data-stacked', actions.getBoundingClientRect().right > controls.getBoundingClientRect().right);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [current, title, loading, quality, qualityInfo, host.setFavorite]);
  const previewDuration = current?.excerpts.reduce((sum, excerpt) => sum + excerpt.duration, 0) ?? 0;
  const moment = current ? locatePreviewTime(current, progress * previewDuration).segment + 1 : 0;
  const heart = useRef<SVGSVGElement>(null);
  const liked = !!metadata.details?.favorite;
  const toggleFavorite = () => {
    if (!metadata.details || metadata.pending) return;
    void metadata.setFavorite(!liked);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    heart.current?.animate(
      { transform: liked
        ? ['scale(1)', 'scale(.75)', 'scale(1)']
        : ['scale(1)', 'scale(1.4)', 'scale(.92)', 'scale(1)'] },
      { duration: liked ? 220 : 380, easing: 'ease-out' }
    );
  };
  return <div className="shorts shorts-viewer" data-aspect={settings.aspectRatio} data-fill={fill} ref={root} tabIndex={0} onKeyDown={e => {
    if (infoOpen || (e.target as HTMLElement).matches('input,select,button,a')) return;
    if (['ArrowDown','ArrowUp',' '].includes(e.key)) e.preventDefault();
    if (e.key === 'ArrowDown') next(); if (e.key === 'ArrowUp') previous(); if (e.key === ' ') togglePlayback();
  }}>
    {!host.settingsPage && <header className="shorts-header"><div className="shorts-brand"><span className="shorts-mark">▥</span> Shorts</div><div className="shorts-header-actions">{!host.settingsPage && <button onClick={() => setSettingsOpen(v => !v)} aria-expanded={settingsOpen} aria-controls="preview-settings">Settings</button>}<button onClick={host.exit}>{host.exitLabel || 'Sign out'}</button></div></header>}
    {settingsOpen && <PreviewSettingsDialog settings={settings} libraries={libraries} library={library} onClose={() => setSettingsOpen(false)} onSave={(updated, selectedLibrary) => { setLibrary(selectedLibrary); if (updated.startMuted !== settings.startMuted) setMuted(updated.startMuted !== false); if (updated.quality !== settings.quality) setSessionQuality(undefined); setSettings(updated); host.savePreviewSettings?.(updated); setSettingsOpen(false); }}/>}
    <main className="shorts-layout">
    <SwipeStage preview={current} ref={swipe} enabled={!!current && !loading && !settingsOpen && !infoOpen} canPrevious={index > 0} onNavigate={direction => direction === 1 ? commitNext() : commitPrevious()} onTap={togglePlayback} onDoubleTap={host.setFavorite && metadata.details ? () => { if (!liked) toggleFavorite(); } : undefined} onFastPlayback={active => player.current?.setFastPlayback(active)} previousTitle={metadata.titleFor(history[index - 1]?.video)} nextTitle={metadata.titleFor(history[index + 1]?.video)}>
      {current && !loading ? <><Player ref={player} key={`${library}-${index}-${replay}`} preview={current} host={host} quality={quality} estimate={estimate} limits={settings} onQuality={setQualityInfo} segments={segments} preloadNext={settings.preloadNext} muted={muted} volume={volume} paused={paused || settingsOpen || infoOpen || scrubbing} onComplete={next} onProgress={setProgress} onNeedsPlay={() => setPaused(true)}/><button className={`shorts-tap-toggle ${paused || feedback ? 'shorts-tap-visible' : ''}`} aria-label={paused ? 'Play video' : 'Pause video'}><svg viewBox="0 0 24 24" aria-hidden="true">{paused ? <path d="M8 5v14l11-7z"/> : <path d="M6 5h4v14H6zm8 0h4v14h-4z"/>}</svg></button><div className="shorts-topline"><button className="shorts-segments" aria-label="Segments" aria-pressed={segments} title={segments ? "Continue without segment jumps" : "Return to segments"} onClick={() => setSegments(value => !value)}><svg className="shorts-segments-icon" viewBox="0 0 28 20" aria-hidden="true"><rect x="1" y="3" width="26" height="14" rx="7" fill="none" stroke="currentColor" strokeWidth="2"/><circle cx={segments ? 20 : 8} cy="10" r="4"/></svg><span>{segments ? `Moment ${moment}/${current.excerpts.length} · ${previewDuration.toFixed(0)}s` : 'Segments off'}</span></button><MovieLink host={host} video={current.video}/></div>
        {infoOpen && <VideoInfo key={current.video.id} host={host} video={current.video} details={metadata.details}
          error={metadata.error} refresh={metadata.refresh} onClose={() => setInfoOpen(false)}
          exitFullscreen={async () => { await fullscreen.current?.exit(); }}/>}
        <div className="shorts-bottom" ref={bottom}>
        <SeekBar onScrubbingChange={setScrubbing} key={`${library}-${index}`} progress={progress} duration={segments ? previewDuration : current.video.duration} onSeek={seconds => { setProgress(seconds / (segments ? previewDuration : current.video.duration)); player.current?.seek(seconds); }}/>
        <div className="shorts-caption">{current.video.series && <p>{current.video.series}</p>}<h2 className="shorts-video-title" onPointerDown={e => e.stopPropagation()} onPointerMove={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()}><span className="shorts-wide-title">{title}</span>
            <button className="shorts-compact-title" aria-expanded={expandedTitle === current}
              onClick={() => { if (!window.getSelection()?.toString()) setExpandedTitle(expandedTitle === current ? undefined : current); }}>
              {title}
            </button></h2></div>
        <div className="shorts-actions" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
          <QualityPicker value={quality} info={qualityInfo} onChange={setSessionQuality}/>
          <div className="shorts-action-rail">
          {host.setFavorite && <button className="shorts-favorite" aria-label={liked ? "Remove from favorites" : "Add to favorites"}
            aria-pressed={liked} disabled={!metadata.details || metadata.pending} onClick={toggleFavorite}>
            <svg key={current.video.id} ref={heart} viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 21C10 19 2 14 2 8.5A5.5 5.5 0 0 1 12 5.34A5.5 5.5 0 0 1 22 8.5C22 14 14 19 12 21Z"
                fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round"/>
            </svg>
          </button>}
          {host.details && <button className="shorts-info-button" aria-label="Video info" aria-haspopup="dialog" onClick={() => setInfoOpen(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8"/>
              <circle cx="12" cy="8" r="1.2"/><path d="M12 11.5v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </button>}
          <VolumeControl muted={muted} volume={volume} onMute={() => { if (volume === 0) { setVolume(1); setMuted(false); } else setMuted(v => !v); }} onVolume={value => { setVolume(value); setMuted(value === 0); }}/>
          <button className="shorts-fit" aria-label={fill ? 'Fit entire video' : 'Fill video'} aria-pressed={fill} onClick={() => setFill(value => !value)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6"/>{fill ? <path d="M5 6h14v12H5z"/> : <path d="M5 9h14v6H5z"/>}</svg>
          </button>
          <FullscreenControl ref={fullscreen}/>
          </div>
        </div>
      </div></> : <div className="shorts-empty" role="status"><span className="shorts-mark">▥</span><h2>{error ? 'Couldn’t load your library' : loading ? 'Finding your next moment…' : 'No videos here yet'}</h2><p>{error || (loading ? 'Reading videos from Jellyfin.' : 'Choose a library containing videos with a known runtime.')}</p>{error && <button onClick={host.exit}>Return to sign in</button>}</div>}
    </SwipeStage></main><Cast details={metadata.details} error={metadata.error}/>
  </div>;
}
