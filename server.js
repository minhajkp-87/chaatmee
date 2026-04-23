const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

let waitingUser = null;
const activeMatches = new Map(); // socket.id -> partner's socket.id

function handleLeave(socket) {
  if (waitingUser === socket) {
    waitingUser = null;
    return;
  }
  const partnerId = activeMatches.get(socket.id);
  if (partnerId) {
    activeMatches.delete(socket.id);
    activeMatches.delete(partnerId);
    
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) {
      partnerSocket.emit('partner_left');
    }
  }
}

function joinQueue(socket) {
  if (activeMatches.has(socket.id) || waitingUser === socket) {
    return;
  }
  if (waitingUser) {
    const partner = waitingUser;
    waitingUser = null;

    activeMatches.set(socket.id, partner.id);
    activeMatches.set(partner.id, socket.id);

    socket.emit('matched', { initiator: true });
    partner.emit('matched', { initiator: false });
  } else {
    waitingUser = socket;
  }
}

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('join_queue', () => {
    joinQueue(socket);
  });

  socket.on('leave_chat', () => {
    handleLeave(socket);
  });

  socket.on('next', () => {
    handleLeave(socket);
    joinQueue(socket);
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    handleLeave(socket);
  });

  // WebRTC Signaling
  socket.on('offer', (data) => {
    const partnerId = activeMatches.get(socket.id);
    if (partnerId) io.to(partnerId).emit('offer', data);
  });

  socket.on('answer', (data) => {
    const partnerId = activeMatches.get(socket.id);
    if (partnerId) io.to(partnerId).emit('answer', data);
  });

  socket.on('ice_candidate', (data) => {
    const partnerId = activeMatches.get(socket.id);
    if (partnerId) io.to(partnerId).emit('ice_candidate', data);
  });

  // Chat Messaging
  socket.on('send_message', (message) => {
    const partnerId = activeMatches.get(socket.id);
    if (partnerId) io.to(partnerId).emit('receive_message', message);
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
