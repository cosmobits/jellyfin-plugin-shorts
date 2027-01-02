import { MovieLink, VideoInfo } from '../src/ui/VideoInfo';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Cast } from '../src/ui/VideoDetails';
import { afterEach, expect, it, vi } from 'vitest';
import { createJellyfinHost } from '../src/jellyfin/client';
afterEach(()=>vi.unstubAllGlobals());
it('maps actor details and sends explicit favorite updates',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ServerId:'server-id',UserData:{IsFavorite:true},People:[{Id:'a',Name:'Actor',Type:'Actor',Role:'Lead'},{Id:'d',Name:'Director',Type:'Director'}]}))).mockResolvedValueOnce(new Response(JSON.stringify({IsFavorite:false})));
 vi.stubGlobal('fetch',fetcher);
 const host=createJellyfinHost({server:'https://example.test',userId:'viewer',token:'test-token',deviceId:'browser'},()=>{});
 expect(await host.details!('movie',new AbortController().signal)).toEqual({favorite:true,directors:['Director'],cast:[{id:'a',name:'Actor',role:'Lead',image:undefined,profileUrl:'https://example.test/web/#/details?id=a&serverId=server-id'}]});
 expect(await host.setFavorite!('movie',false)).toBe(false);
 expect(fetcher.mock.calls[1][0]).toBe('https://example.test/Users/viewer/FavoriteItems/movie');
 expect(fetcher.mock.calls[1][1].method).toBe('DELETE');
});

it('does not reserve a details section while cast is absent or empty',()=>{
 expect(renderToStaticMarkup(createElement(Cast,{}))).toBe('');
 expect(renderToStaticMarkup(createElement(Cast,{details:{favorite:false,cast:[]}}))).toBe('');
});
it('keeps actual cast and details errors visible',()=>{
 const cast=renderToStaticMarkup(createElement(Cast,{details:{favorite:false,cast:[{id:'a',name:'Example actor',role:'Lead',profileUrl:'#/details?id=a'}]}}));
 expect(cast).toContain('Example actor');
 expect(cast).toContain('aria-label="Cast"');
 expect(cast).toMatch(/<a href="#\/details\?id=a">.*shorts-cast-photo.*Example actor.*Lead.*<\/a>/);
 const error=renderToStaticMarkup(createElement(Cast,{error:'Unable to load details'}));
 expect(error).toContain('role="status"');
 expect(error).toContain('Unable to load details');
});

it('uses the item response for video info and encodes standalone movie links', async () => {
  const fetcher = vi.fn(async () => Response.json({
    Name: 'Video', Type: 'Movie', OriginalTitle: 'Original', ProductionYear: 2024,
    Genres: ['Comedy'], Studios: [{Name: 'Studio'}], Tags: ['Tag'], Overview: 'Plot',
    CommunityRating: 8.5, OfficialRating: 'PG', Path: '/media/sample.mkv',
    MediaSources: [{Bitrate: 4000000, MediaStreams: [
      {Type: 'Audio', Codec: 'aac'}, {Type: 'Video', Codec: 'hevc', Width: 1920, Height: 1080}
    ]}]
  }));
  vi.stubGlobal('fetch', fetcher);
  const host = createJellyfinHost({server:'https://example.test/base',userId:'viewer',token:'test-token',deviceId:'browser'},()=>{});
  expect(await host.details!('movie', new AbortController().signal)).toMatchObject({
    name: 'Video', type: 'Movie', originalTitle: 'Original', year: 2024, genres: ['Comedy'],
    studios: ['Studio'], tags: ['Tag'], overview: 'Plot', rating: 8.5, certification: 'PG',
    path: '/media/sample.mkv', bitrate: 4000000, codec: 'hevc', width: 1920, height: 1080
  });
  expect(fetcher).toHaveBeenCalledOnce();
  expect(host.videoLink!({id: 'a&b', name:'Name', duration:30})).toEqual({
    href: 'https://example.test/base/web/#/details?id=a%26b', newTab: true
  });
  expect(host.metadataEditor).toBeUndefined();
});

it('renders a native movie link and keeps the standalone destination in a separate tab', () => {
  const video = {id: 'movie', name: 'Movie', duration: 60};
  const host = createJellyfinHost({server:'https://example.test/base',userId:'viewer',token:'test-token',deviceId:'browser'},()=>{});
  const html = renderToStaticMarkup(createElement(MovieLink, {host, video}));
  expect(html).toContain('<a ');
  expect(html).toContain('href="https://example.test/base/web/#/details?id=movie"');
  expect(html).toContain('target="_blank"');
  expect(html).not.toContain('test-token');
});

it('displays item metadata as text and keeps the server directory out of the read-only panel', () => {
  const host = createJellyfinHost({server:'https://example.test',userId:'viewer',token:'test-token',deviceId:'browser'},()=>{});
  const html = renderToStaticMarkup(createElement(VideoInfo, {
    host, video: {id:'movie',name:'Old name',duration:5400},
    details: {name:'New name', path:'/library/movie.mp4', overview:'<b>Story</b>', favorite:false, cast:[], tags:['Day']},
    onClose: vi.fn(), refresh: vi.fn(), exitFullscreen: async () => {}
  }));
  expect(html).toContain('New name');
  expect(html).toContain('1h 30m');
  expect(html).toContain('&lt;b&gt;Story&lt;/b&gt;');
  expect(html).toContain('movie.mp4');
  expect(html).toContain('Day');
  expect(html).not.toMatch(/Old name|\/library|Edit metadata|Studios/);
});
