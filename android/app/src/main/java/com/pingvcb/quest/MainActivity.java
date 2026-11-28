package com.pingvcb.quest;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final int LOCAL_PORT = 8787;
    private static final String ONLINE_URL = "https://broooooooooooooooooooooooooo.github.io/PingVCb/?platform=quest&apk=1";
    private static final String LOCAL_URL = "http://127.0.0.1:" + LOCAL_PORT + "/?platform=quest&apk=1";
    private static final String QUEST_BROWSER_PKG = "com.oculus.browser";

    private LocalWebServer localServer;
    private boolean autoLaunched = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        localServer = new LocalWebServer(getAssets(), LOCAL_PORT);
        localServer.start();

        if (isPackageInstalled(QUEST_BROWSER_PKG)) {
            buildQuestLauncherUI();
            if (!autoLaunched) {
                autoLaunched = true;
                launchInQuestBrowser(isOnline() ? ONLINE_URL : LOCAL_URL);
            }
        } else {
            // Fallback on non-Quest Android devices: run bundled game directly in full-screen WebView
            launchEmbeddedWebView(LOCAL_URL);
        }
    }

    private void buildQuestLauncherUI() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#070D1E"));
        root.setPadding(64, 48, 64, 48);

        TextView title = new TextView(this);
        title.setText("PingVCb VR");
        title.setTextColor(Color.parseColor("#22E6FF"));
        title.setTextSize(36);
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        TextView subtitle = new TextView(this);
        subtitle.setText("Cross-Play Table Tennis · Meta Quest 3 / 3S / 2 / Pro ↔ ChromeOS");
        subtitle.setTextColor(Color.parseColor("#93A7CC"));
        subtitle.setTextSize(16);
        subtitle.setGravity(Gravity.CENTER);
        subtitle.setPadding(0, 12, 0, 36);
        root.addView(subtitle);

        Button btnOnline = createStyledButton("🥽  JUGAR EN VR (ONLINE CROSS-PLAY)", "#0099FF");
        btnOnline.setOnClickListener(v -> launchInQuestBrowser(ONLINE_URL));
        root.addView(btnOnline);

        Button btnLocal = createStyledButton("📦  JUGAR LOCAL OFFLINE (VS IA)", "#1B2A4A");
        btnLocal.setOnClickListener(v -> launchInQuestBrowser(LOCAL_URL));
        root.addView(btnLocal);

        setContentView(root);
    }

    private Button createStyledButton(String label, String bgHex) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextColor(Color.WHITE);
        b.setTextSize(18);
        b.setTypeface(null, Typeface.BOLD);
        b.setBackgroundColor(Color.parseColor(bgHex));
        b.setPadding(48, 28, 48, 28);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.setMargins(0, 14, 0, 14);
        b.setLayoutParams(lp);
        return b;
    }

    private void launchInQuestBrowser(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.setPackage(QUEST_BROWSER_PKG);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            launchEmbeddedWebView(LOCAL_URL);
        }
    }

    private void launchEmbeddedWebView(String url) {
        WebView webView = new WebView(this);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        webView.setWebViewClient(new WebViewClient());
        webView.loadUrl(url);
        setContentView(webView);
    }

    private boolean isPackageInstalled(String pkg) {
        try {
            getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private boolean isOnline() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkInfo info = cm != null ? cm.getActiveNetworkInfo() : null;
            return info != null && info.isConnected();
        } catch (Exception e) {
            return true;
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (localServer != null) {
            localServer.stop();
        }
    }
}
