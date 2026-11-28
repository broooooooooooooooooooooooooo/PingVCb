// Zero-dependency MQTT 3.1.1 over WebSocket (WSS) Cross-Play Transport
// Compatible 100% with both Chrome/ChromeOS (.swbn IWA) and Native Meta Quest VR (.apk TLS MQTT)

const BROKER_WSS = 'wss://broker.emqx.io:8084/mqtt';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function encodeVarInt(len) {
  const bytes = [];
  do {
    let b = len % 128;
    len = Math.floor(len / 128);
    if (len > 0) b |= 0x80;
    bytes.push(b);
  } while (len > 0);
  return bytes;
}

function encodeUtf8String(str) {
  const raw = enc.encode(str);
  const out = new Uint8Array(2 + raw.length);
  out[0] = (raw.length >> 8) & 0xff;
  out[1] = raw.length & 0xff;
  out.set(raw, 2);
  return out;
}

function buildMqttConnect(clientId) {
  const proto = encodeUtf8String('MQTT');
  const cid = encodeUtf8String(clientId);
  const varHeaderLen = proto.length + 1 + 1 + 2; // proto + level(4) + flags(0x02) + keepalive(60)
  const remLen = varHeaderLen + cid.length;
  const remBytes = encodeVarInt(remLen);
  const pkt = new Uint8Array(1 + remBytes.length + remLen);
  let i = 0;
  pkt[i++] = 0x10; // CONNECT
  for (const b of remBytes) pkt[i++] = b;
  pkt.set(proto, i); i += proto.length;
  pkt[i++] = 4;    // MQTT 3.1.1
  pkt[i++] = 0x02; // Clean Session
  pkt[i++] = 0x00;
  pkt[i++] = 60;   // Keep alive 60s
  pkt.set(cid, i);
  return pkt;
}

function buildMqttSubscribe(packetId, topic) {
  const tBytes = encodeUtf8String(topic);
  const remLen = 2 + tBytes.length + 1;
  const remBytes = encodeVarInt(remLen);
  const pkt = new Uint8Array(1 + remBytes.length + remLen);
  let i = 0;
  pkt[i++] = 0x82; // SUBSCRIBE QoS 1 header
  for (const b of remBytes) pkt[i++] = b;
  pkt[i++] = (packetId >> 8) & 0xff;
  pkt[i++] = packetId & 0xff;
  pkt.set(tBytes, i); i += tBytes.length;
  pkt[i++] = 0x00; // QoS 0
  return pkt;
}

function buildMqttPublish(topic, payloadStr) {
  const tBytes = encodeUtf8String(topic);
  const pBytes = enc.encode(payloadStr);
  const remLen = tBytes.length + pBytes.length;
  const remBytes = encodeVarInt(remLen);
  const pkt = new Uint8Array(1 + remBytes.length + remLen);
  let i = 0;
  pkt[i++] = 0x30; // PUBLISH QoS 0
  for (const b of remBytes) pkt[i++] = b;
  pkt.set(tBytes, i); i += tBytes.length;
  pkt.set(pBytes, i);
  return pkt;
}

const MQTT_PINGREQ = new Uint8Array([0xc0, 0x00]);

export class CrossPlayNetwork {
  constructor({ onStatus, onConnected, onDisconnected, onRemotePose, onHostState, onGuestServe, onRematch, onPing }) {
    this.onStatus = onStatus;
    this.onConnected = onConnected;
    this.onDisconnected = onDisconnected;
    this.onRemotePose = onRemotePose;
    this.onHostState = onHostState;
    this.onGuestServe = onGuestServe;
    this.onRematch = onRematch;
    this.onPing = onPing;

    this.ws = null;
    this.role = null; // 'host' | 'guest'
    this.connected = false;
    this.peerReady = false;
    this.roomCode = '';
    this.localPlatform = 'CB';
    this.remotePlatform = 'VR';
    this.rxBuf = new Uint8Array(0);
    this.keepAliveTimer = null;
    this.helloTimer = null;
    this.pingTimer = null;
    this.lastSendTime = 0;
    this.lastStateTime = 0;
    this.packetId = 1;
  }

  disconnect() {
    clearInterval(this.keepAliveTimer);
    clearInterval(this.helloTimer);
    clearInterval(this.pingTimer);
    this.keepAliveTimer = null;
    this.helloTimer = null;
    this.pingTimer = null;
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
    this.connected = false;
    this.peerReady = false;
    this.role = null;
    this.roomCode = '';
    this.rxBuf = new Uint8Array(0);
  }

