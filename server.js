const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const MAX_ROOMS = Number(process.env.MAX_ROOMS || 100);
const MAX_PLAYERS_PER_ROOM = Number(process.env.MAX_PLAYERS_PER_ROOM || 12);
const PUBLIC_DIR = path.join(__dirname, "public");

const rooms = new Map();
const clients = new Map();

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": process.env.CORS_ORIGIN || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(body);
}

function sendStatic(res, filePath) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon"
  };
  fs.readFile(filePath, (error, data) => {
    if (error) return sendJson(res, 404, { error: "Arquivo não encontrado." });
    res.writeHead(200, {
      "Content-Type": types[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff"
    });
    res.end(data);
  });
}

function serveStudio(urlPath, res) {
  const requested = urlPath === "/studio" || urlPath === "/studio/"
    ? "studio/index.html"
    : urlPath.replace(/^\/+/, "");
  const root = path.resolve(PUBLIC_DIR);
  const target = path.resolve(root, requested);
  if (!target.startsWith(root + path.sep) && target !== root) {
    return sendJson(res, 403, { error: "Caminho inválido." });
  }
  return sendStatic(res, target);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => {
      raw += chunk;
      if (raw.length > 16 * 1024) {
        reject(new Error("Corpo da requisição muito grande."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch { reject(new Error("JSON inválido.")); }
    });
    req.on("error", reject);
  });
}

function publicRoom(room) {
  return {
    id: room.id,
    title: room.title,
    gameId: room.gameId,
    players: room.players.size,
    capacity: room.capacity,
    createdAt: room.createdAt
  };
}

function makeId() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function broadcast(room, payload, except = null) {
  const message = JSON.stringify(payload);
  for (const [ws, info] of clients.entries()) {
    if (info.roomId === room.id && ws !== except && ws.readyState === 1) {
      ws.send(message);
    }
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": process.env.CORS_ORIGIN || "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    return res.end();
  }

  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && (url.pathname === "/studio" || url.pathname.startsWith("/studio/"))) {
    return serveStudio(url.pathname, res);
  }

  if (req.method === "GET" && url.pathname === "/") {
    return sendJson(res, 200, {
      name: "CLOX Core",
      version: "0.1.0",
      studioVersion: "1.0.0",
      status: "online",
      studioPath: "/studio",
      message: "Infraestrutura experimental do CLOX está funcionando."
    });
  }

  if (req.method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, {
      status: "ok",
      uptimeSeconds: Math.floor(process.uptime()),
      rooms: rooms.size,
      connectedPlayers: clients.size
    });
  }

  if (req.method === "GET" && url.pathname === "/api/rooms") {
    return sendJson(res, 200, {
      rooms: [...rooms.values()].map(publicRoom)
    });
  }

  if (req.method === "POST" && url.pathname === "/api/rooms") {
    let body;
    try { body = await readBody(req); }
    catch (error) { return sendJson(res, 400, { error: error.message }); }

    if (rooms.size >= MAX_ROOMS) {
      return sendJson(res, 503, { error: "Limite de salas deste servidor atingido." });
    }

    const title = String(body.title || "Sala CLOX").trim().slice(0, 40);
    const gameId = String(body.gameId || "demo").trim().slice(0, 64);
    const requestedCapacity = Number(body.capacity || MAX_PLAYERS_PER_ROOM);
    const capacity = Math.max(2, Math.min(MAX_PLAYERS_PER_ROOM, Number.isFinite(requestedCapacity) ? requestedCapacity : MAX_PLAYERS_PER_ROOM));
    const id = makeId();

    const room = { id, title, gameId, capacity, createdAt: new Date().toISOString(), players: new Set() };
    rooms.set(id, room);
    return sendJson(res, 201, { room: publicRoom(room), websocketPath: `/ws?room=${id}` });
  }

  if (req.method === "POST" && url.pathname.startsWith("/api/rooms/") && url.pathname.endsWith("/close")) {
    const id = url.pathname.split("/")[3];
    const room = rooms.get(id);
    if (!room) return sendJson(res, 404, { error: "Sala não encontrada." });
    broadcast(room, { type: "room_closed", roomId: id });
    for (const [ws, info] of clients.entries()) {
      if (info.roomId === id) ws.close(1000, "Sala encerrada");
    }
    rooms.delete(id);
    return sendJson(res, 200, { closed: true, roomId: id });
  }

  return sendJson(res, 404, { error: "Rota não encontrada." });
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 8 * 1024,
  perMessageDeflate: false
});

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname !== "/ws") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws, req));
});

wss.on("connection", (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const roomId = String(url.searchParams.get("room") || "").toUpperCase();
  const playerName = String(url.searchParams.get("name") || "Jogador").slice(0, 20);
  const room = rooms.get(roomId);

  if (!room) {
    ws.close(1008, "Sala inexistente.");
    return;
  }
  if (room.players.size >= room.capacity) {
    ws.close(1008, "Sala cheia.");
    return;
  }

  const playerId = makeId();
  room.players.add(playerId);
  clients.set(ws, { roomId, playerId, playerName });
  ws.send(JSON.stringify({
    type: "welcome",
    room: publicRoom(room),
    player: { id: playerId, name: playerName }
  }));
  broadcast(room, {
    type: "player_joined",
    player: { id: playerId, name: playerName },
    players: room.players.size
  }, ws);

  ws.on("message", raw => {
    let message;
    try { message = JSON.parse(raw.toString()); }
    catch { return; }

    const allowedTypes = new Set(["chat", "player_state", "game_event"]);
    if (!message || !allowedTypes.has(message.type)) return;

    broadcast(room, {
      type: message.type,
      from: playerId,
      data: message.data ?? null,
      sentAt: Date.now()
    }, ws);
  });

  ws.on("close", () => {
    const info = clients.get(ws);
    if (!info) return;
    clients.delete(ws);
    const currentRoom = rooms.get(info.roomId);
    if (currentRoom) {
      currentRoom.players.delete(info.playerId);
      broadcast(currentRoom, {
        type: "player_left",
        playerId: info.playerId,
        players: currentRoom.players.size
      });
      if (currentRoom.players.size === 0) rooms.delete(currentRoom.id);
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`CLOX Core 0.1.0 + Studio 1.0 ouvindo em http://${HOST}:${PORT}`);
});
