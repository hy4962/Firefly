import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { compile } from 'svelte/compiler';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = 4352;
const bundle = await build({
  absWorkingDir: root, entryPoints: ['main.js'], bundle: true, write: false,
  format: 'esm', conditions: ['svelte', 'browser'], minify: true,
  plugins: [{
    name: 'serial',
    setup(builder) {
      builder.onLoad({ filter: /\.svelte$/ }, async ({ path }) => {
        const { js, warnings } = compile(await readFile(path, 'utf8'), { filename: path });
        for (const w of warnings) console.warn(w.filename, w.message, w.frame);
        return { contents: js.code };
      });
    },
  }],
});
const routes = new Map([
  ['/', ['text/html','index.html']], ['/main.js', ['text/javascript']],
  ...['style','phone','comic','night'].map(name=>['/'+name+'.css',['text/css',name+'.css']]), ['/story.json', ['application/json','story.json']],
  ['/me.avif', ['image/avif','../../public/assets/images/avatar.avif']],
  ['/cheng.webp', ['image/webp','../../public/assets/images/kirino.webp']],
  ...['desk','sunset','roofs','cup','cat','orange','winter'].map(name => ['/'+name+'.svg',['image/svg+xml',name+'.svg']]),
]);
createServer(async (req,res) => {
  const route = routes.get(req.url);
  if (req.headers.host !== '127.0.0.1:' + port || req.method !== 'GET' || !route) {
    return res.writeHead(404).end();
  }
  const [type,path] = route;
  try {
    const data = path ? await readFile(root + path) : bundle.outputFiles[0].contents;
    res.writeHead(200, {
      'Content-Type': type+'; charset=utf-8', 'Cache-Control':'no-store',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    }).end(data);
  } catch { res.writeHead(404).end(); }
}).listen(port,'127.0.0.1',()=>console.log('放学后茶会！ http://127.0.0.1:'+port+'/'));
