const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const { WebcastPushConnection } = require('tiktok-live-connector');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function broadcast(data) {
  const payload = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

let tiktokConnection = null;
let currentUsername = null;

function connectTikTok(username) {
  const cleanUser = username.replace(/^@/, '').trim();
  if (!cleanUser) return;

  if (tiktokConnection) {
    try {
      tiktokConnection.disconnect();
    } catch (e) {}
    tiktokConnection = null;
  }

  currentUsername = cleanUser;
  broadcast({ type: 'status', status: 'connecting', username: cleanUser });

  tiktokConnection = new WebcastPushConnection(cleanUser, {
    processInitialData: false,
    enableExtendedGiftInfo: true,
    enableWebsocketUpgrade: true,
    requestPollingIntervalMs: 1000
  });

  tiktokConnection
    .connect()
    .then((state) => {
      console.log(`Conectado na live de @${cleanUser} (Room: ${state.roomId})`);
      broadcast({ type: 'status', status: 'connected', username: cleanUser });
    })
    .catch((err) => {
      console.error('Erro ao conectar TikTok:', err?.message || err);
      broadcast({
        type: 'status',
        status: 'error',
        message: 'Live nao encontrada ou offline. Verifique o @ e tente novamente.'
      });
    });

  tiktokConnection.on('chat', (data) => {
    broadcast({
      type: 'chat',
      userId: data.userId || data.uniqueId,
      uniqueId: data.uniqueId,
      nickname: data.nickname || data.uniqueId,
      profilePictureUrl: data.profilePictureUrl || '',
      comment: data.comment || ''
    });
  });

  tiktokConnection.on('like', (data) => {
    broadcast({
      type: 'like',
      userId: data.userId || data.uniqueId,
      uniqueId: data.uniqueId,
      nickname: data.nickname || data.uniqueId,
      profilePictureUrl: data.profilePictureUrl || '',
      likeCount: data.likeCount || 1
    });
  });

  tiktokConnection.on('follow', (data) => {
    broadcast({
      type: 'follow',
      userId: data.userId || data.uniqueId,
      uniqueId: data.uniqueId,
      nickname: data.nickname || data.uniqueId,
      profilePictureUrl: data.profilePictureUrl || ''
    });
  });

  tiktokConnection.on('share', (data) => {
    broadcast({
      type: 'share',
      userId: data.userId || data.uniqueId,
      uniqueId: data.uniqueId,
      nickname: data.nickname || data.uniqueId,
      profilePictureUrl: data.profilePictureUrl || ''
    });
  });

  tiktokConnection.on('gift', (data) => {
    if (data.giftType === 1 && !data.repeatEnd) return;
    broadcast({
      type: 'gift',
      userId: data.userId || data.uniqueId,
      uniqueId: data.uniqueId,
      nickname: data.nickname || data.uniqueId,
      profilePictureUrl: data.profilePictureUrl || '',
      giftName: data.giftName || 'Presente',
      diamondCount: (data.diamondCount || 1) * (data.repeatCount || 1),
      repeatCount: data.repeatCount || 1
    });
  });

  tiktokConnection.on('streamEnd', () => {
    broadcast({ type: 'status', status: 'disconnected', message: 'A live foi encerrada.' });
  });
}

wss.on('connection', (ws) => {
  if (currentUsername) {
    ws.send(JSON.stringify({ type: 'status', status: 'ready', username: currentUsername }));
  }

  ws.on('message', (msg) => {
    try {
      const data = JSON.parse(msg.toString());
      if (data.action === 'connect' && data.username) {
        connectTikTok(data.username);
      }
    } catch (e) {}
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Servidor Pipa Neon rodando na porta ${PORT}`);
});
