import type { MetadataEditor } from '../host/types';
import type { JellyfinWebApi } from './host';

export function createMetadataEditor(api: JellyfinWebApi, userId: string): MetadataEditor {
  const canEdit: MetadataEditor['canEdit'] = async (id, details) => {
    if (id.startsWith('local') || !['Movie', 'Episode', 'Video', 'MusicVideo'].includes(details.type ?? '')) return false;
    const user = await api.getCurrentUser?.();
    return user?.Id === userId && api.getCurrentUserId() === userId && user.Policy?.IsAdministrator === true;
  };
  return {
    canEdit,
    async edit(id, details, signal) {
      if (!await canEdit(id, details)) throw new Error('Metadata editing is unavailable.');
      signal.throwIfAborted();
      const serverId = api.serverId?.();
      if (!serverId || !details.type) throw new Error('Missing Jellyfin item context.');
      await openEditor(id, details.type, serverId, signal);
    }
  };
}

// Jellyfin Web 12.2 delegates item actions to emby-itemscontainer. Its edit action
// opens the same form as the movie page, but doesn't return a completion promise.
async function openEditor(id: string, type: string, serverId: string, signal: AbortSignal) {
  const container = document.createElement('div');
  container.hidden = true;
  container.setAttribute('is', 'emby-itemscontainer');
  container.dataset.multiselect = 'false';
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'itemAction';
  Object.assign(action.dataset, { action: 'edit', id, type, serverid: serverId, mediatype: 'Video' });
  container.append(action);
  const listeners = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  document.body.append(container);
  try {
    // Allow Jellyfin's legacy custom-element polyfill to attach its handlers.
    await new Promise(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const options = { signal: listeners.signal };
      timeout = setTimeout(() => reject(new Error('Editor did not open.')), 12000);
      signal.addEventListener('abort', () => reject(signal.reason), options);
      // Jellyfin dispatches non-bubbling open and close events on its dialog.
      const onOpen = (event: Event) => {
        const dialog = event.target;
        if (!(dialog instanceof HTMLElement) || !dialog.matches('.formDialog') || !dialog.querySelector('form.editMetadataForm')) return;
        document.removeEventListener('open', onOpen, true);
        clearTimeout(timeout);
        dialog.addEventListener('close', () => resolve(), options);
      };
      document.addEventListener('open', onOpen, { capture: true, ...options });
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      if (action.dispatchEvent(click)) reject(new Error('Jellyfin did not handle the edit action.'));
    });
  } finally {
    clearTimeout(timeout);
    listeners.abort();
    container.remove();
  }
}
