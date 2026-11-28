package com.pingvcb.quest;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;

/**
 * Lightweight native PCM audio synthesizer for crisp table tennis SFX in VR.
 */
public class SoundSynth {
    private static final int SAMPLE_RATE = 22050;

    public static void play(int type, float intensity) {
        new Thread(() -> {
            try {
                short[] pcm = synthesize(type, Math.max(0.15f, Math.min(1.0f, intensity)));
                int bufBytes = pcm.length * 2;
                AudioTrack track = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_GAME)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build())
                    .setAudioFormat(new AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(SAMPLE_RATE)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build())
                    .setBufferSizeInBytes(Math.max(bufBytes, 2048))
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build();
                track.write(pcm, 0, pcm.length);
                track.play();
                Thread.sleep((long) (pcm.length * 1000L / SAMPLE_RATE) + 40);
                track.release();
            } catch (Exception ignored) {
            }
        }, "PingVCb-SFX").start();
    }

    // 0 = table bounce, 1 = paddle hit, 2 = smash, 3 = net, 4 = point won, 5 = point lost
    private static short[] synthesize(int type, float intensity) {
        float dur = (type >= 4) ? 0.28f : 0.08f;
        int n = (int) (SAMPLE_RATE * dur);
        short[] out = new short[n];
        double phase = 0.0;

        for (int i = 0; i < n; i++) {
            float t = (float) i / SAMPLE_RATE;
            float env = (float) Math.exp(-t * (type >= 4 ? 9.0 : 42.0));
            double freq;
            double sample;

            if (type == 0) {
                // Hollow celluloid table bounce "toc"
                freq = 1050.0 * Math.exp(-t * 16.0) + 320.0;
                phase += 2.0 * Math.PI * freq / SAMPLE_RATE;
                sample = Math.sin(phase) * env * 0.75 * intensity;
            } else if (type == 1 || type == 2) {
                // Paddle hit / Smash "pock"
                freq = (type == 2 ? 720.0 : 520.0) * Math.exp(-t * 18.0) + 150.0;
                phase += 2.0 * Math.PI * freq / SAMPLE_RATE;
                sample = (Math.sin(phase) + (type == 2 ? 0.35 * Math.sin(phase * 2.5) : 0.0)) * env * 0.85 * intensity;
            } else if (type == 3) {
                // Net rustle
                sample = (Math.random() * 2.0 - 1.0) * env * 0.4;
            } else if (type == 4) {
                // Point won ascending chime
                freq = t < 0.09f ? 523.25 : (t < 0.18f ? 659.25 : 783.99);
                phase += 2.0 * Math.PI * freq / SAMPLE_RATE;
                sample = Math.sin(phase) * env * 0.5;
            } else {
                // Point lost descending tone
                freq = t < 0.13f ? 392.0 : 311.13;
                phase += 2.0 * Math.PI * freq / SAMPLE_RATE;
                sample = Math.sin(phase) * env * 0.45;
            }
            out[i] = (short) Math.max(-32767, Math.min(32767, (int) (sample * 32000.0)));
        }
        return out;
    }
}
