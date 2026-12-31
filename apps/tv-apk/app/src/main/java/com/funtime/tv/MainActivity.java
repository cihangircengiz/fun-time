package com.funtime.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.net.URI;

public class MainActivity extends Activity {

    private static final String PREFS = "funtime_tv";
    private static final String KEY_URL = "server_url";
    private static final String DEFAULT_URL = "https://fun-time.cengiz.in/tv";
    private static final String LOCAL_BASE = "https://funtime.local/";

    private FrameLayout root;
    private WebView webView;
    private SharedPreferences prefs;
    private String savedUrl = "";
    private boolean showingSettings = false;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        savedUrl = prefs.getString(KEY_URL, DEFAULT_URL);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        applyImmersive();

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(7, 11, 26));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(7, 11, 26));
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadsImagesAutomatically(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " FunTimeTV/1.0");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            s.setSafeBrowsingEnabled(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.addJavascriptInterface(new Bridge(), "FTAndroid");
        webView.setWebViewClient(new FunWebViewClient());
        webView.setWebChromeClient(new FunWebChromeClient());

        boolean forceSettings = getIntent() != null
                && getIntent().getBooleanExtra("settings", false);
        if (forceSettings) {
            showSettingsPage(null);
        } else {
            showUrl(savedUrl);
        }
        webView.requestFocus();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getBooleanExtra("settings", false)) {
            showSettingsPage(null);
        }
    }

    private void applyImmersive() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersive();
    }

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
        applyImmersive();
    }

    @Override
    protected void onPause() {
        webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("FTAndroid");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    /**
     * Normalizes a user-entered server address. Adds http:// when no scheme is given and
     * opens the TV room view when the address points at the server root.
     */
    static String normalizeUrl(String raw) {
        String u = raw == null ? "" : raw.trim();
        if (u.isEmpty()) return "";
        if (!u.matches("(?i)^https?://.*")) {
            u = "http://" + u;
        }
        while (u.endsWith("/")) {
            u = u.substring(0, u.length() - 1);
        }
        try {
            URI uri = new URI(u);
            String path = uri.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) {
                u = u + "/tv";
            }
        } catch (Exception ignored) {
            // Keep the raw value; WebView will report an invalid URL on load.
        }
        return u;
    }

    private void showUrl(String url) {
        showingSettings = false;
        if (webView == null) return;
        webView.loadUrl(url);
        webView.requestFocus();
    }

    private void showSettingsPage(String error) {
        showingSettings = true;
        if (webView == null) return;
        webView.loadDataWithBaseURL(LOCAL_BASE, buildSettingsHtml(error), "text/html", "utf-8", null);
    }

    private static String escapeHtml(String value) {
        if (value == null) return "";
        return value.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;");
    }

    private String buildSettingsHtml(String error) {
        String current = escapeHtml(savedUrl);
        boolean hasSaved = !savedUrl.isEmpty();
        String errorBlock = error == null || error.isEmpty()
                ? ""
                : "<div class=\"error\"><b>Bağlantı kurulamadı.</b><br>" + escapeHtml(error) + "</div>";
        String retryBlock = hasSaved
                ? "<button id=\"retryBtn\" class=\"secondary\" type=\"button\" onclick=\"FTAndroid.retry()\">Tekrar Dene</button>"
                : "";
        String title = hasSaved ? "Fun-Time TV" : "Fun-Time TV'ye Hoş Geldiniz";

        return "<!DOCTYPE html><html lang=\"tr\"><head><meta charset=\"utf-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
                + "<title>" + title + "</title><style>"
                + "*{box-sizing:border-box}"
                + "html,body{margin:0;height:100%;font-family:'Segoe UI',Roboto,system-ui,sans-serif;"
                + "background:radial-gradient(ellipse 80% 60% at 50% -10%,rgba(245,158,11,.22),transparent 60%),"
                + "linear-gradient(160deg,#070b1a 0%,#0d142c 52%,#13112a 100%);color:#fff}"
                + "body{display:flex;align-items:center;justify-content:center;padding:5vh 6vw}"
                + ".card{width:min(860px,100%);background:rgba(10,16,36,.72);border:1px solid rgba(255,255,255,.16);"
                + "border-radius:28px;padding:44px 48px;box-shadow:0 24px 70px rgba(0,0,0,.5)}"
                + "h1{margin:0 0 10px;font-size:44px;font-weight:900;letter-spacing:-.02em}"
                + "h1 span{color:#fbbf24}"
                + "p{margin:0 0 26px;font-size:20px;color:#cbd5e1;line-height:1.45}"
                + ".error{background:rgba(244,63,94,.18);border:1px solid rgba(244,63,94,.55);color:#fecdd3;"
                + "border-radius:16px;padding:14px 18px;font-size:18px;margin-bottom:22px;line-height:1.4}"
                + "label{display:block;font-size:17px;font-weight:800;color:#fde68a;margin-bottom:10px}"
                + "input{width:100%;font-size:26px;font-weight:700;padding:18px 22px;border-radius:18px;"
                + "border:3px solid rgba(255,255,255,.22);background:#0b1226;color:#fff;outline:none}"
                + "input:focus{border-color:#fbbf24;box-shadow:0 0 0 7px rgba(251,191,36,.25),0 0 34px rgba(251,191,36,.45)}"
                + ".row{display:flex;gap:18px;margin-top:26px;flex-wrap:wrap}"
                + "button{font-family:inherit;font-size:23px;font-weight:900;padding:18px 34px;border-radius:18px;"
                + "border:3px solid transparent;background:#fbbf24;color:#0b1226;cursor:pointer;outline:none}"
                + "button.secondary{background:rgba(255,255,255,.1);color:#fff;border-color:rgba(255,255,255,.25)}"
                + "button:focus{outline:4px solid #fbbf24;outline-offset:4px;"
                + "box-shadow:0 0 0 8px rgba(251,191,36,.22),0 0 36px rgba(251,191,36,.5);transform:scale(1.04)}"
                + ".hint{margin-top:24px;font-size:16px;color:#94a3b8;line-height:1.45}"
                + ".hint code{background:rgba(255,255,255,.1);padding:2px 8px;border-radius:8px;color:#fde68a}"
                + "</style></head><body><div class=\"card\">"
                + "<h1>Fun-<span>Time</span> TV</h1>"
                + "<p>TV uygulamasının bağlanacağı sunucu adresini girin. Sunucu adresinizin sonuna <b>/tv</b> "
                + "otomatik eklenir.</p>"
                + errorBlock
                + "<label for=\"urlInput\">Sunucu adresi</label>"
                + "<input id=\"urlInput\" type=\"text\" inputmode=\"url\" autocomplete=\"off\" autocapitalize=\"off\" "
                + "autocorrect=\"off\" spellcheck=\"false\" placeholder=\"ornek: https://oyun.siteniz.com\" value=\""
                + current + "\">"
                + "<div class=\"row\">"
                + "<button id=\"connectBtn\" type=\"button\" onclick=\"connectNow()\">Kaydet ve Bağlan</button>"
                + retryBlock
                + "</div>"
                + "<div class=\"hint\">Örnekler: <code>https://oyun.siteniz.com</code> &nbsp;•&nbsp; "
                + "<code>192.168.1.20:3000</code> (aynı ağdaki bilgisayar)<br>"
                + "Ayarları daha sonra açmak için uzaktan kumandanın <b>Menü</b> tuşunu kullanın "
                + "veya <code>adb shell am start -n com.funtime.tv/.MainActivity -e settings 1</code> çalıştırın.</div>"
                + "</div><script>"
                + "var input=document.getElementById('urlInput');"
                + "function connectNow(){var v=input.value.trim();if(v){FTAndroid.connect(v);}}"
                + "input.addEventListener('keydown',function(e){"
                + "if(e.key==='Enter'){e.preventDefault();connectNow();}"
                + "else if(e.key==='ArrowDown'){e.preventDefault();"
                + "var b=document.getElementById('connectBtn');if(b)b.focus();}});"
                + "document.querySelectorAll('button').forEach(function(btn){"
                + "btn.addEventListener('keydown',function(e){"
                + "if(e.key==='ArrowUp'){e.preventDefault();input.focus();}"
                + "else if(e.key==='ArrowDown'){e.preventDefault();"
                + "var next=btn.nextElementSibling;if(next&&next.tagName==='BUTTON')next.focus();}});});"
                + "if(input.value){input.focus();input.select();}else{input.focus();}"
                + "</script></body></html>";
    }

    private class Bridge {
        @JavascriptInterface
        public void connect(String rawUrl) {
            runOnUiThread(() -> {
                String url = normalizeUrl(rawUrl);
                if (url.isEmpty()) return;
                savedUrl = url;
                prefs.edit().putString(KEY_URL, url).apply();
                showUrl(url);
            });
        }

        @JavascriptInterface
        public void retry() {
            runOnUiThread(() -> {
                if (!savedUrl.isEmpty()) showUrl(savedUrl);
            });
        }

        @JavascriptInterface
        public void openSettings() {
            runOnUiThread(() -> showSettingsPage(null));
        }
    }

    private boolean isLocalPageUrl(String url) {
        return url != null && url.startsWith(LOCAL_BASE);
    }

    private class FunWebViewClient extends WebViewClient {
        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (isLocalPageUrl(url)) {
                showingSettings = true;
            } else {
                showingSettings = false;
                // TV boxes report a 960x540 CSS viewport (density 2), which hides the desktop/TV
                // layout behind mobile breakpoints. Force a 1920x1080 CSS viewport scaled 1/dpr.
                view.evaluateJavascript(
                        "(function(){try{window.__FT_TV_APP__=true;"
                                + "var m=document.querySelector('meta[name=viewport]');"
                                + "if(!m){m=document.createElement('meta');m.name='viewport';document.head.appendChild(m);}"
                                + "var s=1/(window.devicePixelRatio||1);"
                                + "m.setAttribute('content','width=1920, initial-scale='+s+', maximum-scale='+s+', user-scalable=no');"
                                + "}catch(e){}})()",
                        null);
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (request != null && request.isForMainFrame() && !isLocalPageUrl(request.getUrl().toString())) {
                CharSequence desc = error != null ? error.getDescription() : "Bilinmeyen hata";
                showSettingsPage(desc != null ? desc.toString() : "Bilinmeyen hata");
            }
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
            super.onReceivedHttpError(view, request, errorResponse);
            if (request != null && request.isForMainFrame() && !isLocalPageUrl(request.getUrl().toString())) {
                int code = errorResponse != null ? errorResponse.getStatusCode() : 0;
                if (code >= 400) {
                    showSettingsPage("Sunucu HTTP " + code + " döndürdü.");
                }
            }
        }
    }

    private class FunWebChromeClient extends WebChromeClient {
        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (customView != null) {
                callback.onCustomViewHidden();
                return;
            }
            customView = view;
            customViewCallback = callback;
            root.addView(view, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            webView.setVisibility(View.GONE);
            applyImmersive();
        }

        @Override
        public void onHideCustomView() {
            if (customView == null) return;
            root.removeView(customView);
            customView = null;
            webView.setVisibility(View.VISIBLE);
            if (customViewCallback != null) {
                customViewCallback.onCustomViewHidden();
                customViewCallback = null;
            }
            webView.requestFocus();
            applyImmersive();
        }
    }

    private void hideCustomView() {
        if (customView != null) {
            root.removeView(customView);
            customView = null;
            webView.setVisibility(View.VISIBLE);
            if (customViewCallback != null) {
                customViewCallback.onCustomViewHidden();
                customViewCallback = null;
            }
            webView.requestFocus();
            applyImmersive();
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_MENU || keyCode == KeyEvent.KEYCODE_SETTINGS) {
            showSettingsPage(null);
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public void onBackPressed() {
        if (customView != null) {
            hideCustomView();
            return;
        }
        if (showingSettings) {
            if (!savedUrl.isEmpty()) {
                showUrl(savedUrl);
            } else {
                moveTaskToBack(true);
            }
            return;
        }
        if (webView == null) {
            moveTaskToBack(true);
            return;
        }
        // Ask the web app to close the top modal / focus trap first.
        webView.evaluateJavascript(
                "(function(){try{return !!(window.__ftTvBack && window.__ftTvBack());}catch(e){return false;}})()",
                value -> {
                    if ("true".equals(value)) return;
                    moveTaskToBack(true);
                });
    }
}
