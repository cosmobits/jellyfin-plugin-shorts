import { automatic, caps, formatRate, isAuto, normalizeQuality, qualityLabels, type AutoLimits, type Quality } from '../core/quality';
import type { PlaybackInfo } from '../host/types';

function options(values: object) {
  return (Object.keys(values) as Quality[]).map(key =>
    <option key={key} value={key}>{qualityLabels[key]}{key === 'auto' && ' · Recommended'}</option>);
}

function QualityOptions() {
  return <>
    <optgroup label="Adaptive">{options(automatic)}</optgroup>
    <optgroup label="Fixed limit">
      <option value="original">Original · No limit</option>
      {options(caps)}
    </optgroup>
  </>;
}

export type QualityStatus = PlaybackInfo & { cap?: number };
export function QualityPicker({ value, info, onChange }: {
  value: Quality; info: QualityStatus; onChange(value: Quality): void
}) {
  const mode = value === 'autoHigh' ? 'Auto High' : value === 'autoSaver' ? 'Auto Saver' :
    value === 'kb192' ? '192 kbps' : qualityLabels[value];
  const source = info.sourceBitrate ? formatRate(info.sourceBitrate) : '';
  const cap = info.cap ? formatRate(info.cap) : '';
  const stream = info.renditionBitrate ? formatRate(info.renditionBitrate) : '';
  const direct = info.method === 'Original';
  const detail = direct ? [value !== 'original' && 'Original', source].filter(Boolean).join(' · ') :
    info.method || (info.cap || value === 'original' ? 'Loading…' : '');
  const rate = isAuto(value) && !direct ? stream || (cap && '≤ ' + cap) : '';
  const description = [qualityLabels[value], info.method !== qualityLabels[value] && info.method, source && 'Source ' + source,
    stream && 'Stream ' + stream, cap && 'Limit ' + cap].filter(Boolean).join(' · ');
  return <label className="shorts-quality" title={description}>
    <strong>{mode}{rate && <span> · {rate}</span>}</strong>
    {rate && <small className="shorts-rate">{rate}</small>}
    {detail && <small className="shorts-method">{detail}</small>}
    <select aria-label="Streaming quality" aria-description={description} value={value}
      onChange={e => onChange(normalizeQuality(e.target.value))}><QualityOptions/></select>
  </label>;
}

type Preferences = AutoLimits & { quality?: Quality };
export function QualitySettings({ value, onChange }: { value: Preferences; onChange(change: Preferences): void }) {
  const mode = value.quality ?? 'auto';
  const help = !isAuto(mode) ? (mode === 'original' ?
    'Play at source quality when possible. Jellyfin may still convert incompatible formats.' :
    'Sets a maximum. Compatible videos below this limit play at their original quality.') :
    mode === 'autoSaver' ? 'Up to 1.5 Mbps. Skips preloading and can raise the limit after 15 seconds of smooth playback.' :
    mode === 'autoHigh' ? 'Tries original quality first when connection speed is unknown and Auto limits are unset. Steps down if playback stalls.' :
    'Starts at original quality and lowers the bitrate if playback struggles. Respects your maximum bitrate and browser data saver.';
  return <section className="shorts-library-setting">
    <label htmlFor="settings-quality">Default streaming quality</label>
    <select id="settings-quality" value={mode} onChange={e => onChange({quality: normalizeQuality(e.target.value)})}>
      <QualityOptions/>
    </select>
    <p>{help}</p>
    <details className="shorts-auto-limits">
      <summary>Auto quality limits</summary>
      <p>Applies to all Auto modes. Each mode keeps its own ceiling, even if your minimum is higher.</p>
      <div>{(['autoMinKbps', 'autoMaxKbps'] as const).map(key => {
        const min = key === 'autoMinKbps';
        return <label key={key}>{min ? 'Minimum' : 'Maximum'}
          <select value={value[key] ?? ''} onChange={e => onChange({[key]: Number(e.target.value) || undefined})}>
            <option value="">{min ? 'Default · 192 kbps' : 'Mode default'}</option>
            {Object.values(caps).map(rate => <option key={rate} value={rate}
              disabled={min ? rate > (value.autoMaxKbps ?? Infinity) : rate < (value.autoMinKbps ?? 0)}>
              {formatRate(rate * 1000)}
            </option>)}
          </select>
        </label>;
      })}</div>
    </details>
  </section>;
}