  hostRoom(localPlatform) {
    this.disconnect();
    this.role = 'host';
    this.localPlatform = localPlatform;
    this.roomCode = generateRoomCode();
    this.onStatus?.(`Conectando sala ${this.roomCode}...`, this.roomCode);
    this._connectBroker();
    return this.roomCode;
  }

  joinRoom(code, localPlatform) {
    this.disconnect();
    this.role = 'guest';
    this.localPlatform = localPlatform;
    this.roomCode = code.trim().toUpperCase();
    this.onStatus?.(`Conectando a sala ${this.roomCode}...`, this.roomCode);
    this._connectBroker();
  }

  _topic(suffix) {
    return `pingvcb/r/${this.roomCode}/${suffix}`;
  }

  _connectBroker() {
    const clientId = `pvcb-${this.role}-${Math.random().toString(36).slice(2, 10)}`;
    const ws = new WebSocket(BROKER_WSS, 'mqtt');
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      ws.send(buildMqttConnect(clientId));
    };

    ws.onmessage = (ev) => {
      const chunk = new Uint8Array(ev.data);
      const merged = new Uint8Array(this.rxBuf.length + chunk.length);
      merged.set(this.rxBuf, 0);
      merged.set(chunk, this.rxBuf.length);
      this.rxBuf = merged;
      this._parsePackets();
    };

    ws.onerror = () => {
      this.onStatus?.('Error conectando al servidor Cross-Play', this.roomCode);
    };

