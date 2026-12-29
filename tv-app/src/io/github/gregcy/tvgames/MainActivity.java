package io.github.gregcy.tvgames;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

/** Shows the server's TV page full screen. Everything about the games is in the page. */
public class MainActivity extends Activity {
  private static final long AWAKE_MS = 30 * 60_000, RETRY_MS = 5_000, PATIENCE_MS = 10_000;

  private final Handler handler = new Handler(Looper.getMainLooper());
  private final Runnable load = this::load;
  private final Runnable giveUp = this::retry; // a server that is switched off doesn't even refuse
  private final Runnable sleep = () -> getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  private WebView web;
  private TextView message;
  private String address;
  private boolean visible, failed;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    web = new WebView(this);
    web.setBackgroundColor(getColor(R.color.lead));
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setUseWideViewPort(true); // the page says itself how wide it is
    settings.setTextZoom(100);
    settings.setMediaPlaybackRequiresUserGesture(false);
    web.addJavascriptInterface(new Object() {
      /** The page calls this when the game has moved on. */
      @JavascriptInterface public void moved() { handler.post(MainActivity.this::stayAwake); }
    }, "TvApp");
    web.setWebViewClient(new Client());

    message = new TextView(this);
    message.setTextColor(getColor(R.color.ivory));
    message.setTextSize(24);
    message.setGravity(Gravity.CENTER);
    message.setPadding(80, 80, 80, 80);
    message.setBackgroundColor(getColor(R.color.lead));

    FrameLayout both = new FrameLayout(this);
    both.addView(web);
    both.addView(message);
    setContentView(both);
    readAddress(getIntent());
  }

  @Override protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    if (readAddress(intent) && visible) load();
  }

  /** The address comes with the start command once, and is remembered. Says whether there was a new one. */
  private boolean readAddress(Intent intent) {
    String given = intent.getStringExtra("address");
    boolean valid = given != null && given.matches("https?://[^/\\s]+/*");
    if (valid) getPreferences(MODE_PRIVATE).edit().putString("address", given.replaceAll("/+$", "")).apply();
    address = getPreferences(MODE_PRIVATE).getString("address", null);
    return valid;
  }

  @Override protected void onStart() { super.onStart(); visible = true; web.onResume(); stayAwake(); load(); }

  /** Away from the app there is no page, so no sound and no connection either. */
  @Override protected void onStop() {
    super.onStop();
    visible = false;
    handler.removeCallbacks(load);
    handler.removeCallbacks(giveUp);
    web.loadUrl("about:blank");
    web.onPause();
  }

  @Override protected void onDestroy() { handler.removeCallbacksAndMessages(null); web.destroy(); super.onDestroy(); }

  @Override public boolean dispatchKeyEvent(KeyEvent event) { stayAwake(); return super.dispatchKeyEvent(event); }

  private void stayAwake() {
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    handler.removeCallbacks(sleep);
    handler.postDelayed(sleep, AWAKE_MS);
  }

  private void load() {
    handler.removeCallbacks(load);
    handler.removeCallbacks(giveUp);
    failed = false;
    if (address == null) { say("This app doesn’t know your server yet.\n\nSee tv-app/README.md for the command that tells it."); return; }
    if (message.getText().length() == 0) say("Opening the game…");
    web.loadUrl(address + "/tv");
    handler.postDelayed(giveUp, PATIENCE_MS);
  }

  private void say(String text) { message.setText(text); message.setVisibility(View.VISIBLE); }

  private void retry() {
    handler.removeCallbacks(giveUp);
    if (!visible) return;
    failed = true;
    say("Can’t reach the game at " + address.replaceFirst("https?://", "") + "\n\nTrying again…");
    handler.removeCallbacks(load);
    handler.postDelayed(load, RETRY_MS);
  }

  private class Client extends WebViewClient {
    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
      Uri to = request.getUrl(), home = Uri.parse(address);
      return !(home.getScheme().equals(to.getScheme()) && home.getAuthority().equals(to.getAuthority())); // stay on our own server
    }
    @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) { if (request.isForMainFrame()) retry(); }
    @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse reply) { if (request.isForMainFrame()) retry(); }
    @Override public void onReceivedSslError(WebView view, SslErrorHandler answer, SslError error) { answer.cancel(); retry(); }
    @Override public void onPageFinished(WebView view, String url) {
      if (failed || !visible || "about:blank".equals(url)) return;
      handler.removeCallbacks(giveUp);
      message.setVisibility(View.GONE);
      web.requestFocus();
    }
    /** The page's own process can be stopped when memory is short. Start afresh instead of closing. */
    @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) { recreate(); return true; }
  }
}
