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

  // ============================================================
  // SOCKET.IO SERVER
  // ============================================================

  const io = new SocketIOServer(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
    pingInterval: 10000,
    pingTimeout: 20000,
  });

  const roomManager = new RoomManager(io);

  // ============================================================
  // API ROUTES
  // ============================================================

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: Date.now(),
    });
  });

  app.get('/healthz', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      timestamp: Date.now(),
    });
  });

  app.get('/api/run-tests', (_req, res) => {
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
        return res.status(400).json({
          error: 'hostName and playerId are required',
        });
      }

      const result = roomManager.createRoom(
        hostName,
        playerId,
        settings
      );

      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({
        error: err?.message || 'Failed to create room',
      });
    }
  });

  // ============================================================
  // SOCKET.IO EVENT HANDLERS
  // ============================================================

  io.on('connection', (socket) => {
    console.log(`[socket] Connected: ${socket.id}`);

    // ==========================================================
    // AUTHENTICATION HELPER
    // ==========================================================
    //
    // The client may send a playerId with an event, but that ID
    // is NEVER trusted by itself.
    //
    // RoomManager maintains the authoritative socket -> player
    // association. Every protected event checks that association.
    // ==========================================================

    const requireAuthenticatedPlayer = (
      roomCode: string,
      claimedPlayerId?: string
    ): string | null => {
      const normalizedRoomCode = roomCode.toUpperCase();

      const authenticatedPlayerId =
        roomManager.getAuthenticatedPlayerId(
          socket.id,
          normalizedRoomCode
        );

      if (!authenticatedPlayerId) {
        socket.emit('game:error', {
          message:
            'Your socket is not authenticated for this room.',
        });

        return null;
      }

      if (
        claimedPlayerId &&
        claimedPlayerId !== authenticatedPlayerId
      ) {
        socket.emit('game:error', {
          message:
            'Player identity does not match this socket.',
        });

        return null;
      }

      return authenticatedPlayerId;
    };

    // ==========================================================
    // ROOM JOIN
    // ==========================================================

    socket.on(
      'room:join',
      (data: {
        roomCode: string;
        playerName: string;
        playerId: string;
      }) => {
        try {
          const normalizedCode =
            data.roomCode.trim().toUpperCase();

          if (!normalizedCode) {
            socket.emit('room:error', {
              message: 'Room code is required.',
            });
            return;
          }

          if (!data.playerName?.trim()) {
            socket.emit('room:error', {
              message: 'Player name is required.',
            });
            return;
          }

          if (!data.playerId?.trim()) {
            socket.emit('room:error', {
              message: 'Player ID is required.',
            });
            return;
          }

          // CRITICAL: Ensure socket joins the Socket.IO room BEFORE
          // authoritative room state is broadcast to that socket/room.
          socket.join(normalizedCode);

          const result = roomManager.joinRoom(
            normalizedCode,
            data.playerName.trim(),
            data.playerId,
            socket.id
          );

          if (!result.success) {
            socket.leave(normalizedCode);
            socket.emit('room:error', {
              message: result.error,
            });
            return;
          }

          socket.emit('room:joined', {
            roomCode: normalizedCode,
            playerId: result.player ? result.player.id : data.playerId,
            player: result.player,
          });

          console.log(
            `[socket] Player ${result.player ? result.player.id : data.playerId} (${data.playerName}) joined room ${normalizedCode}`
          );
        } catch (err: any) {
          console.error('[room:join] Error:', err);

          socket.emit('room:error', {
            message:
              err?.message || 'Failed to join room.',
          });
        }
      }
    );

    // ==========================================================
    // ROOM CREATE
    // ==========================================================

    socket.on(
      'room:create',
      (data: {
        hostName: string;
        playerId: string;
        settings: GameSettings;
      }) => {
        try {
          if (!data.hostName?.trim()) {
            socket.emit('room:error', {
              message: 'Host name is required.',
            });
            return;
          }

          if (!data.playerId?.trim()) {
            socket.emit('room:error', {
              message: 'Player ID is required.',
            });
            return;
          }

          const created = roomManager.createRoom(
            data.hostName.trim(),
            data.playerId,
            data.settings
          );

          // IMPORTANT:
          // Register this socket with the newly-created player
          // before joining the Socket.IO room.
          const joinResult = roomManager.joinRoom(
            created.roomCode,
            data.hostName.trim(),
            data.playerId,
            socket.id
          );

          if (!joinResult.success) {
            socket.emit('room:error', {
              message:
                joinResult.error ||
                'Failed to register host in room.',
            });
            return;
          }

          socket.join(created.roomCode);

          socket.emit('room:created', {
            roomCode: created.roomCode,
          });

          console.log(
            `[socket] Room created: ${created.roomCode} by ${data.playerId}`
          );
        } catch (err: any) {
          console.error('[room:create] Error:', err);

          socket.emit('room:error', {
            message:
              err?.message || 'Failed to create room.',
          });
        }
      }
    );

    // ==========================================================
    // ADD BOT
    // ==========================================================

    socket.on(
      'room:add-bot',
      (data: {
        roomCode: string;
        playerId: string;
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const result = roomManager.addBot(
          data.roomCode,
          playerId
        );

        if (!result.success) {
          socket.emit('room:error', {
            message: result.error,
          });
        }
      }
    );

    // ==========================================================
    // START GAME
    // ==========================================================

    socket.on(
      'room:start',
      (data: {
        roomCode: string;
        playerId: string;
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const result = roomManager.startGame(
          data.roomCode,
          playerId
        );

        if (!result.success) {
          socket.emit('room:error', {
            message: result.error,
          });
        }
      }
    );

    // ==========================================================
    // START NEXT ROUND
    // ==========================================================
    //
    // IMPORTANT:
    // This listener MUST be registered independently.
    //
    // It must NOT be inside room:start.
    // ==========================================================

    const handleStartNextRound = (
      data: {
        roomCode: string;
        playerId: string;
      }
    ) => {
      const playerId =
        requireAuthenticatedPlayer(
          data.roomCode,
          data.playerId
        );

      if (!playerId) {
        return;
      }

      const result = roomManager.startNextRound(
        data.roomCode,
        playerId
      );

      if (!result.success) {
        socket.emit('room:error', {
          message: result.error,
        });
      }
    };

    socket.on(
      'room:start-next-round',
      handleStartNextRound
    );

    socket.on(
      'game:start-next-round',
      handleStartNextRound
    );

    // ==========================================================
    // LEAVE ROOM
    // ==========================================================

    socket.on(
      'room:leave',
      (data: {
        roomCode: string;
        playerId: string;
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const normalizedCode =
          data.roomCode.toUpperCase();

        roomManager.removePlayer(
          normalizedCode,
          playerId
        );

        socket.leave(normalizedCode);

        console.log(
          `[socket] Player ${playerId} left room ${normalizedCode}`
        );
      }
    );

    // ==========================================================
    // DRAW CARD
    // ==========================================================

    socket.on(
      'game:draw',
      (data: {
        roomCode: string;
        playerId: string;
        pile: 'closed' | 'open';
        handCardIds?: string[];
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const result =
          roomManager.playerDrawCard(
            data.roomCode,
            playerId,
            data.pile,
            data.handCardIds
          );

        if (!result.success) {
          socket.emit('game:error', {
            message: result.error,
          });
        }
      }
    );

    // ==========================================================
    // DROP
    // ==========================================================

    socket.on(
      'game:drop',
      (data: {
        roomCode: string;
        playerId: string;
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const result =
          roomManager.playerDrop(
            data.roomCode,
            playerId
          );

        if (!result.success) {
          socket.emit('game:error', {
            message: result.error,
          });
        }
      }
    );

    // ==========================================================
    // RESHUFFLE
    // ==========================================================

    socket.on(
      'game:reshuffle',
      (data: {
        roomCode: string;
        playerId: string;
        selectedCardIds: string[];
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const result =
          roomManager.playerReshuffleRound(
            data.roomCode,
            playerId,
            data.selectedCardIds
          );

        if (!result.success) {
          socket.emit('game:error', {
            message: result.error,
          });
        }
      }
    );

    // ==========================================================
    // DISCARD
    // ==========================================================

    socket.on(
      'game:discard',
      (data: {
        roomCode: string;
        playerId: string;
        cardId: string;
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const result =
          roomManager.playerDiscardCard(
            data.roomCode,
            playerId,
            data.cardId
          );

        if (!result.success) {
          socket.emit('game:error', {
            message: result.error,
          });
        }
      }
    );

    // ==========================================================
    // DECLARE
    // ==========================================================

    socket.on(
      'game:declare',
      (data: {
        roomCode: string;
        playerId: string;
        finishCardId?: string;
        closingCardId?: string;
        customGroups?: string[][];
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const cardId =
          data.closingCardId ||
          data.finishCardId ||
          '';

        const result =
          roomManager.playerDeclare(
            data.roomCode,
            playerId,
            cardId,
            data.customGroups
          );

        if (!result.success) {
          socket.emit('game:error', {
            message: result.error,
          });
        }
      }
    );

    // ==========================================================
    // SUBMIT FINAL HAND
    // ==========================================================

    socket.on(
      'game:submitFinalHand',
      (data: {
        roomCode: string;
        playerId: string;
        canGroup?: boolean;
        groups?: any[];
        ungroupedCardIds?: string[];
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const result =
          roomManager.playerSubmitFinalHand(
            data.roomCode,
            playerId,
            data.canGroup !== false,
            data.groups,
            data.ungroupedCardIds
          );

        if (!result.success) {
          socket.emit('game:error', {
            message: result.error,
          });
        }
      }
    );

    // ==========================================================
    // UPDATE GROUPS
    // ==========================================================

    socket.on(
      'game:updateGroups',
      (data: {
        roomCode: string;
        playerId: string;
        groups: string[][];
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        roomManager.playerUpdateGroups(
          data.roomCode,
          playerId,
          data.groups
        );
      }
    );

    // ==========================================================
    // CHAT
    // ==========================================================

    socket.on(
      'chat:send',
      (data: {
        roomCode: string;
        senderId: string;
        text: string;
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.senderId
          );

        if (!playerId) {
          return;
        }

        roomManager.addChatMessage(
          data.roomCode,
          playerId,
          data.text
        );
      }
    );

    // ==========================================================
    // HIDDEN JOKER REVEAL
    // ==========================================================

    const handleRevealHiddenJoker = (
      data: {
        roomCode: string;
        playerId: string;
        cardIds?: string[];
        rummyCardIds?: string[];
      }
    ) => {
      const playerId =
        requireAuthenticatedPlayer(
          data.roomCode,
          data.playerId
        );

      if (!playerId) {
        return;
      }

      const cardIds =
        data.cardIds ||
        data.rummyCardIds;

      console.log(
        `[server] Hidden Joker reveal request: room=${data.roomCode}, player=${playerId}, cardIds=`,
        cardIds
      );

      // IMPORTANT:
      // revealHiddenJoker() takes:
      //   roomCode
      //   playerId
      //   cardIds
      //
      // Do NOT pass the claimed playerId and authenticated
      // playerId separately.
      const result =
        roomManager.revealHiddenJoker(
          data.roomCode,
          playerId,
          cardIds
        );

      if (!result.success) {
        console.warn(
          `[server] Hidden Joker reveal rejected for ${playerId}: ${result.error}`
        );

        socket.emit(
          'hiddenJoker:revealRejected',
          {
            message: result.error,
          }
        );

        socket.emit('game:error', {
          message: result.error,
        });

        return;
      }

      console.log(
        `[server] Hidden Joker reveal accepted for ${playerId}`
      );

      socket.emit(
        'hiddenJoker:revealAccepted',
        {
          success: true,
          rummyCardIds:
            result.rummyCards?.map(
              (card) => card.id
            ),
        }
      );
    };

    socket.on(
      'hiddenJoker:requestReveal',
      handleRevealHiddenJoker
    );

    socket.on(
      'game:reveal-hidden-joker',
      handleRevealHiddenJoker
    );

    // ==========================================================
    // TURN ORDER CONTINUE
    // ==========================================================

    socket.on(
      'turnOrder:continue',
      (data: {
        roomCode: string;
        playerId: string;
      }) => {
        const playerId =
          requireAuthenticatedPlayer(
            data.roomCode,
            data.playerId
          );

        if (!playerId) {
          return;
        }

        const result =
          roomManager.continueFromTurnOrder(
            data.roomCode,
            playerId
          );

        if (!result.success) {
          socket.emit('room:error', {
            message: result.error,
          });
        }
      }
    );

    // ==========================================================
    // DISCONNECT
    // ==========================================================

    socket.on('disconnect', (reason) => {
      console.log(
        `[socket] Disconnected: ${socket.id} (${reason})`
      );

      roomManager.handleDisconnect(
        socket.id
      );
    });
  });

  // ============================================================
  // VITE
  // ============================================================

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(
      process.cwd(),
      'dist'
    );

    app.use(
      express.static(distPath)
    );

    app.get('*', (_req, res) => {
      res.sendFile(
        path.join(
          distPath,
          'index.html'
        )
      );
    });
  }

  // ============================================================
  // START SERVER
  // ============================================================

  server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
}

startServer();
