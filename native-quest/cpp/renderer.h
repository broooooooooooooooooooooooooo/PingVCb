#pragma once
#include <GLES3/gl31.h>
#include <vector>
#include <string>
#include <cmath>
#include <cstring>
#include <cstdio>
#include "math3d.h"
#include "game.h"

struct Mesh {
    GLuint vao = 0;
    GLuint vbo = 0;
    GLuint ibo = 0;
    GLsizei indexCount = 0;
};

struct Vertex {
    float px, py, pz;
    float nx, ny, nz;
};

class VRRenderer {
public:
    bool init() {
        if (!compileShaders()) return false;
        buildMeshes();
        initJumbotronTexture();
        return true;
    }

    void renderEye(const Mat4& view, const Mat4& proj, const Vec3& eyePos, const PingPongGame& game) {
        glEnable(GL_DEPTH_TEST);
        glEnable(GL_CULL_FACE);
        glCullFace(GL_BACK);
        glEnable(GL_BLEND);
        glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);

        glClearColor(0.024f, 0.043f, 0.095f, 1.0f);
        glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

        glUseProgram(litProg);
        glUniformMatrix4fv(uView, 1, GL_FALSE, view.m);
        glUniformMatrix4fv(uProj, 1, GL_FALSE, proj.m);
        glUniform3f(uEyePos, eyePos.x, eyePos.y, eyePos.z);

        // 1. Arena floor & glowing court lines
        drawBox({0, -0.02f, 0}, {}, {16.0f, 0.04f, 20.0f}, {0.07f, 0.10f, 0.17f}, 1.0f, 0.0f);
        drawBox({-3.2f, 0.004f, 0}, {}, {0.04f, 0.004f, 9.2f}, {0.13f, 0.90f, 1.0f}, 0.6f, 0.8f);
        drawBox({ 3.2f, 0.004f, 0}, {}, {0.04f, 0.004f, 9.2f}, {0.13f, 0.90f, 1.0f}, 0.6f, 0.8f);
        drawBox({0, 0.004f, -4.6f}, {}, {6.4f, 0.004f, 0.04f}, {0.13f, 0.90f, 1.0f}, 0.6f, 0.8f);
        drawBox({0, 0.004f,  4.6f}, {}, {6.4f, 0.004f, 0.04f}, {0.13f, 0.90f, 1.0f}, 0.6f, 0.8f);

        // Surround barriers with cyan & crimson LED strips
        drawBarrier({0, 0.41f, -4.9f}, {7.2f, 0.82f, 0.12f});
        drawBarrier({0, 0.41f,  4.9f}, {7.2f, 0.82f, 0.12f});
        drawBarrier({-3.6f, 0.41f, 0}, {0.12f, 0.82f, 9.8f});
        drawBarrier({ 3.6f, 0.41f, 0}, {0.12f, 0.82f, 9.8f});

        // Stadium architectural pillars + vertical LED strips
        const float pZs[4] = {-5.0f, -1.7f, 1.7f, 5.0f};
        for (float sx : {-1.0f, 1.0f}) {
            for (float pz : pZs) {
                drawBox({sx * 4.7f, 2.8f, pz}, {}, {0.34f, 5.6f, 0.34f}, {0.06f, 0.09f, 0.16f}, 1.0f, 0.0f);
                Vec3 ledCol = (pz < 0) ? Vec3{0.13f, 0.90f, 1.0f} : Vec3{1.0f, 0.18f, 0.33f};
                drawBox({sx * 4.5f, 2.6f, pz}, {}, {0.05f, 4.6f, 0.05f}, ledCol, 1.0f, 1.0f);
            }
        }

        // Overhead lighting truss & glowing LED fixtures
        for (float lz : {-1.4f, 1.4f}) {
            drawBox({0, 4.2f, lz}, {}, {4.8f, 0.12f, 0.16f}, {0.12f, 0.16f, 0.24f}, 1.0f, 0.0f);
            for (float lx : {-1.2f, 0.0f, 1.2f}) {
                drawBox({lx, 4.1f, lz}, {}, {0.68f, 0.05f, 0.26f}, {0.92f, 0.97f, 1.0f}, 1.0f, 1.0f);
            }
        }

        // 2. Crafted ITTF Pro Ping Pong Table
        drawTable(game.netShake);

        // 3. Opponent 3D Cyber-VR Avatar
        drawOpponentAvatar(game.oppHeadPos, game.isMultiplayer);

        // 4. Pro 3D Paddles (Player 1 VR + Opponent P2)
        drawPaddle(game.p1.pos, game.p1.rot, {0.13f, 0.90f, 1.0f});
        drawPaddle(game.p2.pos, game.p2.rot, {1.0f, 0.18f, 0.33f});

