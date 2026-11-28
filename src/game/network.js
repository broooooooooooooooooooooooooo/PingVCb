import { Peer } from 'peerjs';

const ROOM_PREFIX = 'pingvcb-room-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export class CrossPlayNetwork {
  constructor({ onStatus, onConnected, onDisconnected, onRemotePose, onHostState, onGuestHit, onGuestServe, onRematch, onPing }) {
    this.onStatus = onStatus;
    this.onConnected = onConnected;
    this.onDisconnected = onDisconnected;
    this.onRemotePose = onRemotePose;
    this.onHostState = onHostState;
    this.onGuestHit = onGuestHit;
    this.onGuestServe = onGuestServe;
    this.onRematch = onRematch;
    this.onPing = onPing;

    this.peer = null;
    this.conn = null;
    this.role = null; // 'host' | 'guest'
    this.connected = false;
    this.roomCode = '';
    this.localPlatform = 'CB';
    this.remotePlatform = 'CB';
    this.pingTimer = null;
    this.lastSendTime = 0;
  }

  disconnect() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.conn) {
      try { this.conn.close(); } catch {}
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    this.connected = false;
    this.role = null;
    this.roomCode = '';
  }

  hostRoom(localPlatform) {
    this.disconnect();
    this.role = 'host';
    this.localPlatform = localPlatform;
    this.roomCode = generateRoomCode();
    const peerId = ROOM_PREFIX + this.roomCode;

    this.onStatus?.(`Creando sala ${this.roomCode}...`, this.roomCode);

    this.peer = new Peer(peerId, {
      debug: 1,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' }
        ]
      }
    });

    this.peer.on('open', () => {
      this.onStatus?.(`Sala lista · Esperando rival (Chromebook o Meta Quest)...`, this.roomCode);
    });

    this.peer.on('connection', (conn) => {
      if (this.conn) {
        conn.close();
        return;
      }
      this._setupConnection(conn);
    });

    this.peer.on('error', (err) => {
      this.onStatus?.(`Error de red: ${err.type || err.message}`, this.roomCode);
    });

    return this.roomCode;
  }

  joinRoom(code, localPlatform) {
    this.disconnect();
    this.role = 'guest';
    this.localPlatform = localPlatform;
    this.roomCode = code.trim().toUpperCase();
    const targetId = ROOM_PREFIX + this.roomCode;

    this.onStatus?.(`Buscando sala ${this.roomCode}...`, this.roomCode);

    this.peer = new Peer({
      debug: 1,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' }
        ]
      }
    });

    this.peer.on('open', () => {
      this.onStatus?.(`Conectando P2P con sala ${this.roomCode}...`, this.roomCode);
      const conn = this.peer.connect(targetId, { reliable: false });
      this._setupConnection(conn);
    });

    this.peer.on('error', (err) => {
      this.onStatus?.(`No se pudo conectar (${err.type || err.message})`, this.roomCode);
    });
  }

  _setupConnection(conn) {
    this.conn = conn;

    conn.on('open', () => {
      this.connected = true;
      this.send({ type: 'hello', platform: this.localPlatform });

      this.pingTimer = setInterval(() => {
        if (this.connected) {
          this.send({ type: 'ping', t: performance.now() });
        }
      }, 2000);
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      switch (msg.type) {
        case 'hello':
          this.remotePlatform = msg.platform || 'CB';
          this.onConnected?.({
            role: this.role,
            remotePlatform: this.remotePlatform,
            roomCode: this.roomCode
          });
          break;
        case 'pose':
          this.onRemotePose?.(msg);
          break;
        case 'state':
          this.onHostState?.(msg);
          break;
        case 'guestHit':
          this.onGuestHit?.(msg);
          break;
        case 'guestServe':
          this.onGuestServe?.(msg);
          break;
        case 'rematch':
          this.onRematch?.();
          break;
        case 'ping':
          this.send({ type: 'pong', t: msg.t });
          break;
        case 'pong':
          this.onPing?.(Math.round(performance.now() - msg.t));
          break;
      }
    });

    conn.on('close', () => {
      this.connected = false;
      this.onDisconnected?.();
    });

    conn.on('error', () => {
      this.connected = false;
      this.onDisconnected?.();
    });
  }

  send(payload) {
    if (this.conn && this.connected) {
      try {
        this.conn.send(payload);
      } catch {
        // Ignore transient channel errors
      }
    }
  }

  sendPose(paddlePos, paddleQuat, paddleVel, headPos) {
    const now = performance.now();
    if (now - this.lastSendTime < 16) return; // ~60Hz cap
    this.lastSendTime = now;
    this.send({
      type: 'pose',
      px: paddlePos.x, py: paddlePos.y, pz: paddlePos.z,
      qx: paddleQuat.x, qy: paddleQuat.y, qz: paddleQuat.z, qw: paddleQuat.w,
      vx: paddleVel.x, vy: paddleVel.y, vz: paddleVel.z,
      hx: headPos.x, hy: headPos.y, hz: headPos.z
    });
  }

  sendHostState(physics) {
    this.send({
      type: 'state',
      bx: physics.ballPos.x, by: physics.ballPos.y, bz: physics.ballPos.z,
      vx: physics.ballVel.x, vy: physics.ballVel.y, vz: physics.ballVel.z,
      sx: physics.ballSpin.x, sy: physics.ballSpin.y, sz: physics.ballSpin.z,
      phase: physics.phase,
      p1: physics.scores.p1,
      p2: physics.scores.p2,
      server: physics.server,
      rally: physics.rally,
      winner: physics.winner
    });
  }

  sendGuestServe(targetX = 0) {
    this.send({ type: 'guestServe', targetX });
  }

  sendRematch() {
    this.send({ type: 'rematch' });
  }
}
