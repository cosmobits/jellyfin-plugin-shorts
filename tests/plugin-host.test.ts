import { afterEach, expect, it, vi } from 'vitest';
import { createPluginHost } from '../src/plugin/host';
const api={getUrl:(path: string)=> { if (!path) throw new Error('Url name cannot be empty'); return 'https://example.test/jellyfin/'; },getCurrentUserId:()=> 'viewer',accessToken:()=> 'runtime-only-test-token',deviceId:()=> 'browser-device'};
afterEach(()=>vi.unstubAllGlobals());
it('uses the existing session and server base path without logging out the host',async()=>{
  const navigate=vi.fn();
  const fetchMock=vi.fn(async(_url: unknown, _init?: RequestInit)=>new Response(JSON.stringify({Items:[{Id:'movies',Name:'Movies'}]})));
  vi.stubGlobal('fetch',fetchMock);
  const host=createPluginHost(api,navigate);
  expect(await host.libraries(new AbortController().signal)).toEqual([{id:'movies',name:'Movies'}]);
  expect(fetchMock.mock.calls[0]?.[0]).toBe('https://example.test/jellyfin/Users/viewer/Views');
  expect(host.exitLabel).toBe('Back to Jellyfin');
  host.exit(); expect(navigate).toHaveBeenLastCalledWith('#/home');
  host.openVideo({id:'item',name:'Item',duration:8});expect(navigate).toHaveBeenLastCalledWith('#/details?id=item');
  expect(fetchMock).toHaveBeenCalledOnce();
});
it('stores only preferences, scoped to server and viewer',()=>{
  const values=new Map<string,string>();
  const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}};
  const host=createPluginHost(api,()=>{},storage);
  const settings={quality:'saver' as const,maxDurations:[10,20,30,40,60] as [number,number,number,number,number],excerptDurations:[2,3,5,10,15] as [number,number,number,number,number]};
  host.savePreviewSettings?.(settings);
  expect([...values.values()][0]).not.toContain(api.accessToken());
  expect(createPluginHost(api,()=>{},storage).previewSettings).toEqual({...settings,startMuted:true,preloadNext:true,aspectRatio:"auto"});
  expect(createPluginHost({...api,getCurrentUserId:()=> 'another-viewer'},()=>{},storage).previewSettings?.excerptDurations).toEqual([5,5,5,5,5]);
});
it('requires an existing login',()=>{
  expect(()=>createPluginHost({...api,accessToken:()=>''},()=>{})).toThrow('Sign in');
});

it('links cast to person details in the current Jellyfin Web client', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    ServerId: 'my-server',
    People: [{Id: 'person-123', Name: 'Example Actor', Type: 'Actor'}]
  })));
  const host = createPluginHost(api, vi.fn());
  const details = await host.details!('movie-456', new AbortController().signal);
  expect(details.cast[0].profileUrl).toBe('#/details?id=person-123&serverId=my-server');
});

it('exposes an ordinary in-client details link without navigating or exposing credentials', () => {
  const navigate = vi.fn();
  const host = createPluginHost(api, navigate);
  expect(host.videoLink!({id:'a/b',name:'Video',duration:40})).toEqual({href:'#/details?id=a%2Fb',newTab:false});
  expect(navigate).not.toHaveBeenCalled();
});

it('limits editing to supported items and rechecks the signed-in administrator before launch', async () => {
  const user = {Id:'viewer', Policy:{IsAdministrator:true}};
  const host = createPluginHost({...api, getCurrentUser: async () => user}, vi.fn());
  const editor = host.metadataEditor!;
  const details = {type:'Movie', cast:[], favorite:false};
  expect(await editor.canEdit('movie', details)).toBe(true);
  expect(await editor.canEdit('local-video', details)).toBe(false);
  expect(await editor.canEdit('movie', {...details, type:'Program'})).toBe(false);
  user.Id = 'another-user';
  expect(await editor.canEdit('movie', details)).toBe(false);
  user.Id = 'viewer';
  user.Policy.IsAdministrator = false;
  await expect(editor.edit('movie', details, new AbortController().signal)).rejects.toThrow('unavailable');
  expect(await createPluginHost(api, vi.fn()).metadataEditor!.canEdit('movie', details)).toBe(false);
});