    ws.onclose = () => {
      const wasReady = this.peerReady;
      this.connected = false;
      this.peerReady = false;
      clearInterval(this.keepAliveTimer);
      clearInterval(this.helloTimer);
      clearInterval(this.pingTimer);
      if (wasReady) {
        this.onDisconnected?.();
      }
    };
  }

  _parsePackets() {
    while (this.rxBuf.length >= 2) {
      const type = this.rxBuf[0] >> 4;
      let mult = 1;
      let remLen = 0;
      let idx = 1;
      let complete = false;
      while (idx < this.rxBuf.length) {
        const b = this.rxBuf[idx++];
        remLen += (b & 0x7f) * mult;
        mult *= 128;
        if ((b & 0x80) === 0) {
          complete = true;
          break;
        }
      }
      if (!complete || this.rxBuf.length < idx + remLen) return;

      const body = this.rxBuf.subarray(idx, idx + remLen);
      this.rxBuf = this.rxBuf.subarray(idx + remLen);

      if (type === 2) {
        // CONNACK
        this._onBrokerConnected();
      } else if (type === 3) {
        // PUBLISH
        const tLen = (body[0] << 8) | body[1];
        const topic = dec.decode(body.subarray(2, 2 + tLen));
        const qos = (this.rxBuf[0] >> 1) & 0x03;
        const pStart = 2 + tLen + (qos > 0 ? 2 : 0);
        const payload = dec.decode(body.subarray(pStart));
        this._handleMessage(topic, payload);
      }
    }
  }

  _onBrokerConnected() {
    this.connected = true;
    const subPrefix = `pingvcb/r/${this.roomCode}/#`;
    this.ws.send(buildMqttSubscribe(this.packetId++, subPrefix));

    this.onStatus?.(
      this.role === 'host'
        ? `Sala ${this.roomCode} lista · Esperando rival (Meta Quest o Chromebook)...`
        : `Buscando sala ${this.roomCode}...`,
      this.roomCode
    );

    this.keepAliveTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(MQTT_PINGREQ);
      }
    }, 25000);

    // Send hello heartbeat until peer joins
    const sendHello = () => this._publish('hello', `HELLO|${this.role}|${this.localPlatform}`);
    sendHello();
    this.helloTimer = setInterval(() => {
      if (!this.peerReady) sendHello();
    }, 1200);

    this.pingTimer = setInterval(() => {
      if (this.peerReady) {
        this._publish('ping', `PING|${this.role}|${Math.round(performance.now())}`);
      }
    }, 2500);
  }

  _publish(suffix, payloadStr) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.connected) {
      this.ws.send(buildMqttPublish(this._topic(suffix), payloadStr));
    }
  }

  _handleMessage(topic, payload) {
    const suffix = topic.slice(topic.lastIndexOf('/') + 1);
    const parts = payload.split('|');

    if (suffix === 'hello' && parts[0] === 'HELLO') {
      const fromRole = parts[1];
      const fromPlat = parts[2] || 'VR';
      if (fromRole === this.role) return;

      this.remotePlatform = fromPlat;
      if (!this.peerReady) {
        this.peerReady = true;
        clearInterval(this.helloTimer);
        // Reply once so the other side also marks ready immediately
        this._publish('hello', `HELLO|${this.role}|${this.localPlatform}`);
        this.onConnected?.({
          role: this.role,
          remotePlatform: this.remotePlatform,
          roomCode: this.roomCode
        });
      }
      return;
    }

    if (suffix === 'ping') {
      if (parts[0] === 'PING' && parts[1] !== this.role) {
        this._publish('ping', `PONG|${this.role}|${parts[2]}`);
      } else if (parts[0] === 'PONG' && parts[1] !== this.role) {
        const sent = Number(parts[2]);
        if (!Number.isNaN(sent)) {
          this.onPing?.(Math.max(1, Math.round(performance.now() - sent)));
        }
      }
      return;
    }

    if (suffix === 'h' && this.role === 'guest' && parts[0] === 'H') {
      // H|bx,by,bz,vx,vy,vz,sx,sy,sz|phase|p1,p2,server,rally,winner|px,py,pz,qx,qy,qz,qw,hx,hy,hz|plat
      const b = parts[1].split(',').map(Number);
      const phase = parts[2];
      const sc = parts[3].split(',').map(Number);
      const p = parts[4].split(',').map(Number);

      this.onHostState?.({
        bx: b[0], by: b[1], bz: b[2],
        vx: b[3], vy: b[4], vz: b[5],
        sx: b[6], sy: b[7], sz: b[8],
        phase,
        p1: sc[0], p2: sc[1], server: sc[2], rally: sc[3], winner: sc[4]
      });
      this.onRemotePose?.({
        px: p[0], py: p[1], pz: p[2],
        qx: p[3], qy: p[4], qz: p[5], qw: p[6],
        vx: 0, vy: 0, vz: 0,
        hx: p[7], hy: p[8], hz: p[9]
      });
      return;
    }

    if (suffix === 'g' && this.role === 'host') {
      if (parts[0] === 'P') {
        const p = parts[1].split(',').map(Number);
        this.onRemotePose?.({
          px: p[0], py: p[1], pz: p[2],
          qx: p[3], qy: p[4], qz: p[5], qw: p[6],
          vx: p[7], vy: p[8], vz: p[9],
          hx: p[10], hy: p[11], hz: p[12]
        });
      } else if (parts[0] === 'S') {
        this.onGuestServe?.({ targetX: Number(parts[1]) || 0 });
      } else if (parts[0] === 'R') {
        this.onRematch?.();
      }
    }

    if (suffix === 'r' && parts[0] === 'R' && parts[1] !== this.role) {
      this.onRematch?.();
    }
  }

  sendPose(paddlePos, paddleQuat, paddleVel, headPos) {
    if (!this.peerReady || this.role !== 'guest') return;
    const now = performance.now();
    if (now - this.lastSendTime < 22) return; // ~45Hz
    this.lastSendTime = now;
    const f = (n) => n.toFixed(3);
    const data = [
      f(paddlePos.x), f(paddlePos.y), f(paddlePos.z),
      f(paddleQuat.x), f(paddleQuat.y), f(paddleQuat.z), f(paddleQuat.w),
      f(paddleVel.x), f(paddleVel.y), f(paddleVel.z),
      f(headPos.x), f(headPos.y), f(headPos.z)
    ].join(',');
    this._publish('g', `P|${data}|${this.localPlatform}`);
  }

  sendHostState(physics, hostPaddlePos, hostPaddleQuat, hostHeadPos) {
    if (!this.peerReady || this.role !== 'host') return;
    const now = performance.now();
    if (now - this.lastStateTime < 22) return; // ~45Hz
    this.lastStateTime = now;
    const f = (n) => n.toFixed(3);
    const b = [
      f(physics.ballPos.x), f(physics.ballPos.y), f(physics.ballPos.z),
      f(physics.ballVel.x), f(physics.ballVel.y), f(physics.ballVel.z),
      f(physics.ballSpin.x), f(physics.ballSpin.y), f(physics.ballSpin.z)
    ].join(',');
    const sc = `${physics.scores.p1},${physics.scores.p2},${physics.server},${physics.rally},${physics.winner}`;
    const p = [
      f(hostPaddlePos.x), f(hostPaddlePos.y), f(hostPaddlePos.z),
      f(hostPaddleQuat.x), f(hostPaddleQuat.y), f(hostPaddleQuat.z), f(hostPaddleQuat.w),
      f(hostHeadPos.x), f(hostHeadPos.y), f(hostHeadPos.z)
    ].join(',');
    this._publish('h', `H|${b}|${physics.phase}|${sc}|${p}|${this.localPlatform}`);
  }

  sendGuestServe(targetX = 0) {
    this._publish('g', `S|${targetX.toFixed(3)}`);
  }

  sendRematch() {
    this._publish('r', `R|${this.role}`);
  }
}
