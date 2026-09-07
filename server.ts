import express from 'express';
import http from 'http';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { RoomManager } from './server/roomManager';
import { runAutomatedTests } from './src/game/tests';
import { GameSettings } from './src/game/types';

async function startServer() {
  const app = express();
  const PORT = 3000;
  const server = http.createServer(app);

  app.use(express.json());

  // Socket.IO Server configuration with CORS support
  const io = new SocketIOServer(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
  });

  const roomManager = new RoomManager(io);

  // API Routes
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: Date.now() });
  });

  app.get('/api/run-tests', (req, res) => {
    const testResults = runAutomatedTests();
    const passedCount = testResults.filter((t) => t.passed).length;
    res.json({
      total: testResults.length,
      passed: passedCount,
      allPassed: passedCount === testResults.length,
      results: testResults,
    });
  });

  app.post('/api/create-room', (req, res) => {
    try {
      const { hostName, playerId, settings } = req.body as {
        hostName: string;
        playerId: string;
        settings: GameSettings;
      };
      if (!hostName || !playerId) {
        return res.status(400).json({ error: 'hostName and playerId are required' });
      }
      const result = roomManager.createRoom(hostName, playerId, settings);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Socket.IO Event Handlers
  io.on('connection', (socket) => {
    socket.on(
      'room:join',
      (data: { roomCode: string; playerName: string; playerId: string }) => {
        const normalizedCode = data.roomCode.toUpperCase();
        socket.join(normalizedCode);
        const result = roomManager.joinRoom(
          normalizedCode,
          data.playerName,
          data.playerId,
          socket.id
        );
        if (!result.success) {
          socket.emit('room:error', { message: result.error });
        }
      }
    );

    socket.on(
      'room:create',
      (data: { hostName: string; playerId: string; settings: GameSettings }) => {
        const created = roomManager.createRoom(
          data.hostName,
          data.playerId,
          data.settings
        );
        socket.join(created.roomCode);
        roomManager.joinRoom(created.roomCode, data.hostName, data.playerId, socket.id);
        socket.emit('room:created', { roomCode: created.roomCode });
      }
    );

    socket.on('room:add-bot', (data: { roomCode: string }) => {
      const result = roomManager.addBot(data.roomCode);
      if (!result.success) {
        socket.emit('room:error', { message: result.error });
      }
    });

    socket.on('room:start', (data: { roomCode: string; playerId: string }) => {
      const result = roomManager.startGame(data.roomCode, data.playerId);
      if (!result.success) {
        socket.emit('room:error', { message: result.error });
      }
    });

    const handleStartNextRound = (data: { roomCode: string; playerId: string }) => {
      const result = roomManager.startNextRound(data.roomCode, data.playerId);
      if (!result.success) {
        socket.emit('room:error', { message: result.error });
        socket.emit('game:error', { message: result.error });
      }
    };

    socket.on('room:start-next-round', handleStartNextRound);
    
    socket.on('game:start-next-round', handleStartNextRound);

    socket.on('room:leave', (data: { roomCode: string; playerId: string }) => {
      roomManager.removePlayer(data.roomCode, data.playerId);
    });

    socket.on(
      'game:draw',
      (data: { roomCode: string; playerId: string; pile: 'closed' | 'open'; handCardIds?: string[] }) => {
        const result = roomManager.playerDrawCard(data.roomCode, data.playerId, data.pile, data.handCardIds);
        if (!result.success) {
          socket.emit('game:error', { message: result.error });
        }
      }
    );

    socket.on(
  'game:drop',
  (data: { roomCode: string; playerId: string }) => {
    const result = roomManager.playerDrop(
      data.roomCode,
      data.playerId
    );

    if (!result.success) {
      socket.emit('game:error', {
        message: result.error,
      });
    }
  }
);

    socket.on(
  'game:reshuffle',
  (data: {
    roomCode: string;
    playerId: string;
    selectedCardIds: string[];
  }) => {
    const result = roomManager.playerReshuffleRound(
      data.roomCode,
      data.playerId,
      data.selectedCardIds
    );

    if (!result.success) {
      socket.emit('game:error', {
        message: result.error,
      });
    }
  }
);

    socket.on(
      'game:discard',
      (data: { roomCode: string; playerId: string; cardId: string }) => {
        const result = roomManager.playerDiscardCard(
          data.roomCode,
          data.playerId,
          data.cardId
        );
        if (!result.success) {
          socket.emit('game:error', { message: result.error });
        }
      }
    );

    socket.on(
      'game:declare',
      (data: {
        roomCode: string;
        playerId: string;
        finishCardId?: string;
        closingCardId?: string;
        customGroups?: string[][];
      }) => {
        const cardId = data.closingCardId || data.finishCardId || '';
        const result = roomManager.playerDeclare(
          data.roomCode,
          data.playerId,
          cardId,
          data.customGroups
        );
        if (!result.success) {
          socket.emit('game:error', { message: result.error });
        }
      }
    );

    socket.on(
      'game:submitFinalHand',
      (data: {
        roomCode: string;
        playerId: string;
        canGroup?: boolean;
        groups?: any[];
        ungroupedCardIds?: string[];
      }) => {
        const result = roomManager.playerSubmitFinalHand(
          data.roomCode,
          data.playerId,
          data.canGroup !== false,
          data.groups,
          data.ungroupedCardIds
        );
        if (!result.success) {
          socket.emit('game:error', { message: result.error });
        }
      }
    );

    socket.on(
      'game:updateGroups',
      (data: { roomCode: string; playerId: string; groups: string[][] }) => {
        roomManager.playerUpdateGroups(data.roomCode, data.playerId, data.groups);
      }
    );

    socket.on('chat:send', (data: { roomCode: string; senderId: string; text: string }) => {
      roomManager.addChatMessage(data.roomCode, data.senderId, data.text);
    });

    const handleRevealHiddenJoker = (data: {
      roomCode: string;
      playerId: string;
      cardIds?: string[];
      rummyCardIds?: string[];
    }) => {
      const cardIds = data.cardIds || data.rummyCardIds;
      console.log(
        `[server] handleRevealHiddenJoker: room=${data.roomCode}, player=${data.playerId}, cardIds=`,
        cardIds
      );
      const result = roomManager.revealHiddenJoker(data.roomCode, data.playerId, cardIds);
      if (!result.success) {
        console.warn(
          `[server] handleRevealHiddenJoker rejected for ${data.playerId}: ${result.error}`
        );
        socket.emit('hiddenJoker:revealRejected', { message: result.error });
        socket.emit('game:error', { message: result.error });
      } else {
        console.log(`[server] handleRevealHiddenJoker succeeded for ${data.playerId}`);
        socket.emit('hiddenJoker:revealAccepted', {
          success: true,
          rummyCardIds: result.rummyCards?.map((c) => c.id),
        });
      }
    };

    socket.on('hiddenJoker:requestReveal', handleRevealHiddenJoker);
    socket.on('game:reveal-hidden-joker', handleRevealHiddenJoker);

    socket.on('turnOrder:continue', (data: { roomCode: string; playerId: string }) => {
      roomManager.continueFromTurnOrder(data.roomCode, data.playerId);
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket.id);
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Rummy Multiplayer server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
