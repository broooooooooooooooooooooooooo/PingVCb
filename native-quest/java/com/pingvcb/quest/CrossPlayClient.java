package com.pingvcb.quest;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Random;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Pure-Java zero-dependency MQTT 3.1.1 over TLS client for real-time Cross-Play
 * between Native Meta Quest VR (.apk) and Chrome/ChromeOS (.swbn IWA).
 */
public class CrossPlayClient {
    private static final String BROKER_HOST = "broker.emqx.io";
    private static final int BROKER_PORT = 8883;
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public interface Listener {
        void onRoomReady(String roomCode);
        void onPeerConnected(String platform);
        void onPeerDisconnected();
        void onGuestPose(float px, float py, float pz, float qx, float qy, float qz, float qw,
                         float vx, float vy, float vz, float hx, float hy, float hz);
        void onGuestServe(float targetX);
        void onRematch();
    }

    private final Listener listener;
    private volatile boolean running = false;
    private volatile boolean peerConnected = false;
    private String roomCode = "";
    private SSLSocket socket;
    private final BlockingQueue<byte[]> txQueue = new LinkedBlockingQueue<>(64);
    private Thread netThread;

    public CrossPlayClient(Listener listener) {
        this.listener = listener;
    }

    public String startHost() {
        stop();
        Random rng = new Random();
        StringBuilder sb = new StringBuilder(4);
        for (int i = 0; i < 4; i++) {
            sb.append(CODE_CHARS.charAt(rng.nextInt(CODE_CHARS.length())));
        }
        roomCode = sb.toString();
        running = true;
        peerConnected = false;
        txQueue.clear();

        netThread = new Thread(this::runLoop, "PingVCb-CrossPlay");
        netThread.setDaemon(true);
        netThread.start();
        return roomCode;
    }

    public void stop() {
        running = false;
        peerConnected = false;
        txQueue.clear();
        if (socket != null) {
            try { socket.close(); } catch (IOException ignored) {}
            socket = null;
        }
    }

    public void publishHostState(String payload) {
        if (!running || !peerConnected) return;
        enqueuePublish("pingvcb/r/" + roomCode + "/h", payload);
    }

    public void publishRematch() {
        if (!running) return;
        enqueuePublish("pingvcb/r/" + roomCode + "/r", "R|host");
    }

    private void enqueuePublish(String topic, String payload) {
        byte[] pkt = buildPublish(topic, payload);
        if (txQueue.size() > 24) txQueue.poll();
        txQueue.offer(pkt);
    }

