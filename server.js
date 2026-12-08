const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 10000;
const DEFAULT_USER = 'everton.celestino3';
const SIGN_KEY = process.env.SIGN_API_KEY || '';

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

  function startTikTok(rawUsername, targetSocket) {
    const username = String(rawUsername || DEFAULT_USER).replace(/^@/, '').trim();
    if (!TikTokConn) {
      (targetSocket || io).emit('status', { connected: false, error: 'Conector indisponível.' });
      return;
    }

    if (activeTikTok) {
      try { activeTikTok.disconnect(); } catch (e) {}
      activeTikTok = null;
    }

    currentUsername = username;
    const options = {
      processInitialData: false,
      enableExtendedGiftInfo: true
    };
    if (SIGN_KEY) {
      options.signApiKey = SIGN_KEY;
    }

    const tiktok = new TikTokConn(username, options);
    activeTikTok = tiktok;

    tiktok.connect()
      .then(() => {
        console.log('Conectado com sucesso na live de @' + username);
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
      const u = data.user || data;
      io.emit('tiktok_event', {
        type: 'chat',
        user: u.uniqueId || u.nickname || 'Viewer',
        pic: u.profilePictureUrl || (u.profilePicture && u.profilePicture.url && u.profilePicture.url[0]) || '',
        comment: data.comment || ''
      });
    });

    tiktok.on('like', (data) => {
      const u = data.user || data;
      io.emit('tiktok_event', {
        type: 'like',
        user: u.uniqueId || u.nickname || 'Viewer',
        pic: u.profilePictureUrl || (u.profilePicture && u.profilePicture.url && u.profilePicture.url[0]) || '',
        count: data.likeCount || 1
      });
    });

    tiktok.on('social', (data) => {
      const u = data.user || data;
      const action = String(data.displayType || data.action || '').toLowerCase();
      io.emit('tiktok_event', {
        type: action.includes('share') ? 'share' : 'follow',
        user: u.uniqueId || u.nickname || 'Viewer',
        pic: u.profilePictureUrl || (u.profilePicture && u.profilePicture.url && u.profilePicture.url[0]) || ''
      });
    });

    tiktok.on('gift', (data) => {
      if (data.giftType === 1 && !data.repeatEnd) return;
      const u = data.user || data;
      io.emit('tiktok_event', {
        type: 'gift',
        user: u.uniqueId || u.nickname || 'Viewer',
        pic: u.profilePictureUrl || (u.profilePicture && u.profilePicture.url && u.profilePicture.url[0]) || '',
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
