#pragma once
#include "math3d.h"
#include <string>
#include <vector>
#include <mutex>
#include <cstdio>
#include <cmath>

namespace TableConst {
    constexpr float WIDTH = 1.525f;
    constexpr float LENGTH = 2.74f;
    constexpr float HEIGHT = 0.76f;
    constexpr float THICKNESS = 0.032f;
    constexpr float NET_HEIGHT = 0.1525f;
    constexpr float NET_OVERHANG = 0.1525f;
    constexpr float BALL_RADIUS = 0.02f;
}

struct PaddleState {
    Vec3 pos{0, TableConst::HEIGHT + 0.25f, TableConst::LENGTH * 0.5f + 0.25f};
    Vec3 prevPos{0, TableConst::HEIGHT + 0.25f, TableConst::LENGTH * 0.5f + 0.25f};
    Vec3 vel{0, 0, 0};
    Quat rot{};
    bool isVR = true;
};

struct GameCallbacks {
    void (*playSound)(int type, float intensity) = nullptr;
    void (*pulseHaptics)(float intensity, float durationSec) = nullptr;
    void (*publishHostState)(const std::string& payload) = nullptr;
};

class PingPongGame {
public:
    Vec3 ballPos{0, TableConst::HEIGHT + 0.24f, TableConst::LENGTH * 0.5f + 0.08f};
    Vec3 ballVel{0, 0, 0};
    Vec3 ballSpin{0, 0, 0};

    std::string phase = "SERVE_WAIT"; // SERVE_WAIT | PLAYING | POINT_PAUSE | GAMEOVER
    int scoreP1 = 0;
    int scoreP2 = 0;
    int server = 1;
    int lastHitter = 0;
    int bouncesP1 = 0;
    int bouncesP2 = 0;
    int rally = 0;
    int winner = 0;
    float speedKmh = 0;
    float netShake = 0;
    float impactLife = 0;
    Vec3 impactPos{0, 0, 0};
    bool impactSmash = false;

    bool isMultiplayer = false;
    bool isHostingRoom = false;
    std::string roomCode = "";
    std::string remotePlatform = "AI";

    PaddleState p1;
    PaddleState p2;
    Vec3 oppHeadPos{0, 1.56f, -(TableConst::LENGTH * 0.5f + 0.55f)};

    // Trail history
    static constexpr int TRAIL_MAX = 14;
    Vec3 trail[TRAIL_MAX];
    int trailCount = 0;

    // Thread-safe remote pose buffer from JNI
    std::mutex netMutex;
    Vec3 remoteTargetPos{0, TableConst::HEIGHT + 0.24f, -(TableConst::LENGTH * 0.5f + 0.24f)};
    Quat remoteTargetRot = Quat::fromAxisAngle({0, 1, 0}, 3.1415926f);
    Vec3 remoteVel{0, 0, 0};
    Vec3 remoteHeadTarget{0, 1.56f, -(TableConst::LENGTH * 0.5f + 0.55f)};
    bool pendingGuestServe = false;
    float pendingGuestServeX = 0;
    bool pendingRematch = false;

    GameCallbacks cb;

    PingPongGame() {
        p2.pos = {0, TableConst::HEIGHT + 0.24f, -(TableConst::LENGTH * 0.5f + 0.24f)};
        p2.rot = Quat::fromAxisAngle({0, 1, 0}, 3.1415926f);
        p2.isVR = false;
        resetMatch(1);
    }

    void resetMatch(int startServer = 1) {
        scoreP1 = 0;
        scoreP2 = 0;
        winner = 0;
        prepareServe(startServer);
    }

    void prepareServe(int srv) {
        server = srv;
        phase = "SERVE_WAIT";
        lastHitter = 0;
        bouncesP1 = 0;
        bouncesP2 = 0;
        rally = 0;
        speedKmh = 0;
        isServeShot = true;
        ballVel = {0, 0, 0};
        ballSpin = {0, 0, 0};
        trailCount = 0;
        float z = (srv == 1) ? (TableConst::LENGTH * 0.5f + 0.08f) : -(TableConst::LENGTH * 0.5f + 0.08f);
        ballPos = {srv == 1 ? -0.12f : 0.12f, TableConst::HEIGHT + 0.24f, z};
    }

