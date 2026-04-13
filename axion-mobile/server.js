'use strict';

const http = require('http');
const fs   = require('fs');
const path = require('path');

const PORT   = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');

let latestGyroData = { x:0, y:0, flex1:0, flex2:0, flex3:0, flex4:0, flex5:0, ts:0 };

const MIME = {
  '.html':'text/html; charset=utf-8',
  '.css' :'text/css; charset=utf-8',
  '.js'  :'application/javascript; charset=utf-8',
  '.json':'application/json',
  '.png' :'image/png',
  '.jpg' :'image/jpeg',
  '.svg' :'image/svg+xml',
  '.ico' :'image/x-icon',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end',  () => resolve(Buffer.concat(chunks).toString()));
    req.on('error', reject);
  });
}

function serveFile(filePath, res) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') {
        fs.readFile(path.join(PUBLIC,'index.html'), (e2, html) => {
          if (e2) { res.writeHead(404); res.end('Not Found'); return; }
          res.writeHead(200, {'Content-Type': MIME['.html']});
          res.end(html);
        });
        return;
      }
      res.writeHead(500); res.end('Server Error'); return;
    }
    const ext  = path.extname(filePath).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, {'Content-Type': mime, 'Cache-Control':'no-cache'});
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const url = req.url.split('?')[0];

  if (req.method === 'POST' && url === '/gyro') {
    try {
      const d = JSON.parse(await readBody(req));
      if (Array.isArray(d.fingers) && d.fingers.length >= 5) {
        latestGyroData = { x:0, y:0,
          flex1:+d.fingers[0]||0, flex2:+d.fingers[1]||0,
          flex3:+d.fingers[2]||0, flex4:+d.fingers[3]||0,
          flex5:+d.fingers[4]||0, ts:Date.now() };
      } else {
        latestGyroData = { x:+d.x||0, y:+d.y||0,
          flex1:+d.flex1||0, flex2:+d.flex2||0, flex3:+d.flex3||0,
          flex4:+d.flex4||0, flex5:+d.flex5||0, ts:Date.now() };
      }
      res.writeHead(200,{'Content-Type':'application/json'});
      res.end(JSON.stringify({ok:true,received:latestGyroData}));
    } catch(err) {
      res.writeHead(400,{'Content-Type':'application/json'});
      res.end(JSON.stringify({error:err.message}));
    }
    return;
  }

  if (req.method === 'GET' && url === '/gyro-data') {
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify(latestGyroData));
    return;
  }

  let fp = path.join(PUBLIC, url === '/' ? 'index.html' : url);
  if (!fp.startsWith(PUBLIC)) { res.writeHead(403); res.end('Forbidden'); return; }
  if (!path.extname(fp)) fp = path.join(PUBLIC,'index.html');
  serveFile(fp, res);
});

server.listen(PORT, () => {
  console.log('');
  console.log('  ╔═══════════════════════════════════════════╗');
  console.log('  ║  AXION PLATFORM  v2.0                     ║');
  console.log(`  ║  http://localhost:${PORT}                    ║`);
  console.log('  ║  POST /gyro  |  GET /gyro-data            ║');
  console.log('  ║  Zero external dependencies               ║');
  console.log('  ╚═══════════════════════════════════════════╝');
  console.log('');
});

server.on('error', err => {
  if (err.code==='EADDRINUSE') console.error(`Port ${PORT} in use. Try PORT=3001 node server.js`);
  else console.error('Server error:', err.message);
  process.exit(1);
});
