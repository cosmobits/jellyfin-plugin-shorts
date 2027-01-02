import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Video } from '../core/preview';
import type { ShortsHost, VideoDetails } from '../host/types';
import { Cast } from './VideoDetails';

interface Props {
  host: ShortsHost;
  video: Video;
  details?: VideoDetails;
  error?: string;
  onClose(): void;
  refresh(): void;
  exitFullscreen(): Promise<void>;
}

export function MovieLink({host, video}: Pick<Props, 'host' | 'video'>) {
  const link = host.videoLink?.(video);
  if (!link) return <button onClick={() => host.openVideo(video)}>Go to movie</button>;
  return <a className="shorts-movie-link" href={link.href} target={link.newTab ? '_blank' : undefined}
    rel="noopener noreferrer">Go to movie</a>;
}

function runtime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return [minutes >= 60 && Math.floor(minutes / 60) + 'h', minutes % 60 > 0 && minutes % 60 + 'm',
    minutes < 10 && seconds % 60 >= 1 && Math.floor(seconds % 60) + 's'].filter(Boolean).join(' ') || '<1s';
}

export function VideoInfo({host, video, details, error, onClose, refresh, exitFullscreen}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [editFailed, setEditFailed] = useState(false);
  const editor = host.metadataEditor;

  useLayoutEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => {
      request.current?.abort();
      panel.close();
    };
  }, []);

  useEffect(() => {
    if (!editor || !details) return;
    let active = true;
    editor.canEdit(video.id, details).then(value => {
      if (active) setAllowed(value);
    }).catch(() => { if (active) setAllowed(false); });
    return () => { active = false; };
  }, [video.id, details, editor]);

  async function edit() {
    if (!editor || !details || !allowed || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setEditFailed(false);
    // The host dialog is mounted outside Shorts. Release the modal focus trap first.
    dialog.current?.close();
    try {
      await exitFullscreen();
      await editor.edit(video.id, details, controller.signal);
      if (!controller.signal.aborted) refresh();
    } catch {
      if (!controller.signal.aborted) setEditFailed(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) dialog.current?.showModal();
    }
  }

  const title = details?.name || video.name;
  const summary = [details?.year, details?.certification, runtime(video.duration),
    details?.rating != null && '★ ' + details.rating.toFixed(1)].filter(Boolean);
  const format = [details?.width && details.height && details.width + ' × ' + details.height,
    details?.codec?.toUpperCase(), details?.bitrate && (details.bitrate / 1e6).toFixed(1) + ' Mbps'].filter(Boolean);
  const fields = [
    ['Original title', details?.originalTitle !== title && details?.originalTitle],
    ['Directed by', details?.directors?.join(', ')],
    ['Studios', details?.studios?.join(', ')],
    ['Genres', details?.genres?.join(', ')],
    ['Video', format.join(' · ')],
    ['File', details?.path?.split(/[\\/]/).pop()],
    ['Path', allowed && details?.path]
  ];

  return <dialog ref={dialog} className="shorts-info" aria-labelledby="shorts-info-title"
    onCancel={onClose} onKeyDown={event => event.stopPropagation()}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="shorts-info-body">
      <header>
        <strong>Video info</strong>
        <button type="button" aria-label="Close video info" onClick={onClose}>×</button>
      </header>
      <div className="shorts-info-scroll" tabIndex={0}>
        {video.series && <span>{video.series}</span>}
        <h2 id="shorts-info-title">{title}</h2>
        <p className="shorts-info-summary">{summary.join('  ·  ')}</p>
        {!details && !error && <p role="status">Loading details…</p>}
        {error && <p role="alert">{error} <button onClick={refresh}>Retry</button></p>}
        {details?.overview && <p className="shorts-overview">{details.overview}</p>}
        <dl>{fields.map(([label, value]) => value && <div key={String(label)}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {!!details?.tags?.length && <section><h3>Tags</h3>
          <ul>{details.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>
        </section>}
        <Cast details={details}/>
      </div>
      {allowed && <footer>
        {editFailed && <p role="alert">Couldn’t open the editor here. Open the movie to edit in Jellyfin.</p>}
        <button onClick={edit}>Edit metadata</button>
        {editFailed && <MovieLink host={host} video={video}/>}
      </footer>}
    </div>
  </dialog>;
}