    void launchServe(int srv, float targetX) {
        if (phase != "SERVE_WAIT" || server != srv) return;
        float dirZ = (srv == 1) ? -1.0f : 1.0f;
        float startZ = (srv == 1) ? (TableConst::LENGTH * 0.5f + 0.05f) : -(TableConst::LENGTH * 0.5f + 0.05f);
        ballPos = {std::clamp(targetX * 0.4f, -0.45f, 0.45f), TableConst::HEIGHT + 0.28f, startZ};

        float aimX = std::clamp(targetX * 0.6f, -0.5f, 0.5f);
        ballVel = {(aimX - ballPos.x) * 1.1f, -1.2f, dirZ * 3.85f};
        ballSpin = {dirZ * 26.0f, 0.0f, 0.0f};

        phase = "PLAYING";
        lastHitter = srv;
        bouncesP1 = 0;
        bouncesP2 = 0;
        isServeShot = true;
        rally = 1;
        hitCooldownP1 = (srv == 1) ? 0.24f : 0.0f;
        hitCooldownP2 = (srv == 2) ? 0.24f : 0.0f;
        trailCount = 0;

        if (cb.playSound) cb.playSound(1, 0.6f);
        if (srv == 1 && cb.pulseHaptics) cb.pulseHaptics(0.45f, 0.04f);
    }

    void update(float dt, const Vec3& headPos) {
        dt = std::clamp(dt, 0.001f, 0.04f);
        elapsed += dt;
        hitCooldownP1 = std::max(0.0f, hitCooldownP1 - dt);
        hitCooldownP2 = std::max(0.0f, hitCooldownP2 - dt);
        netShake = std::max(0.0f, netShake - dt * 4.5f);
        impactLife = std::max(0.0f, impactLife - dt * 4.0f);

        // Process pending Cross-Play events from JNI
        {
            std::lock_guard<std::mutex> lk(netMutex);
            if (pendingRematch) {
                pendingRematch = false;
                resetMatch(1);
            }
            if (pendingGuestServe && isMultiplayer) {
                pendingGuestServe = false;
                launchServe(2, pendingGuestServeX);
            }
            if (isMultiplayer) {
                p2.prevPos = p2.pos;
                p2.pos = lerp(p2.pos, remoteTargetPos, std::min(1.0f, dt * 20.0f));
                p2.rot = remoteTargetRot;
                p2.vel = remoteVel;
                oppHeadPos = lerp(oppHeadPos, remoteHeadTarget, std::min(1.0f, dt * 10.0f));
            }
        }

        if (!isMultiplayer) {
            updateAI(dt);
        }

        if (phase == "POINT_PAUSE") {
            pauseTimer -= dt;
            if (pauseTimer <= 0.0f) {
                if (winner != 0) {
                    resetMatch(1); // Auto-rematch in VR after brief celebration
                } else {
                    prepareServe(nextServer());
                }
            }
        } else if (phase == "SERVE_WAIT") {
            float z = (server == 1) ? (TableConst::LENGTH * 0.5f + 0.08f) : -(TableConst::LENGTH * 0.5f + 0.08f);
            ballPos.y = TableConst::HEIGHT + 0.24f + std::sin(elapsed * 4.0f) * 0.018f;
            ballPos.z = z;
        } else if (phase == "PLAYING") {
            constexpr int SUB = 8;
            float subDt = dt / SUB;
            for (int i = 0; i < SUB; ++i) {
                subStep(subDt);
                if (phase != "PLAYING") break;
            }
            speedKmh = ballVel.len() * 3.6f;

            // Update trail
            for (int i = std::min(trailCount, TRAIL_MAX - 1); i > 0; --i) {
                trail[i] = trail[i - 1];
            }
            trail[0] = ballPos;
            if (trailCount < TRAIL_MAX) trailCount++;
        }

        // Broadcast Host state to Chromebook Guest at ~45Hz
        if (isMultiplayer && cb.publishHostState) {
            netBroadcastAccum += dt;
            if (netBroadcastAccum >= 0.022f) {
                netBroadcastAccum = 0.0f;
                char buf[384];
                std::snprintf(
                    buf, sizeof(buf),
                    "H|%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f|%s|%d,%d,%d,%d,%d|%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f|VR",
                    ballPos.x, ballPos.y, ballPos.z,
                    ballVel.x, ballVel.y, ballVel.z,
                    ballSpin.x, ballSpin.y, ballSpin.z,
                    phase.c_str(),
                    scoreP1, scoreP2, server, rally, winner,
                    p1.pos.x, p1.pos.y, p1.pos.z,
                    p1.rot.x, p1.rot.y, p1.rot.z, p1.rot.w,
                    headPos.x, headPos.y, headPos.z
                );
                cb.publishHostState(std::string(buf));
            }
        }
    }

private:
    float elapsed = 0;
    float hitCooldownP1 = 0;
    float hitCooldownP2 = 0;
    float pauseTimer = 0;
    float aiServeTimer = 0;
    float netBroadcastAccum = 0;
    bool isServeShot = true;

