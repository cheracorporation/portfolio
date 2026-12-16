// Local server with no dependencies: node server.js
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}
const chat = require('./api/chat');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
const root = path.join(__dirname, 'public');

http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/chat') return chat(req, res);
  const file = path.join(root, url === '/' ? 'index.html' : url);
  if (!file.startsWith(root + path.sep) || !types[path.extname(file)]) { res.statusCode = 404; return res.end('Not found'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('Not found'); }
    const etag = `W/"${crypto.createHash('sha1').update(data).digest('base64url')}"`;
    res.setHeader('etag', etag);
    res.setHeader('cache-control', 'no-cache'); // cache, but check for changes
    res.setHeader('vary', 'accept-encoding');
    if (req.headers['if-none-match'] === etag) { res.statusCode = 304; return res.end(); }
    res.setHeader('content-type', types[path.extname(file)]);
    if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      res.setHeader('content-encoding', 'gzip');
      return res.end(zlib.gzipSync(data));
    }
    res.end(data);
  });
}).listen(process.env.PORT || 3000, () => console.log(`http://localhost:${process.env.PORT || 3000}`));
