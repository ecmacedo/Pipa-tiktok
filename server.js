const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 10000;
const SIGN_KEY = (process.env.SIGN_API_KEY || '').trim();

process.on('uncaughtException', (err) => {
  console.error('Erro capturado:', err.message);
});
process.on('unhandledRejection', (err) => {
  console.error('Rejeicao capturada:', err);
});

let connectorMod = null;
try {
  connectorMod = require('tiktok-live-connector');
  if (connectorMod.SignConfig && SIGN_KEY) {
    connectorMod.SignConfig.apiKey = SIGN_KEY;
  }
} catch (e) {
  console.error('Conector TikTok:', e.message);
}

const TikTokConn = connectorMod
  ? (connectorMod.TikTokLiveConnection || connectorMod.WebcastPushConnection)
  : null;

let activeTikTok = null;
let currentUsername = '';
let sseClients = [];

function broadcast(eventName, payload) {
  const msg = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  sseClients.forEach((res) => {
    try { res.write(msg); } catch (e) {}
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
    return;
  }

  if (req.url === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    res.write(`event: status\ndata: ${JSON.stringify({ connected: !!currentUsername, username: currentUsername })}\n\n`);
    sseClients.push(res);
    req.on('close', () => {
      sseClients = sseClients.filter((c) => c !== res);
    });
    return;
  }

  if (req.url.startsWith('/api/connect')) {
    const urlObj = new URL(req.url, `http://${req.headers.host}`);
    const username = String(urlObj.searchParams.get('user') || 'everton.celestino3').replace(/^@/, '').trim();

    if (!username) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ connected: false, error: 'Digite um @ válido.' }));
      return;
    }

    if (!TikTokConn) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ connected: false, error: 'Conector TikTok não instalado no servidor.' }));
      return;
    }

    if (activeTikTok) {
      try { await activeTikTok.disconnect(); } catch (e) {}
      activeTikTok = null;
      currentUsername = '';
    }

    const options = { processInitialData: false, enableExtendedGiftInfo: true };
    if (SIGN_KEY) options.signApiKey = SIGN_KEY;

    const tiktok = new TikTokConn(username, options);
    activeTikTok = tiktok;

    tiktok.on('error', (err) => console.error('TikTok erro:', err));

    tiktok.on('chat', (data) => {
      const u = data.user || data;
      broadcast('tiktok_event', {
        type: 'chat',
        user: u.uniqueId || u.nickname || 'Viewer',
        pic: u.profilePictureUrl || (u.profilePicture && u.profilePicture.url && u.profilePicture.url[0]) || '',
        comment: data.comment || ''
      });
    });

    tiktok.on('like', (data) => {
      const u = data.user || data;
      broadcast('tiktok_event', {
        type: 'like',
        user: u.uniqueId || u.nickname || 'Viewer',
        pic: u.profilePictureUrl || (u.profilePicture && u.profilePicture.url && u.profilePicture.url[0]) || '',
        count: data.likeCount || 1
      });
    });

    tiktok.on('social', (data) => {
      const u = data.user || data;
      const action = String(data.displayType || data.action || '').toLowerCase();
      broadcast('tiktok_event', {
        type: action.includes('share') ? 'share' : 'follow',
        user: u.uniqueId || u.nickname || 'Viewer',
        pic: u.profilePictureUrl || (u.profilePicture && u.profilePicture.url && u.profilePicture.url[0]) || ''
      });
    });

    tiktok.on('gift', (data) => {
      if (data.giftType === 1 && !data.repeatEnd) return;
      const u = data.user || data;
      broadcast('tiktok_event', {
        type: 'gift',
        user: u.uniqueId || u.nickname || 'Viewer',
        pic: u.profilePictureUrl || (u.profilePicture && u.profilePicture.url && u.profilePicture.url[0]) || '',
        giftName: data.giftName || 'Presente',
        diamonds: (data.diamondCount || 1) * (data.repeatCount || 1)
      });
    });

    tiktok.on('streamEnd', () => {
      currentUsername = '';
      broadcast('status', { connected: false, error: 'A live foi encerrada.' });
    });

    try {
      await tiktok.connect();
      currentUsername = username;
      broadcast('status', { connected: true, username });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ connected: true, username }));
    } catch (err) {
      activeTikTok = null;
      currentUsername = '';
      const msg = (err && err.message) ? err.message : 'Abra a live de @' + username + ' primeiro';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ connected: false, error: msg }));
    }
    return;
  }

  const filePath = path.join(__dirname, 'index.html');
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Erro ao carregar index.html');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(content);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('Servidor HTTP + SSE online na porta ' + PORT);
});