    void updateAI(float dt) {
        p2.prevPos = p2.pos;
        if (phase == "SERVE_WAIT" && server == 2) {
            aiServeTimer += dt;
            if (aiServeTimer >= 0.95f) {
                aiServeTimer = 0.0f;
                float aim = std::sin(elapsed * 3.7f) * 0.45f;
                launchServe(2, aim);
            }
        } else {
            aiServeTimer = 0.0f;
        }

        float tx = 0.0f;
        float ty = TableConst::HEIGHT + 0.22f;
        float tz = -(TableConst::LENGTH * 0.5f + 0.24f);

        if (phase == "PLAYING" && ballVel.z < -0.2f && ballPos.z < 0.85f) {
            float distZ = std::abs(tz - ballPos.z);
            float tReach = std::min(0.6f, distZ / std::max(1.5f, std::abs(ballVel.z)));
            tx = std::clamp(ballPos.x + ballVel.x * tReach * 0.8f, -TableConst::WIDTH * 0.58f, TableConst::WIDTH * 0.58f);
            ty = std::clamp(ballPos.y - 0.04f, TableConst::HEIGHT + 0.08f, TableConst::HEIGHT + 0.6f);
            if (ballPos.z < -TableConst::LENGTH * 0.28f) {
                tz = std::clamp(ballPos.z - 0.05f, -(TableConst::LENGTH * 0.5f + 0.42f), -(TableConst::LENGTH * 0.5f - 0.08f));
            }
        }

        float rate = std::min(1.0f, 5.2f * dt);
        p2.pos = lerp(p2.pos, {tx, ty, tz}, rate);
        p2.vel = (p2.pos - p2.prevPos) * (1.0f / std::max(0.001f, dt));
        p2.rot = Quat::fromAxisAngle({0, 1, 0}, 3.1415926f);
        oppHeadPos.x = oppHeadPos.x + (p2.pos.x * 0.55f - oppHeadPos.x) * std::min(1.0f, dt * 4.0f);
    }

    void subStep(float dt) {
        float speed = ballVel.len();
        Vec3 drag = ballVel * (-0.14f * speed);
        Vec3 magnus = cross(ballSpin, ballVel) * 0.0024f;
        ballVel.x += (drag.x + magnus.x) * dt;
        ballVel.y += (-9.81f + drag.y + magnus.y) * dt;
        ballVel.z += (drag.z + magnus.z) * dt;
        ballSpin *= (1.0f - 0.35f * dt);

        Vec3 prev = ballPos;
        ballPos += ballVel * dt;

        if (hitCooldownP1 <= 0.0f && checkPaddleHit(1, p1)) hitCooldownP1 = 0.16f;
        if (hitCooldownP2 <= 0.0f && checkPaddleHit(2, p2)) hitCooldownP2 = 0.16f;

        // Net collision
        float netHalfW = TableConst::WIDTH * 0.5f + TableConst::NET_OVERHANG;
        float netTopY = TableConst::HEIGHT + TableConst::NET_HEIGHT + TableConst::BALL_RADIUS;
        if (std::abs(ballPos.x) <= netHalfW && ballPos.y >= TableConst::HEIGHT && ballPos.y <= netTopY &&
            ((prev.z >= 0.0f && ballPos.z < TableConst::BALL_RADIUS) ||
             (prev.z <= 0.0f && ballPos.z > -TableConst::BALL_RADIUS))) {
            if (ballPos.y > netTopY - 0.025f) {
                ballVel.z *= 0.62f;
                ballVel.y = std::max(ballVel.y, 1.35f);
            } else {
                ballVel.z *= -0.25f;
                ballVel.y *= 0.55f;
                ballPos.z = prev.z >= 0.0f ? (TableConst::BALL_RADIUS + 0.002f) : -(TableConst::BALL_RADIUS + 0.002f);
            }
            netShake = 1.2f;
            if (cb.playSound) cb.playSound(3, 0.6f);
        }

        // Table collision
        float tableY = TableConst::HEIGHT + TableConst::BALL_RADIUS;
        if (std::abs(ballPos.x) <= TableConst::WIDTH * 0.5f + 0.012f &&
            std::abs(ballPos.z) <= TableConst::LENGTH * 0.5f + 0.012f &&
            prev.y >= tableY - 0.02f && ballPos.y <= tableY && ballVel.y < 0.0f) {
            ballPos.y = tableY;
            float imp = std::abs(ballVel.y);
            ballVel.y = imp * 0.87f;
            ballVel.z += ballSpin.x * 0.0045f;
            if (cb.playSound) cb.playSound(0, std::min(1.0f, imp / 5.0f));

            if (ballPos.z > 0.0f) {
                bouncesP1++;
                if (lastHitter == 1 && !isServeShot) awardPoint(2);
                else if (bouncesP1 >= 2) awardPoint(2);
            } else {
                bouncesP2++;
                if (lastHitter == 2 && !isServeShot) awardPoint(1);
                else if (bouncesP2 >= 2) awardPoint(1);
            }
        }

        // Floor / Out of bounds
        if (ballPos.y <= TableConst::BALL_RADIUS ||
            std::abs(ballPos.z) > 3.9f || std::abs(ballPos.x) > 3.2f || ballPos.y > 4.2f) {
            if (lastHitter == 1) awardPoint(bouncesP2 >= 1 ? 1 : 2);
            else if (lastHitter == 2) awardPoint(bouncesP1 >= 1 ? 2 : 1);
            else prepareServe(server);
        }
    }