    private void runLoop() {
        try {
            SSLSocketFactory factory = (SSLSocketFactory) SSLSocketFactory.getDefault();
            socket = (SSLSocket) factory.createSocket(BROKER_HOST, BROKER_PORT);
            socket.setTcpNoDelay(true);
            socket.startHandshake();

            OutputStream out = socket.getOutputStream();
            DataInputStream in = new DataInputStream(socket.getInputStream());

            String clientId = "pvcb-vr-" + roomCode + "-" + (System.currentTimeMillis() % 10000);
            out.write(buildConnect(clientId));
            out.flush();

            // Writer + keepalive thread
            Thread writer = new Thread(() -> {
                long lastPing = System.currentTimeMillis();
                long lastHello = 0;
                try {
                    while (running && socket != null && !socket.isClosed()) {
                        byte[] pkt = txQueue.poll();
                        if (pkt != null) {
                            out.write(pkt);
                            out.flush();
                        } else {
                            long now = System.currentTimeMillis();
                            if (!peerConnected && now - lastHello > 1400) {
                                lastHello = now;
                                out.write(buildPublish("pingvcb/r/" + roomCode + "/hello", "HELLO|host|VR"));
                                out.flush();
                            }
                            if (now - lastPing > 22000) {
                                lastPing = now;
                                out.write(new byte[]{(byte) 0xC0, 0x00});
                                out.flush();
                            }
                            Thread.sleep(6);
                        }
                    }
                } catch (Exception ignored) {
                }
            }, "PingVCb-CrossPlay-TX");
            writer.setDaemon(true);
            writer.start();

            // Reader loop
            while (running && socket != null && !socket.isClosed()) {
                int header = in.readUnsignedByte();
                int type = (header >> 4) & 0x0F;
                int remLen = readVarInt(in);
                byte[] body = new byte[remLen];
                in.readFully(body);

                if (type == 2) {
                    // CONNACK -> subscribe to room wildcard
                    txQueue.offer(buildSubscribe(1, "pingvcb/r/" + roomCode + "/#"));
                    listener.onRoomReady(roomCode);
                } else if (type == 3 && body.length >= 2) {
                    int tLen = ((body[0] & 0xFF) << 8) | (body[1] & 0xFF);
                    if (2 + tLen <= body.length) {
                        String topic = new String(body, 2, tLen, StandardCharsets.UTF_8);
                        int qos = (header >> 1) & 0x03;
                        int pStart = 2 + tLen + (qos > 0 ? 2 : 0);
                        if (pStart <= body.length) {
                            String payload = new String(body, pStart, body.length - pStart, StandardCharsets.UTF_8);
                            handleMessage(topic, payload);
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            boolean wasPeer = peerConnected;
            peerConnected = false;
            if (wasPeer) listener.onPeerDisconnected();
        }
    }

    private void handleMessage(String topic, String payload) {
        int slash = topic.lastIndexOf('/');
        String suffix = slash >= 0 ? topic.substring(slash + 1) : topic;
        String[] parts = payload.split("\\|");
        if (parts.length == 0) return;

        if ("hello".equals(suffix) && "HELLO".equals(parts[0]) && parts.length >= 3) {
            if ("host".equals(parts[1])) return;
            String plat = parts[2];
            if (!peerConnected) {
                peerConnected = true;
                enqueuePublish("pingvcb/r/" + roomCode + "/hello", "HELLO|host|VR");
                listener.onPeerConnected(plat);
            }
        } else if ("ping".equals(suffix) && parts.length >= 3) {
            if ("PING".equals(parts[0]) && !"host".equals(parts[1])) {
                enqueuePublish("pingvcb/r/" + roomCode + "/ping", "PONG|host|" + parts[2]);
            }
        } else if ("g".equals(suffix)) {
            if ("P".equals(parts[0]) && parts.length >= 2) {
                String[] f = parts[1].split(",");
                if (f.length >= 13) {
                    try {
                        listener.onGuestPose(
                            Float.parseFloat(f[0]), Float.parseFloat(f[1]), Float.parseFloat(f[2]),
                            Float.parseFloat(f[3]), Float.parseFloat(f[4]), Float.parseFloat(f[5]), Float.parseFloat(f[6]),
                            Float.parseFloat(f[7]), Float.parseFloat(f[8]), Float.parseFloat(f[9]),
                            Float.parseFloat(f[10]), Float.parseFloat(f[11]), Float.parseFloat(f[12])
                        );
                    } catch (NumberFormatException ignored) {}
                }
            } else if ("S".equals(parts[0]) && parts.length >= 2) {
                try {
                    listener.onGuestServe(Float.parseFloat(parts[1]));
                } catch (NumberFormatException ignored) {}
            } else if ("R".equals(parts[0])) {
                listener.onRematch();
            }
        } else if ("r".equals(suffix) && "R".equals(parts[0]) && parts.length >= 2 && !"host".equals(parts[1])) {
            listener.onRematch();
        }
    }

    private static int readVarInt(DataInputStream in) throws IOException {
        int mult = 1, val = 0;
        while (true) {
            int b = in.readUnsignedByte();
            val += (b & 0x7F) * mult;
            if ((b & 0x80) == 0) break;
            mult *= 128;
        }
        return val;
    }

    private static void writeVarInt(ByteArrayOutputStream out, int len) {
        do {
            int b = len % 128;
            len /= 128;
            if (len > 0) b |= 0x80;
            out.write(b);
        } while (len > 0);
    }

    private static void writeUtf8(ByteArrayOutputStream out, String s) {
        byte[] raw = s.getBytes(StandardCharsets.UTF_8);
        out.write((raw.length >> 8) & 0xFF);
        out.write(raw.length & 0xFF);
        out.write(raw, 0, raw.length);
    }

    private static byte[] buildConnect(String clientId) {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        writeUtf8(body, "MQTT");
        body.write(4);    // MQTT 3.1.1
        body.write(0x02); // Clean Session
        body.write(0x00);
        body.write(60);   // Keep alive 60s
        writeUtf8(body, clientId);
        byte[] b = body.toByteArray();
        ByteArrayOutputStream pkt = new ByteArrayOutputStream();
        pkt.write(0x10);
        writeVarInt(pkt, b.length);
        pkt.write(b, 0, b.length);
        return pkt.toByteArray();
    }

    private static byte[] buildSubscribe(int packetId, String topic) {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.write((packetId >> 8) & 0xFF);
        body.write(packetId & 0xFF);
        writeUtf8(body, topic);
        body.write(0x00); // QoS 0
        byte[] b = body.toByteArray();
        ByteArrayOutputStream pkt = new ByteArrayOutputStream();
        pkt.write(0x82);
        writeVarInt(pkt, b.length);
        pkt.write(b, 0, b.length);
        return pkt.toByteArray();
    }

    private static byte[] buildPublish(String topic, String payload) {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        writeUtf8(body, topic);
        byte[] p = payload.getBytes(StandardCharsets.UTF_8);
        body.write(p, 0, p.length);
        byte[] b = body.toByteArray();
        ByteArrayOutputStream pkt = new ByteArrayOutputStream();
        pkt.write(0x30);
        writeVarInt(pkt, b.length);
        pkt.write(b, 0, b.length);
        return pkt.toByteArray();
    }
}