        // 5. 3-Star Competition Ball, Contact Shadow & Velocity Trail
        bool overTable = std::abs(game.ballPos.x) <= TableConst::WIDTH * 0.5f &&
                         std::abs(game.ballPos.z) <= TableConst::LENGTH * 0.5f;
        float shY = overTable ? (TableConst::HEIGHT + 0.002f) : 0.004f;
        float hAbove = std::max(0.0f, game.ballPos.y - shY);
        float shScale = std::clamp(0.026f - hAbove * 0.012f, 0.008f, 0.026f);
        drawCyl({game.ballPos.x, shY, game.ballPos.z}, {}, {shScale, 0.001f, shScale}, {0, 0, 0}, 0.42f, 0.0f);

        // Trail dots
        bool isSmash = game.ballVel.len() > 7.0f;
        Vec3 trailCol = isSmash ? Vec3{1.0f, 0.18f, 0.33f} : Vec3{0.13f, 0.90f, 1.0f};
        for (int i = 1; i < game.trailCount; ++i) {
            float t = 1.0f - (float)i / PingPongGame::TRAIL_MAX;
            float r = TableConst::BALL_RADIUS * 0.68f * t;
            drawSphere(game.trail[i], r, trailCol, t * 0.42f, 0.9f);
        }

        // Main 3-star ball
        drawSphere(game.ballPos, TableConst::BALL_RADIUS, {0.98f, 0.99f, 1.0f}, 1.0f, 0.15f);

        // Impact burst ring
        if (game.impactLife > 0.01f) {
            float r = 0.02f + (1.0f - game.impactLife) * 0.09f;
            Vec3 ic = game.impactSmash ? Vec3{1.0f, 0.18f, 0.33f} : Vec3{0.13f, 0.90f, 1.0f};
            drawSphere(game.impactPos, r, ic, game.impactLife * 0.45f, 1.0f);
        }

        // 6. Live 3D Jumbotron Scoreboard
        drawJumbotron(view, proj, game);
    }