    bool checkPaddleHit(int playerNum, const PaddleState& pad) {
        Vec3 bladeCenter = pad.pos + pad.rot.rotate({0.0f, 0.085f, 0.0f});
        Vec3 localPos = pad.rot.conj().rotate(ballPos - bladeCenter);

        float hitRadius = pad.isVR ? 0.112f : 0.118f;
        float hitDepth = 0.06f;
        if (std::hypot(localPos.x, localPos.y) > hitRadius || std::abs(localPos.z) > hitDepth) {
            return false;
        }

        float targetDirZ = (playerNum == 1) ? -1.0f : 1.0f;
        float swingSpeed = pad.vel.len();
        bool isSmash = swingSpeed > 3.6f;

        Vec3 normal = pad.rot.rotate({0.0f, 0.0f, targetDirZ}).norm();
        if (normal.z * targetDirZ < 0.0f) normal = normal * -1.0f;

        Vec3 outVel;
        if (pad.isVR) {
            Vec3 rel = ballVel - pad.vel;
            float vn = std::min(dot(rel, normal), -1.2f);
            outVel = rel - normal * (1.85f * vn) + pad.vel;
            float minZ = isSmash ? 6.0f : 3.65f;
            if (std::abs(outVel.z) < minZ) outVel.z = targetDirZ * minZ;
            outVel.z = std::clamp(outVel.z, -10.0f, 10.0f);
            outVel.y = std::clamp(outVel.y + 0.65f, 1.35f, 4.2f);
            outVel.x = std::clamp(outVel.x, -2.8f, 2.8f);
        } else {
            float aimX = std::clamp(pad.vel.x * 0.5f - pad.pos.x * 0.45f, -2.2f, 2.2f);
            float fwd = std::clamp(4.4f + swingSpeed * 0.5f, 4.2f, 6.8f);
            float arcY = std::clamp(2.35f - (fwd - 4.2f) * 0.2f, 1.65f, 2.65f);
            outVel = {aimX, arcY, targetDirZ * fwd};
        }

        ballVel = outVel;
        ballSpin = {targetDirZ * (isSmash ? 65.0f : 26.0f), -pad.vel.x * 10.0f, 0.0f};
        ballPos.z += targetDirZ * 0.04f;
        isServeShot = false;
        lastHitter = playerNum;
        bouncesP1 = 0;
        bouncesP2 = 0;
        rally++;

        impactPos = ballPos;
        impactLife = 1.0f;
        impactSmash = isSmash;

        float intensity = std::min(1.0f, outVel.len() / 8.0f);
        if (cb.playSound) cb.playSound(isSmash ? 2 : 1, intensity);
        if (playerNum == 1 && cb.pulseHaptics) {
            cb.pulseHaptics(isSmash ? 1.0f : std::max(0.3f, intensity), isSmash ? 0.075f : 0.04f);
        }
        return true;
    }

    void awardPoint(int scorer) {
        if (phase == "POINT_PAUSE") return;
        if (scorer == 1) scoreP1++;
        else scoreP2++;

        if ((scoreP1 >= 11 || scoreP2 >= 11) && std::abs(scoreP1 - scoreP2) >= 2) {
            winner = (scoreP1 > scoreP2) ? 1 : 2;
        }
        phase = "POINT_PAUSE";
        pauseTimer = (winner != 0) ? 3.0f : 1.35f;
        if (cb.playSound) cb.playSound(scorer == 1 ? 4 : 5, 0.7f);
    }

    int nextServer() const {
        int total = scoreP1 + scoreP2;
        if (scoreP1 >= 10 && scoreP2 >= 10) return (total % 2 == 0) ? 1 : 2;
        return ((total / 2) % 2 == 0) ? 1 : 2;
    }
};
