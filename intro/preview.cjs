// Local film preview. Open the browser only after this version owns a listening socket.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');

const root = fs.realpathSync(path.join(__dirname, '..'));
const previewId = createHash('sha256').update(root).digest('hex');
const host = '127.0.0.1';
const openBrowser = process.argv.includes('--open');
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.gz': 'application/gzip', '.mp4': 'video/mp4', '.pdf': 'application/pdf',
};

const photoDirectory = path.join(root, '实景照片');
const photoPattern = /^\d{4}-\d{2}-\d{2}_雾里见字_漫游拍摄_v(\d+)\.png$/;
const maxPhoto = 32 * 1024 * 1024;
const pngSignature = Buffer.from([137,80,78,71,13,10,26,10]);
let photoQueue = Promise.resolve();

function json(res, code, value) {
  res.writeHead(code, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
  res.end(JSON.stringify(value));
}
function validPNG(bytes) {
  if (bytes.length < 45 || !bytes.subarray(0,8).equals(pngSignature)) return false;
  let offset = 8, sawPixels = false;
  while (offset+12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset), type = bytes.toString('ascii',offset+4,offset+8);
    const next = offset+length+12;
    if (next > bytes.length) return false;
    if (offset === 8) {
      if (type!=='IHDR' || length!==13) return false;
      const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
      if (!w || !h || w>16384 || h>16384 || w*h>67108864) return false;
    }
    if (type==='IDAT' && length) sawPixels=true;
    if (type==='IEND') return sawPixels && !length && next===bytes.length;
    offset=next;
  }
  return false;
}
// A standard tEXt chunk identifies retries of one shutter press, including after restart.
function captureChunk(id) {
  const text = Buffer.from('FogCapture\0'+id, 'ascii');
  const chunk = Buffer.alloc(text.length+12);
  chunk.writeUInt32BE(text.length);
  chunk.write('tEXt',4,'ascii');
  text.copy(chunk,8);
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4,-4)) {
    crc ^= byte;
    for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  chunk.writeUInt32BE((crc^0xffffffff)>>>0,chunk.length-4);
  return chunk;
}
async function storedShot(filename, expected) {
  const f=await fs.promises.open(path.join(photoDirectory,filename),'r');
  try {
    const {size}=await f.stat();
    if (size<expected.length+12) return false;
    const tail=Buffer.alloc(expected.length);
    await f.read(tail,0,tail.length,size-12-tail.length);
    return tail.equals(expected);
  } finally { await f.close(); }
}
async function commitPhoto(bytes,id) {
  await fs.promises.mkdir(photoDirectory,{recursive:true});
  const dirType=await fs.promises.lstat(photoDirectory);
  if (!dirType.isDirectory() || dirType.isSymbolicLink() || await fs.promises.realpath(photoDirectory)!==photoDirectory) {
    throw new Error('Invalid photograph folder');
  }
  const marker=captureChunk(id);
  const temporary=path.join(photoDirectory,'.capture-'+require('node:crypto').randomUUID()+'.tmp');
  let staged=false;
  try {
    for (;;) {
      let high=0;
      for (const entry of await fs.promises.readdir(photoDirectory,{withFileTypes:true})) {
        const match=photoPattern.exec(entry.name);
        if (!match) continue;
        high=Math.max(high,Number(match[1]));
        if (entry.isFile() && await storedShot(entry.name,marker)) return entry.name;
      }
      const date = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const filename=date+'_雾里见字_漫游拍摄_v'+String(high+1).padStart(2,'0')+'.png';
      if (!staged) {
        const handle=await fs.promises.open(temporary,'wx');staged=true;
        try {
          await handle.writeFile(Buffer.concat([bytes.subarray(0,-12),marker,bytes.subarray(-12)]));
          await handle.sync();
        } finally { await handle.close(); }
      }
      try {
        await fs.promises.link(temporary,path.join(photoDirectory,filename));
        return filename;
      } catch(err) {
        if (err.code!=='EEXIST') throw err;
      }
    }
  } finally { if(staged) await fs.promises.unlink(temporary); }
}
async function receivePhoto(req,res) {
  const expectedHost=[host+':'+req.socket.localPort,'localhost:'+req.socket.localPort];
  if (!expectedHost.includes(req.headers.host) || req.headers.origin!=='http://'+req.headers.host ||
      req.socket.remoteAddress!==host) return json(res,403,{error:'origin'});
  const id=req.headers['x-fog-capture'];
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id||'')) return json(res,400,{error:'capture'});
  if (req.headers['content-type']!=='image/png') return json(res,415,{error:'type'});
  if (Number(req.headers['content-length'])>maxPhoto) return json(res,413,{error:'size'});
  let size=0;const chunks=[];
  try {
    for await(const chunk of req) {
      size+=chunk.length;
      if (size>maxPhoto) return json(res,413,{error:'size'});
      chunks.push(chunk);
    }
    const png=Buffer.concat(chunks,size);
    if (!validPNG(png)) return json(res,422,{error:'png'});
    const task=photoQueue.then(()=>commitPhoto(png,id));
    photoQueue=task.catch(()=>{});
    json(res,200,{filename:await task});
  } catch { json(res,500,{error:'save'}); }
}

function respond(req, res) {
  if (req.method==='POST' && req.url==='/__fog_photo__') {
    receivePhoto(req,res);
    return;
  }
  if (!['HEAD', 'GET'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  let route;
  try {
    route = decodeURIComponent(new URL(req.url, 'http://' + host).pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (route === '/__fog_preview__') {
    res.writeHead(200, { 'X-Fog-Preview': previewId, 'Cache-Control': 'no-store' }).end();
    return;
  }
  if (route.endsWith('/')) route += 'index.html';
  const file = path.resolve(root, '.' + route);
  if (!file.startsWith(root + path.sep) || route.split(/[\\/]/).some(s => s.startsWith('.')) || file.includes('\0')) {
    res.writeHead(404).end();
    return;
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404).end();
      return;
    }
    const headers = {
      'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Last-Modified': stat.mtime.toUTCString(),
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
    };
    let status = 200;
    let start = 0;
    let end = stat.size - 1;
    if (req.headers.range) {
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (range && (range[1] || range[2])) {
        start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
        if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
      } else {
        start = stat.size;
      }
      if (start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size }).end();
        return;
      }
      status = 206;
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stat.size;
    }
    headers['Content-Length'] = Math.max(0, end - start + 1);
    res.writeHead(status, headers);
    if (req.method === 'HEAD' || stat.size === 0) {
      res.end();
      return;
    }
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', err => res.destroy(err));
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
}

function isThisVersion(port) {
  return new Promise(resolve => {
    const req = http.get({ host, port, path: '/__fog_preview__', timeout: 1000 }, res => {
      res.resume();
      resolve(res.headers['x-fog-preview'] === previewId);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

function show(port) {
  const url = 'http://' + host + ':' + port + '/';
  console.log(url);
  if (openBrowser) {
    const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true });
    browser.on('error', () => console.log('请在浏览器打开上方地址。'));
    browser.unref();
  }
}

function listen(port) {
  const server = http.createServer(respond);
  server.once('error', async err => {
    if (err.code !== 'EADDRINUSE') throw err;
    if (await isThisVersion(port)) return show(port);
    if (port < 4220) return listen(port + 1);
    throw new Error('本地预览端口 4197 至 4220 均已被占用。');
  });
  server.listen(port, host, () => show(port));
}
listen(4197);