private:
    GLuint litProg = 0, texProg = 0;
    GLint uModel = -1, uView = -1, uProj = -1, uColor = -1, uAlpha = -1, uEmissive = -1, uEyePos = -1;
    GLint tuModel = -1, tuView = -1, tuProj = -1, tuTex = -1;
    Mesh boxMesh, cylMesh, sphereMesh, quadMesh;
    GLuint jumboTex = 0;
    std::string lastJumboKey;
    std::vector<uint8_t> jumboPixels;
    static constexpr int JW = 512, JH = 192;

    void drawBarrier(const Vec3& pos, const Vec3& size) {
        drawBox(pos, {}, size, {0.05f, 0.09f, 0.19f}, 1.0f, 0.0f);
        drawBox({pos.x, pos.y + size.y * 0.5f, pos.z}, {}, {size.x + 0.004f, 0.03f, size.z + 0.004f}, {0.13f, 0.90f, 1.0f}, 1.0f, 1.0f);
        drawBox({pos.x, pos.y - size.y * 0.48f, pos.z}, {}, {size.x + 0.004f, 0.03f, size.z + 0.004f}, {1.0f, 0.18f, 0.33f}, 1.0f, 1.0f);
    }

    void drawTable(float netShake) {
        const float W = TableConst::WIDTH;
        const float L = TableConst::LENGTH;
        const float H = TableConst::HEIGHT;
        const float T = TableConst::THICKNESS;

        // Tournament Navy Tabletop
        drawBox({0, H - T * 0.5f, 0}, {}, {W, T, L}, {0.05f, 0.20f, 0.44f}, 1.0f, 0.02f);

        // Crisp ITTF White Perimeter & Center Service Lines
        const float ly = H + 0.0012f;
        drawBox({-W * 0.5f + 0.015f, ly, 0}, {}, {0.02f, 0.002f, L - 0.01f}, {0.95f, 0.97f, 1.0f}, 1.0f, 0.25f);
        drawBox({ W * 0.5f - 0.015f, ly, 0}, {}, {0.02f, 0.002f, L - 0.01f}, {0.95f, 0.97f, 1.0f}, 1.0f, 0.25f);
        drawBox({0, ly, -L * 0.5f + 0.015f}, {}, {W - 0.01f, 0.002f, 0.02f}, {0.95f, 0.97f, 1.0f}, 1.0f, 0.25f);
        drawBox({0, ly,  L * 0.5f - 0.015f}, {}, {W - 0.01f, 0.002f, 0.02f}, {0.95f, 0.97f, 1.0f}, 1.0f, 0.25f);
        drawBox({0, ly, 0}, {}, {0.008f, 0.002f, L - 0.04f}, {0.95f, 0.97f, 1.0f}, 0.92f, 0.25f);

        // Brushed Aluminum Bezel Rails
        Vec3 alu{0.78f, 0.84f, 0.91f};
        for (float sx : {-1.0f, 1.0f}) {
            drawBox({sx * (W * 0.5f + 0.005f), H - T * 0.5f, 0}, {}, {0.01f, T + 0.004f, L + 0.02f}, alu, 1.0f, 0.05f);
        }
        for (float sz : {-1.0f, 1.0f}) {
            drawBox({0, H - T * 0.5f, sz * (L * 0.5f + 0.005f)}, {}, {W + 0.02f, T + 0.004f, 0.01f}, alu, 1.0f, 0.05f);
        }

        // Branded Dark Side Aprons + Cyan Underglow Strips
        float apH = 0.075f;
        for (float sx : {-1.0f, 1.0f}) {
            drawBox({sx * (W * 0.5f - 0.035f), H - T - apH * 0.5f, 0}, {}, {0.02f, apH, L - 0.08f}, {0.05f, 0.07f, 0.14f}, 1.0f, 0.0f);
            drawBox({sx * (W * 0.5f - 0.045f), H - T - apH - 0.006f, 0}, {}, {0.01f, 0.01f, L - 0.3f}, {0.13f, 0.90f, 1.0f}, 1.0f, 1.0f);
        }

        // Articulated Heavy-Duty Steel Legs, Cross-Braces, Central Carriage & 4 Caster Wheels
        Vec3 steel{0.12f, 0.15f, 0.22f};
        Vec3 rubber{0.07f, 0.08f, 0.10f};
        float legH = H - T - apH;
        for (float sx : {-1.0f, 1.0f}) {
            for (float sz : {-1.0f, 1.0f}) {
                drawBox({sx * W * 0.42f, legH * 0.5f + 0.02f, sz * L * 0.36f}, {}, {0.05f, legH, 0.05f}, steel, 1.0f, 0.0f);
                drawCyl({sx * W * 0.42f, 0.012f, sz * L * 0.36f}, {}, {0.038f, 0.024f, 0.038f}, rubber, 1.0f, 0.0f);
            }
            // Central folding post + 2 wheels per side
            drawBox({sx * W * 0.32f, (legH + 0.12f) * 0.5f, 0}, {}, {0.045f, legH - 0.12f, 0.055f}, steel, 1.0f, 0.0f);
            for (float wz : {-0.14f, 0.14f}) {
                drawCyl({sx * W * 0.32f, 0.048f, wz}, Quat::fromAxisAngle({0, 0, 1}, 1.5708f), {0.048f, 0.026f, 0.048f}, rubber, 1.0f, 0.0f);
            }
        }
        for (float sz : {-1.0f, 1.0f}) {
            drawBox({0, 0.22f, sz * L * 0.36f}, {}, {W * 0.84f, 0.04f, 0.04f}, steel, 1.0f, 0.0f);
        }
        drawBox({0, 0.14f, 0}, {}, {W * 0.72f, 0.06f, 0.24f}, steel, 1.0f, 0.0f);

        // Net Assembly: C-Clamps, Steel Posts, White Cotton Top Tape & Translucent Woven Net
        float netSpan = W + TableConst::NET_OVERHANG * 2.0f;
        for (float sx : {-1.0f, 1.0f}) {
            float postX = sx * (W * 0.5f + TableConst::NET_OVERHANG);
            drawBox({sx * (W * 0.5f + 0.02f), H - 0.025f, 0}, {}, {0.09f, 0.07f, 0.045f}, steel, 1.0f, 0.0f);
            drawBox({sx * (W * 0.5f + TableConst::NET_OVERHANG * 0.5f), H + 0.008f, 0}, {}, {TableConst::NET_OVERHANG, 0.02f, 0.024f}, steel, 1.0f, 0.0f);
            drawCyl({postX, H + TableConst::NET_HEIGHT * 0.5f + 0.006f, 0}, {}, {0.012f, TableConst::NET_HEIGHT + 0.014f, 0.012f}, alu, 1.0f, 0.05f);
        }
        float zOff = (netShake > 0.01f) ? (std::sin(netShake * 35.0f) * 0.01f * netShake) : 0.0f;
        // White top tape
        drawBox({0, H + TableConst::NET_HEIGHT - 0.008f, zOff}, {}, {netSpan, 0.018f, 0.006f}, {0.96f, 0.98f, 1.0f}, 1.0f, 0.2f);
        // Translucent net body
        drawBox({0, H + TableConst::NET_HEIGHT * 0.45f, zOff}, {}, {netSpan, TableConst::NET_HEIGHT * 0.88f, 0.004f}, {0.72f, 0.84f, 0.96f}, 0.42f, 0.08f);
    }

    void drawPaddle(const Vec3& pos, const Quat& rot, const Vec3& accent) {
        auto X = [&](const Vec3& local) { return pos + rot.rotate(local); };

        // 5-Ply Laminated Wood Blade Core (elliptical sculpted disc)
        Quat faceRot = rot * Quat::fromAxisAngle({1, 0, 0}, 1.5708f);
        drawCyl(X({0, 0.085f, 0}), faceRot, {0.076f, 0.008f, 0.082f}, {0.83f, 0.64f, 0.42f}, 1.0f, 0.0f);

        // Crimson Red Forehand Rubber (-Z) & Jet Black Backhand Rubber (+Z)
        drawCyl(X({0, 0.085f, -0.0048f}), faceRot, {0.074f, 0.002f, 0.080f}, {0.82f, 0.11f, 0.21f}, 1.0f, 0.04f);
        drawCyl(X({0, 0.085f,  0.0048f}), faceRot, {0.074f, 0.002f, 0.080f}, {0.11f, 0.13f, 0.18f}, 1.0f, 0.02f);

        // Sculpted Flared Handle (wood + carbon stripe + chrome butt-cap + glowing collar)
        drawCyl(X({0, -0.045f, 0}), rot, {0.015f, 0.105f, 0.011f}, {0.72f, 0.50f, 0.30f}, 1.0f, 0.0f);
        drawBox(X({0, -0.045f, 0}), rot, {0.008f, 0.102f, 0.023f}, {0.09f, 0.12f, 0.18f}, 1.0f, 0.0f);
        drawCyl(X({0, -0.098f, 0}), rot, {0.016f, 0.008f, 0.012f}, {0.84f, 0.89f, 0.95f}, 1.0f, 0.1f);
        drawCyl(X({0, 0.004f, 0}), rot, {0.016f, 0.006f, 0.012f}, accent, 1.0f, 0.9f);
    }

    void drawOpponentAvatar(const Vec3& headPos, bool isMP) {
        Vec3 glow = isMP ? Vec3{0.0f, 1.0f, 0.76f} : Vec3{1.0f, 0.18f, 0.33f};
        // Cranium
        drawSphere(headPos, 0.11f, {0.08f, 0.11f, 0.18f}, 1.0f, 0.02f);
        // Meta Quest 3-style visor shell
        drawBox(headPos + Vec3{0, 0.01f, 0.09f}, {}, {0.19f, 0.095f, 0.08f}, {0.90f, 0.93f, 0.98f}, 1.0f, 0.05f);
        drawBox(headPos + Vec3{0, 0.01f, 0.132f}, {}, {0.174f, 0.08f, 0.01f}, {0.06f, 0.09f, 0.15f}, 1.0f, 0.0f);
        // Glowing visor LED bar
        drawBox(headPos + Vec3{0, 0.054f, 0.134f}, {}, {0.16f, 0.01f, 0.01f}, glow, 1.0f, 1.0f);
        // Floating torso + neon collar ring
        drawCyl(headPos + Vec3{0, -0.34f, -0.02f}, {}, {0.17f, 0.30f, 0.15f}, {0.07f, 0.10f, 0.17f}, 1.0f, 0.0f);
        drawCyl(headPos + Vec3{0, -0.18f, -0.02f}, {}, {0.15f, 0.014f, 0.14f}, glow, 1.0f, 0.9f);
    }

    void drawJumbotron(const Mat4& view, const Mat4& proj, const PingPongGame& game) {
        // Dark housing frame
        drawBox({0, 2.45f, -4.65f}, Quat::fromAxisAngle({1, 0, 0}, 0.14f), {2.74f, 1.08f, 0.12f}, {0.05f, 0.08f, 0.16f}, 1.0f, 0.0f);
        drawBox({0, 2.45f, -4.65f}, Quat::fromAxisAngle({1, 0, 0}, 0.14f), {2.78f, 1.12f, 0.08f}, {0.13f, 0.90f, 1.0f}, 0.8f, 0.85f);

        updateJumbotronTexture(game);

        glUseProgram(texProg);
        Mat4 model = Mat4::fromTRS({0, 2.45f, -4.58f}, Quat::fromAxisAngle({1, 0, 0}, 0.14f), {2.62f, 0.98f, 1.0f});
        glUniformMatrix4fv(tuModel, 1, GL_FALSE, model.m);
        glUniformMatrix4fv(tuView, 1, GL_FALSE, view.m);
        glUniformMatrix4fv(tuProj, 1, GL_FALSE, proj.m);
        glActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, jumboTex);
        glUniform1i(tuTex, 0);

        glBindVertexArray(quadMesh.vao);
        glDrawElements(GL_TRIANGLES, quadMesh.indexCount, GL_UNSIGNED_SHORT, 0);
        glBindVertexArray(0);
    }

    void drawMesh(const Mesh& m, const Mat4& model, const Vec3& col, float alpha, float emissive) {
        glUniformMatrix4fv(uModel, 1, GL_FALSE, model.m);
        glUniform3f(uColor, col.x, col.y, col.z);
        glUniform1f(uAlpha, alpha);
        glUniform1f(uEmissive, emissive);
        glBindVertexArray(m.vao);
        glDrawElements(GL_TRIANGLES, m.indexCount, GL_UNSIGNED_SHORT, 0);
        glBindVertexArray(0);
    }

    void drawBox(const Vec3& p, const Quat& q, const Vec3& s, const Vec3& col, float a, float em) {
        drawMesh(boxMesh, Mat4::fromTRS(p, q, s), col, a, em);
    }
    void drawCyl(const Vec3& p, const Quat& q, const Vec3& s, const Vec3& col, float a, float em) {
        drawMesh(cylMesh, Mat4::fromTRS(p, q, s), col, a, em);
    }
    void drawSphere(const Vec3& p, float r, const Vec3& col, float a, float em) {
        drawMesh(sphereMesh, Mat4::fromTRS(p, {}, {r, r, r}), col, a, em);
    }

    // --- Procedural Bitmap Font for Live 3D Jumbotron Scoreboard ---
    void initJumbotronTexture() {
        jumboPixels.assign(JW * JH * 4, 0);
        glGenTextures(1, &jumboTex);
        glBindTexture(GL_TEXTURE_2D, jumboTex);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, JW, JH, 0, GL_RGBA, GL_UNSIGNED_BYTE, jumboPixels.data());
    }

    void fillRect(int x0, int y0, int w, int h, uint8_t r, uint8_t g, uint8_t b) {
        for (int y = std::max(0, y0); y < std::min(JH, y0 + h); ++y) {
            for (int x = std::max(0, x0); x < std::min(JW, x0 + w); ++x) {
                int idx = (y * JW + x) * 4;
                jumboPixels[idx] = r; jumboPixels[idx + 1] = g; jumboPixels[idx + 2] = b; jumboPixels[idx + 3] = 255;
            }
        }
    }

    static const uint8_t* glyph5x7(char c) {
        static const uint8_t SP[7]={0,0,0,0,0,0,0};
        static const uint8_t D0[7]={14,17,19,21,25,17,14}, D1[7]={4,12,4,4,4,4,14}, D2[7]={14,17,1,6,8,16,31};
        static const uint8_t D3[7]={30,1,1,14,1,1,30}, D4[7]={2,6,10,18,31,2,2}, D5[7]={31,16,30,1,1,17,14};
        static const uint8_t D6[7]={14,16,30,17,17,17,14}, D7[7]={31,1,2,4,8,8,8}, D8[7]={14,17,17,14,17,17,14};
        static const uint8_t D9[7]={14,17,17,15,1,1,14};
        static const uint8_t LA[7]={14,17,17,31,17,17,17}, LB[7]={30,17,17,30,17,17,30}, LC[7]={14,17,16,16,16,17,14};
        static const uint8_t LD[7]={30,17,17,17,17,17,30}, LE[7]={31,16,16,30,16,16,31}, LF[7]={31,16,16,30,16,16,16};
        static const uint8_t LG[7]={14,17,16,23,17,17,15}, LH[7]={17,17,17,31,17,17,17}, LI[7]={14,4,4,4,4,4,14};
        static const uint8_t LJ[7]={7,2,2,2,18,18,12}, LK[7]={17,18,20,24,20,18,17}, LL[7]={16,16,16,16,16,16,31};
        static const uint8_t LM[7]={17,27,21,17,17,17,17}, LN[7]={17,25,21,19,17,17,17}, LO[7]={14,17,17,17,17,17,14};
        static const uint8_t LP[7]={30,17,17,30,16,16,16}, LQ[7]={14,17,17,17,21,18,13}, LR[7]={30,17,17,30,20,18,17};
        static const uint8_t LS[7]={15,16,16,14,1,1,30}, LT[7]={31,4,4,4,4,4,4}, LU[7]={17,17,17,17,17,17,14};
        static const uint8_t LV[7]={17,17,17,17,17,10,4}, LW[7]={17,17,17,21,21,27,17}, LX[7]={17,17,10,4,10,17,17};
        static const uint8_t LY[7]={17,17,10,4,4,4,4}, LZ[7]={31,1,2,4,8,16,31};
        static const uint8_t CO[7]={0,4,4,0,4,4,0}, DA[7]={0,0,0,31,0,0,0}, SL[7]={1,2,2,4,8,8,16};
        if (c >= 'a' && c <= 'z') c = (char)(c - 32);
        switch (c) {
            case '0': return D0; case '1': return D1; case '2': return D2; case '3': return D3; case '4': return D4;
            case '5': return D5; case '6': return D6; case '7': return D7; case '8': return D8; case '9': return D9;
            case 'A': return LA; case 'B': return LB; case 'C': return LC; case 'D': return LD; case 'E': return LE;
            case 'F': return LF; case 'G': return LG; case 'H': return LH; case 'I': return LI; case 'J': return LJ;
            case 'K': return LK; case 'L': return LL; case 'M': return LM; case 'N': return LN; case 'O': return LO;
            case 'P': return LP; case 'Q': return LQ; case 'R': return LR; case 'S': return LS; case 'T': return LT;
            case 'U': return LU; case 'V': return LV; case 'W': return LW; case 'X': return LX; case 'Y': return LY;
            case 'Z': return LZ; case ':': return CO; case '-': return DA; case '/': return SL; default: return SP;
        }
    }

    void drawTextCentered(const std::string& txt, int y, int scale, uint8_t r, uint8_t g, uint8_t b) {
        int charW = 6 * scale;
        int totalW = (int)txt.size() * charW - scale;
        int x0 = (JW - totalW) / 2;
        for (size_t i = 0; i < txt.size(); ++i) {
            const uint8_t* gBits = glyph5x7(txt[i]);
            for (int row = 0; row < 7; ++row) {
                for (int col = 0; col < 5; ++col) {
                    if (gBits[row] & (1 << (4 - col))) {
                        fillRect(x0 + (int)i * charW + col * scale, y + row * scale, scale, scale, r, g, b);
                    }
                }
            }
        }
    }

    void updateJumbotronTexture(const PingPongGame& game) {
        char keyBuf[128];
        std::snprintf(keyBuf, sizeof(keyBuf), "%d:%d:%d:%d:%d:%s:%s",
            game.scoreP1, game.scoreP2, game.rally, (int)game.speedKmh,
            game.isMultiplayer ? 1 : (game.isHostingRoom ? 2 : 0),
            game.roomCode.c_str(), game.remotePlatform.c_str());
        if (lastJumboKey == keyBuf) return;
        lastJumboKey = keyBuf;

        fillRect(0, 0, JW, JH, 6, 13, 31);
        fillRect(0, 0, JW, 32, 12, 34, 68);
        fillRect(0, JH - 30, JW, 30, 4, 8, 20);

        if (game.isMultiplayer) {
            drawTextCentered("CROSS-PLAY ACTIVO  SALA " + game.roomCode, 9, 2, 0, 255, 195);
        } else if (game.isHostingRoom && !game.roomCode.empty()) {
            drawTextCentered("SALA CROSS-PLAY: " + game.roomCode + "  ESPERANDO", 9, 2, 255, 209, 102);
        } else {
            drawTextCentered("PINGVCB VR  -  CROSS-PLAY ARENA", 9, 2, 34, 230, 255);
        }

        char scoreLine[64];
        std::snprintf(scoreLine, sizeof(scoreLine), "TU  %d  -  %d  %s",
            game.scoreP1, game.scoreP2, game.isMultiplayer ? game.remotePlatform.c_str() : "IA");
        drawTextCentered(scoreLine, 56, 5, 255, 255, 255);

        char statsLine[64];
        std::snprintf(statsLine, sizeof(statsLine), "%d KM/H   -   RALLY %d", (int)game.speedKmh, game.rally);
        drawTextCentered(statsLine, 124, 2, 255, 209, 102);

        drawTextCentered("GATILLO: SACAR   A: SALA CROSS-PLAY   B: MANO", 168, 2, 150, 185, 230);

        glBindTexture(GL_TEXTURE_2D, jumboTex);
        glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, JW, JH, GL_RGBA, GL_UNSIGNED_BYTE, jumboPixels.data());
    }

    // --- Shader & Geometry Builders ---
    GLuint compileShader(GLenum type, const char* src) {
        GLuint s = glCreateShader(type);
        glShaderSource(s, 1, &src, nullptr);
        glCompileShader(s);
        return s;
    }

    bool compileShaders() {
        const char* litVS = R"(#version 310 es
            layout(location=0) in vec3 aPos;
            layout(location=1) in vec3 aNorm;
            uniform mat4 uModel, uView, uProj;
            out vec3 vWorldPos;
            out vec3 vNormal;
            void main() {
                vec4 wp = uModel * vec4(aPos, 1.0);
                vWorldPos = wp.xyz;
                vNormal = normalize(mat3(uModel) * aNorm);
                gl_Position = uProj * uView * wp;
            })";
        const char* litFS = R"(#version 310 es
            precision mediump float;
            in vec3 vWorldPos;
            in vec3 vNormal;
            uniform vec3 uColor, uEyePos;
            uniform float uAlpha, uEmissive;
            out vec4 fragColor;
            void main() {
                vec3 N = normalize(vNormal);
                vec3 L = normalize(vec3(0.25, 1.0, 0.35));
                vec3 V = normalize(uEyePos - vWorldPos);
                vec3 H = normalize(L + V);
                float diff = max(dot(N, L), 0.0);
                float hemi = N.y * 0.25 + 0.45;
                float spec = pow(max(dot(N, H), 0.0), 36.0) * 0.32;
                vec3 lit = uColor * (hemi + diff * 0.78) + vec3(spec);
                vec3 finalCol = mix(lit, uColor, uEmissive);
                fragColor = vec4(finalCol, uAlpha);
            })";

        GLuint vs = compileShader(GL_VERTEX_SHADER, litVS);
        GLuint fs = compileShader(GL_FRAGMENT_SHADER, litFS);
        litProg = glCreateProgram();
        glAttachShader(litProg, vs); glAttachShader(litProg, fs);
        glLinkProgram(litProg);
        glDeleteShader(vs); glDeleteShader(fs);

        uModel = glGetUniformLocation(litProg, "uModel");
        uView = glGetUniformLocation(litProg, "uView");
        uProj = glGetUniformLocation(litProg, "uProj");
        uColor = glGetUniformLocation(litProg, "uColor");
        uAlpha = glGetUniformLocation(litProg, "uAlpha");
        uEmissive = glGetUniformLocation(litProg, "uEmissive");
        uEyePos = glGetUniformLocation(litProg, "uEyePos");

        const char* texVS = R"(#version 310 es
            layout(location=0) in vec3 aPos;
            layout(location=1) in vec3 aUv;
            uniform mat4 uModel, uView, uProj;
            out vec2 vUv;
            void main() {
                vUv = aUv.xy;
                gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);
            })";
        const char* texFS = R"(#version 310 es
            precision mediump float;
            in vec2 vUv;
            uniform sampler2D uTex;
            out vec4 fragColor;
            void main() {
                fragColor = texture(uTex, vUv);
            })";

        GLuint tvs = compileShader(GL_VERTEX_SHADER, texVS);
        GLuint tfs = compileShader(GL_FRAGMENT_SHADER, texFS);
        texProg = glCreateProgram();
        glAttachShader(texProg, tvs); glAttachShader(texProg, tfs);
        glLinkProgram(texProg);
        glDeleteShader(tvs); glDeleteShader(tfs);

        tuModel = glGetUniformLocation(texProg, "uModel");
        tuView = glGetUniformLocation(texProg, "uView");
        tuProj = glGetUniformLocation(texProg, "uProj");
        tuTex = glGetUniformLocation(texProg, "uTex");
        return true;
    }

    Mesh uploadMesh(const std::vector<Vertex>& verts, const std::vector<uint16_t>& idx) {
        Mesh m;
        glGenVertexArrays(1, &m.vao);
        glGenBuffers(1, &m.vbo);
        glGenBuffers(1, &m.ibo);
        glBindVertexArray(m.vao);
        glBindBuffer(GL_ARRAY_BUFFER, m.vbo);
        glBufferData(GL_ARRAY_BUFFER, verts.size() * sizeof(Vertex), verts.data(), GL_STATIC_DRAW);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, m.ibo);
        glBufferData(GL_ELEMENT_ARRAY_BUFFER, idx.size() * sizeof(uint16_t), idx.data(), GL_STATIC_DRAW);
        glEnableVertexAttribArray(0);
        glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(Vertex), (void*)0);
        glEnableVertexAttribArray(1);
        glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, sizeof(Vertex), (void*)(3 * sizeof(float)));
        glBindVertexArray(0);
        m.indexCount = (GLsizei)idx.size();
        return m;
    }

    void buildMeshes() {
        // Unit Box
        std::vector<Vertex> bv;
        std::vector<uint16_t> bi;
        auto addFace = [&](Vec3 n, Vec3 u, Vec3 v) {
            uint16_t base = (uint16_t)bv.size();
            Vec3 c = n * 0.5f;
            Vec3 p0 = c - u * 0.5f - v * 0.5f;
            Vec3 p1 = c + u * 0.5f - v * 0.5f;
            Vec3 p2 = c + u * 0.5f + v * 0.5f;
            Vec3 p3 = c - u * 0.5f + v * 0.5f;
            bv.push_back({p0.x,p0.y,p0.z, n.x,n.y,n.z});
            bv.push_back({p1.x,p1.y,p1.z, n.x,n.y,n.z});
            bv.push_back({p2.x,p2.y,p2.z, n.x,n.y,n.z});
            bv.push_back({p3.x,p3.y,p3.z, n.x,n.y,n.z});
            bi.insert(bi.end(), {base, (uint16_t)(base+1), (uint16_t)(base+2), base, (uint16_t)(base+2), (uint16_t)(base+3)});
        };
        addFace({0,0,1},{1,0,0},{0,1,0});   addFace({0,0,-1},{-1,0,0},{0,1,0});
        addFace({1,0,0},{0,0,-1},{0,1,0});  addFace({-1,0,0},{0,0,1},{0,1,0});
        addFace({0,1,0},{1,0,0},{0,0,-1});  addFace({0,-1,0},{1,0,0},{0,0,1});
        boxMesh = uploadMesh(bv, bi);

        // Unit Cylinder (radius 1, height 1 along Y)
        std::vector<Vertex> cv; std::vector<uint16_t> ci;
        const int segs = 24;
        for (int i = 0; i <= segs; ++i) {
            float a = (float)i / segs * 6.2831853f;
            float ca = std::cos(a), sa = std::sin(a);
            cv.push_back({ca, -0.5f, sa, ca, 0, sa});
            cv.push_back({ca,  0.5f, sa, ca, 0, sa});
        }
        for (int i = 0; i < segs; ++i) {
            uint16_t b = (uint16_t)(i * 2);
            ci.insert(ci.end(), {b, (uint16_t)(b+1), (uint16_t)(b+3), b, (uint16_t)(b+3), (uint16_t)(b+2)});
        }
        // Top & bottom caps
        uint16_t topC = (uint16_t)cv.size(); cv.push_back({0, 0.5f, 0, 0, 1, 0});
        uint16_t botC = (uint16_t)cv.size(); cv.push_back({0, -0.5f, 0, 0, -1, 0});
        for (int i = 0; i <= segs; ++i) {
            float a = (float)i / segs * 6.2831853f;
            cv.push_back({std::cos(a), 0.5f, std::sin(a), 0, 1, 0});
            cv.push_back({std::cos(a), -0.5f, std::sin(a), 0, -1, 0});
        }
        uint16_t capStart = botC + 1;
        for (int i = 0; i < segs; ++i) {
            ci.insert(ci.end(), {topC, (uint16_t)(capStart + (i+1)*2), (uint16_t)(capStart + i*2)});
            ci.insert(ci.end(), {botC, (uint16_t)(capStart + i*2 + 1), (uint16_t)(capStart + (i+1)*2 + 1)});
        }
        cylMesh = uploadMesh(cv, ci);

        // Unit Sphere
        std::vector<Vertex> sv; std::vector<uint16_t> si;
        const int stacks = 14, slices = 20;
        for (int y = 0; y <= stacks; ++y) {
            float phi = (float)y / stacks * 3.1415926f;
            for (int x = 0; x <= slices; ++x) {
                float th = (float)x / slices * 6.2831853f;
                float nx = std::sin(phi) * std::cos(th);
                float ny = std::cos(phi);
                float nz = std::sin(phi) * std::sin(th);
                sv.push_back({nx, ny, nz, nx, ny, nz});
            }
        }
        for (int y = 0; y < stacks; ++y) {
            for (int x = 0; x < slices; ++x) {
                uint16_t a = (uint16_t)(y * (slices + 1) + x);
                uint16_t b = (uint16_t)((y + 1) * (slices + 1) + x);
                si.insert(si.end(), {a, (uint16_t)(a+1), b, b, (uint16_t)(a+1), (uint16_t)(b+1)});
            }
        }
        sphereMesh = uploadMesh(sv, si);

        // Textured Quad for Jumbotron
        std::vector<Vertex> qv = {
            {-0.5f, -0.5f, 0, 0, 1, 0},
            { 0.5f, -0.5f, 0, 1, 1, 0},
            { 0.5f,  0.5f, 0, 1, 0, 0},
            {-0.5f,  0.5f, 0, 0, 0, 0}
        };
        std::vector<uint16_t> qi = {0, 1, 2, 0, 2, 3};
        quadMesh = uploadMesh(qv, qi);
    }
};
