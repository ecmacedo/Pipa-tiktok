const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 10000;
const DEFAULT_USER = 'everton.celestino3';

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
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
  console.log('Servidor online na porta ' + PORT);
});

try {
  const { Server } = require('socket.io');
  const io = new Server(server, { cors: { origin: '*' } });

  let WebcastPushConnection = null;
  try {
    ({ WebcastPushConnection } = require('tiktok-live-connector'));
  } catch (e) {
    console.error('Conector TikTok:', e.message);
  }

  let activeTikTok = null;
  let currentUsername = '';

  function startTikTok(rawUsername, targetSocket) {
    const username = String(rawUsername || DEFAULT_USER).replace(/^@/, '').trim();
    if (!WebcastPushConnection) {
      (targetSocket || io).emit('status', { connected: false, error: 'Conector indisponível.' });
      return;
    }

    if (activeTikTok) {
      try { activeTikTok.disconnect(); } catch (e) {}
      activeTikTok = null;
    }

    currentUsername = username;
    const tiktok = new WebcastPushConnection(username, {
      processInitialData: false,
      enableExtendedGiftInfo: true
    });
    activeTikTok = tiktok;

    tiktok.connect()
      .then(() => {
        io.emit('status', { connected: true, username });
      })
      .catch((err) => {
        console.error('Erro TikTok:', err);
        io.emit('status', {
          connected: false,
          error: 'Erro: ' + (err && err.message ? err.message : 'Abra a live de @' + username + ' primeiro')
        });
      });

    tiktok.on('chat', (data) => {
      io.emit('tiktok_event', {
        type: 'chat',
        user: data.uniqueId || data.nickname || 'Viewer',
        pic: data.profilePictureUrl || '',
        comment: data.comment || ''
      });
    });

    tiktok.on('like', (data) => {
      io.emit('tiktok_event', {
        type: 'like',
        user: data.uniqueId || data.nickname || 'Viewer',
        pic: data.profilePictureUrl || '',
        count: data.likeCount || 1
      });
    });

    tiktok.on('social', (data) => {
      const action = String(data.displayType || '').toLowerCase();
      io.emit('tiktok_event', {
        type: action.includes('share') ? 'share' : 'follow',
        user: data.uniqueId || data.nickname || 'Viewer',
        pic: data.profilePictureUrl || ''
      });
    });

    tiktok.on('gift', (data) => {
      if (data.giftType === 1 && !data.repeatEnd) return;
      io.emit('tiktok_event', {
        type: 'gift',
        user: data.uniqueId || data.nickname || 'Viewer',
        pic: data.profilePictureUrl || '',
        giftName: data.giftName || 'Presente',
        diamonds: (data.diamondCount || 1) * (data.repeatCount || 1)
      });
    });

    tiktok.on('streamEnd', () => {
      io.emit('status', { connected: false, error: 'A live foi encerrada.' });
    });
  }

  io.on('connection', (socket) => {
    if (currentUsername) {
      socket.emit('status', { connected: true, username: currentUsername });
    } else {
      startTikTok(DEFAULT_USER, socket);
    }

    socket.on('connect_tiktok', (rawUsername) => {
      startTikTok(rawUsername || DEFAULT_USER, socket);
    });
  });
} catch (err) {
  console.error('Erro Socket.IO:', err.message);
}
