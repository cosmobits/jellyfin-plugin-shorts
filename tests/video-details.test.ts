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
 expect(await host.details!('movie',new AbortController().signal)).toEqual({favorite:true,cast:[{id:'a',name:'Actor',role:'Lead',image:undefined,profileUrl:'https://example.test/web/#/details?id=a&serverId=server-id'}]});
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
