// Sample the strip under the track in screen coordinates. Drawing onto black
// includes the letterbox bars when the video is fitted inside the player.
export function observeTimelineContrast(track: HTMLElement, activeVideo: () => HTMLVideoElement | null) {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const blocked = new WeakMap<HTMLVideoElement, string>();
  let bright = false;
  let pending = false;

  const sample = () => {
    const video = activeVideo();
    if (!context || !video || video.readyState < 2 || document.hidden) {
      pending = false;
      return;
    }
    const unreadable = blocked.get(video) === video.currentSrc;
    track.toggleAttribute('data-unreadable', unreadable);
    if (unreadable) {
      bright = pending = false;
      delete track.dataset.bright;
      return;
    }
    const box = video.getBoundingClientRect();
    const bar = track.getBoundingClientRect();
    if (!box.width || !box.height || !bar.width || !video.videoWidth || !video.videoHeight) return;
    const fit = getComputedStyle(video).objectFit === 'cover' ? Math.max : Math.min;
    const scale = fit(box.width / video.videoWidth, box.height / video.videoHeight);
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    const left = box.left + (box.width - width) / 2;
    const top = box.top + (box.height - height) / 2;
    const stripTop = bar.top + bar.height / 2 - 2;
    try {
      context.fillStyle = '#000';
      context.fillRect(0, 0, canvas.width, 1);
      context.drawImage(video, (bar.left - left) / scale, (stripTop - top) / scale,
        bar.width / scale, 4 / scale, 0, 0, canvas.width, 1);
      const pixels = context.getImageData(0, 0, canvas.width, 1).data;
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        sum += pixels[i] * .2126 + pixels[i + 1] * .7152 + pixels[i + 2] * .0722;
      }
      const next = sum / canvas.width > (bright ? 125 : 155);
      if (next !== bright && next === pending) {
        bright = next;
        track.toggleAttribute('data-bright', bright);
      }
      pending = next;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'SecurityError') {
        blocked.set(video, video.currentSrc);
        track.toggleAttribute('data-unreadable', true);
        canvas.width = 32; // Reset the canvas for the next readable source.
      }
      bright = pending = false;
      delete track.dataset.bright;
    }
  };

  const timer = window.setInterval(sample, 500);
  return () => window.clearInterval(timer);
}
