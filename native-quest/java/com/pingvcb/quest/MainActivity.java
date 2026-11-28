package com.pingvcb.quest;

import android.app.NativeActivity;
import android.os.Bundle;

public class MainActivity extends NativeActivity {
    static {
        try { System.loadLibrary("ovrplatformloader"); } catch (UnsatisfiedLinkError ignored) {}
        System.loadLibrary("openxr_loader");
        System.loadLibrary("pingvcb_vr");
    }

    private static CrossPlayClient crossPlay;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        crossPlay = new CrossPlayClient(new CrossPlayClient.Listener() {
            @Override public void onRoomReady(String roomCode) { nativeOnRoomReady(roomCode); }
            @Override public void onPeerConnected(String platform) { nativeOnPeerConnected(platform); }
            @Override public void onPeerDisconnected() { nativeOnPeerDisconnected(); }
            @Override public void onGuestPose(float px, float py, float pz, float qx, float qy, float qz, float qw,
                                              float vx, float vy, float vz, float hx, float hy, float hz) {
                nativeOnGuestPose(px, py, pz, qx, qy, qz, qw, vx, vy, vz, hx, hy, hz);
            }
            @Override public void onGuestServe(float targetX) { nativeOnGuestServe(targetX); }
            @Override public void onRematch() { nativeOnRematch(); }
        });
    }

    @Override
    protected void onDestroy() {
        if (crossPlay != null) crossPlay.stop();
        super.onDestroy();
    }

    // Called from C++ OpenXR engine via JNI
    public static String jniStartHost() {
        return crossPlay != null ? crossPlay.startHost() : "----";
    }

    public static void jniStopCrossPlay() {
        if (crossPlay != null) crossPlay.stop();
    }

    public static void jniPublishHostState(String payload) {
        if (crossPlay != null) crossPlay.publishHostState(payload);
    }

    public static void jniPlaySound(int type, float intensity) {
        SoundSynth.play(type, intensity);
    }

    // Implemented in C++ (native-quest/cpp/main.cpp)
    private static native void nativeOnRoomReady(String roomCode);
    private static native void nativeOnPeerConnected(String platform);
    private static native void nativeOnPeerDisconnected();
    private static native void nativeOnGuestPose(float px, float py, float pz, float qx, float qy, float qz, float qw,
                                                 float vx, float vy, float vz, float hx, float hy, float hz);
    private static native void nativeOnGuestServe(float targetX);
    private static native void nativeOnRematch();
}
