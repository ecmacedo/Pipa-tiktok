const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.use(express.static(__dirname));

let WebcastPushConnection = null;
try {
  ({ WebcastPushConnection } = require('tiktok-live-connector'));
} catch (err) {
  console.error('Aviso ao carregar tiktok-live-connector:', err.message);
}

let activeTikTok = null;
let currentUsername = '';

io.on('connection', (socket) => {
  if (currentUsername) {
    socket.emit('status', { connected: true, username: currentUsername });
  }

  socket.on('connect_tiktok', async (rawUsername) => {
    const username = String(rawUsername || '').replace(/^@/, '').trim();
    if (!username) {
      socket.emit('status', { connected: false, error: 'Digite um @ válido.' });
      return;
    }

    if (!WebcastPushConnection) {
      socket.emit('status', { connected: false, error: 'Conector indisponível no servidor.' });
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
      .catch(() => {
        io.emit('status', {
          connected: false,
          error: 'Não foi possível conectar. Verifique se a live está aberta agora.'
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
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor Pipa Neon rodando na porta ${PORT}`);
});
