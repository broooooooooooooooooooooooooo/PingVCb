#pragma once
#include <cmath>
#include <cstring>
#include <algorithm>
#include <openxr/openxr.h>

struct Vec3 {
    float x = 0, y = 0, z = 0;
    Vec3() = default;
    Vec3(float x_, float y_, float z_) : x(x_), y(y_), z(z_) {}
    Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
    Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
    Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
    Vec3& operator+=(const Vec3& o) { x += o.x; y += o.y; z += o.z; return *this; }
    Vec3& operator-=(const Vec3& o) { x -= o.x; y -= o.y; z -= o.z; return *this; }
    Vec3& operator*=(float s) { x *= s; y *= s; z *= s; return *this; }
    float lenSq() const { return x * x + y * y + z * z; }
    float len() const { return std::sqrt(lenSq()); }
    Vec3 norm() const { float l = len(); return l > 1e-6f ? (*this) * (1.0f / l) : Vec3(0, 0, 1); }
};

inline float dot(const Vec3& a, const Vec3& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline Vec3 cross(const Vec3& a, const Vec3& b) {
    return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
inline Vec3 lerp(const Vec3& a, const Vec3& b, float t) { return a + (b - a) * std::clamp(t, 0.0f, 1.0f); }

struct Quat {
    float x = 0, y = 0, z = 0, w = 1;
    Quat() = default;
    Quat(float x_, float y_, float z_, float w_) : x(x_), y(y_), z(z_), w(w_) {}

    Quat conj() const { return {-x, -y, -z, w}; }
    Quat norm() const {
        float l = std::sqrt(x * x + y * y + z * z + w * w);
        return l > 1e-6f ? Quat(x / l, y / l, z / l, w / l) : Quat();
    }
    Quat operator*(const Quat& r) const {
        return {
            w * r.x + x * r.w + y * r.z - z * r.y,
            w * r.y - x * r.z + y * r.w + z * r.x,
            w * r.z + x * r.y - y * r.x + z * r.w,
            w * r.w - x * r.x - y * r.y - z * r.z
        };
    }
    Vec3 rotate(const Vec3& v) const {
        Vec3 u{x, y, z};
        return u * (2.0f * dot(u, v)) + v * (w * w - dot(u, u)) + cross(u, v) * (2.0f * w);
    }
    static Quat fromAxisAngle(const Vec3& axis, float rad) {
        Vec3 a = axis.norm();
        float s = std::sin(rad * 0.5f);
        return {a.x * s, a.y * s, a.z * s, std::cos(rad * 0.5f)};
    }
};

struct Mat4 {
    float m[16] = {1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1};

    static Mat4 identity() { return Mat4(); }

    static Mat4 mul(const Mat4& a, const Mat4& b) {
        Mat4 r;
        for (int c = 0; c < 4; ++c) {
            for (int row = 0; row < 4; ++row) {
                r.m[c * 4 + row] =
                    a.m[0 * 4 + row] * b.m[c * 4 + 0] +
                    a.m[1 * 4 + row] * b.m[c * 4 + 1] +
                    a.m[2 * 4 + row] * b.m[c * 4 + 2] +
                    a.m[3 * 4 + row] * b.m[c * 4 + 3];
            }
        }
        return r;
    }

    static Mat4 fromTRS(const Vec3& t, const Quat& q, const Vec3& s) {
        Quat n = q.norm();
        float xx = n.x * n.x, yy = n.y * n.y, zz = n.z * n.z;
        float xy = n.x * n.y, xz = n.x * n.z, yz = n.y * n.z;
        float wx = n.w * n.x, wy = n.w * n.y, wz = n.w * n.z;

        Mat4 r;
        r.m[0]  = (1 - 2 * (yy + zz)) * s.x;
        r.m[1]  = (2 * (xy + wz)) * s.x;
        r.m[2]  = (2 * (xz - wy)) * s.x;
        r.m[3]  = 0;

        r.m[4]  = (2 * (xy - wz)) * s.y;
        r.m[5]  = (1 - 2 * (xx + zz)) * s.y;
        r.m[6]  = (2 * (yz + wx)) * s.y;
        r.m[7]  = 0;

        r.m[8]  = (2 * (xz + wy)) * s.z;
        r.m[9]  = (2 * (yz - wx)) * s.z;
        r.m[10] = (1 - 2 * (xx + yy)) * s.z;
        r.m[11] = 0;

        r.m[12] = t.x;
        r.m[13] = t.y;
        r.m[14] = t.z;
        r.m[15] = 1;
        return r;
    }

    static Mat4 fromXrFov(const XrFovf& fov, float nearZ, float farZ) {
        float l = std::tan(fov.angleLeft);
        float r = std::tan(fov.angleRight);
        float u = std::tan(fov.angleUp);
        float d = std::tan(fov.angleDown);
        float w = r - l;
        float h = u - d;

        Mat4 p{};
        std::memset(p.m, 0, sizeof(p.m));
        p.m[0]  = 2.0f / w;
        p.m[5]  = 2.0f / h;
        p.m[8]  = (r + l) / w;
        p.m[9]  = (u + d) / h;
        p.m[10] = -(farZ + nearZ) / (farZ - nearZ);
        p.m[11] = -1.0f;
        p.m[14] = -(2.0f * farZ * nearZ) / (farZ - nearZ);
        return p;
    }

    static Mat4 viewFromPose(const Vec3& pos, const Quat& ori) {
        Quat invQ = ori.conj().norm();
        Vec3 invT = invQ.rotate(pos * -1.0f);
        return fromTRS(invT, invQ, {1, 1, 1});
    }
};
