const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 10000;
const SIGN_KEY = (process.env.SIGN_API_KEY || '').trim();

process.on('uncaughtException', (err) => {
  console.error('Erro capturado (servidor mantido vivo):', err.message);
});
process.on('unhandledRejection', (err) => {
  console.error('Rejeicao capturada (servidor mantido vivo):', err);
});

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

const { Server } = require('socket.io');
const io = new Server(server, {
  cors: { origin: '*' },
  transports: ['polling', 'websocket']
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

io.on('connection', (socket) => {
  if (currentUsername) {
    socket.emit('status', { connected: true, username: currentUsername });
  }

  socket.on('connect_tiktok', async (rawUsername) => {
    const username = String(rawUsername || 'everton.celestino3').replace(/^@/, '').trim();
    if (!username) {
      socket.emit('status', { connected: false, error: 'Digite um @ válido.' });
      return;
    }

    if (!TikTokConn) {
      socket.emit('status', { connected: false, error: 'Conector indisponível.' });
      return;
    }

    if (activeTikTok) {
      try { await activeTikTok.disconnect(); } catch (e) {}
      activeTikTok = null;
      currentUsername = '';
    }

    const options = {
      processInitialData: false,
      enableExtendedGiftInfo: true
    };
    if (SIGN_KEY) {
      options.signApiKey = SIGN_KEY;
    }

    const tiktok = new TikTokConn(username, options);
    activeTikTok = tiktok;

    tiktok.on('error', (err) => {
      console.error('Erro interno TikTok:', err);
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
      currentUsername = '';
      io.emit('status', { connected: false, error: 'A live foi encerrada.' });
    });

    try {
      await tiktok.connect();
      currentUsername = username;
      console.log('Conectado na live de @' + username);
      io.emit('status', { connected: true, username });
    } catch (err) {
      activeTikTok = null;
      currentUsername = '';
      const msg = (err && err.message) ? err.message : 'Abra a live de @' + username + ' primeiro';
      console.error('Falha ao conectar:', msg);
      socket.emit('status', {
        connected: false,
        error: 'Não conectou: ' + msg
      });
    }
  });
});
