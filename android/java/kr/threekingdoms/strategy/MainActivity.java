package kr.threekingdoms.strategy;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Collections;

/**
 * 앱 안에 담은 웹 게임(assets/www)을 화면 가득 띄운다. 인터넷 없이 돌아간다.
 * 게임 쪽 연결은 src/app/native.ts에 있다.
 */
public class MainActivity extends Activity {
    /** 앱 안의 파일에만 쓰도록 구글이 비워 둔 주소. 저장이 이 주소에 묶이므로 바꾸면 저장한 판이 사라진다 */
    private static final String HOST = "appassets.androidplatform.net";
    private static final int OPEN_FILE = 1;
    private static final int SAVE_FILE = 2;

    private WebView web;
    private ValueCallback<Uri[]> opening;
    private long backAt;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        web.setBackgroundColor(0xff2b2520);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100); // 휴대폰의 큰 글씨 설정 때문에 화면이 밀리지 않게
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }

    /** 열린 창을 하나씩 닫고, 닫을 것이 없으면 두 번 눌러 나간다 */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.__appBack && window.__appBack())", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if ("true".equals(handled)) return;
                long now = System.currentTimeMillis();
                if (now - backAt < 2000) {
                    moveTaskToBack(true);
                    return;
                }
                backAt = now;
                toast("한 번 더 누르면 나가요");
            }
        });
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    private File draft() {
        return new File(getCacheDir(), "export.json");
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == OPEN_FILE && opening != null) {
            opening.onReceiveValue(uri == null ? null : new Uri[] {uri});
            opening = null;
        }
        if (request == SAVE_FILE && uri != null) {
            try (InputStream in = new FileInputStream(draft()); OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                toast("파일로 내보냈어요");
            } catch (IOException | RuntimeException e) {
                toast("파일로 내보내지 못했어요");
            }
        }
    }

    /** 게임이 부르는 것. 다른 스레드에서 불린다 */
    private class Bridge {
        @JavascriptInterface
        public void saveFile(final String name, String text) {
            boolean ok = true;
            try (OutputStream out = new FileOutputStream(draft())) {
                out.write(text.getBytes("UTF-8"));
            } catch (IOException e) {
                ok = false;
            }
            final boolean ready = ok;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (!ready) {
                        toast("파일로 내보내지 못했어요");
                        return;
                    }
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("application/json");
                    i.putExtra(Intent.EXTRA_TITLE, name);
                    ask(i, SAVE_FILE);
                }
            });
        }
    }

    private boolean ask(Intent i, int request) {
        try {
            startActivityForResult(i, request);
            return true;
        } catch (ActivityNotFoundException e) {
            toast("파일을 고르는 앱이 없어요");
            return false;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (opening != null) opening.onReceiveValue(null);
            opening = cb;
            // 메신저로 옮긴 파일은 종류가 json으로 안 잡히기도 해서 모두 보여 준다. 저장 파일인지는 게임이 확인한다
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            if (!ask(i, OPEN_FILE)) {
                opening = null;
                return false;
            }
            return true;
        }
    }

    private class Client extends WebViewClient {
        /** 앱 안의 파일만 준다. 다른 주소는 받지 않는다 */
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
            Uri url = req.getUrl();
            if (!"https".equals(url.getScheme()) && !"http".equals(url.getScheme())) return null; // data:, blob:
            if (!HOST.equals(url.getHost())) return missing();
            String path = url.getPath();
            if (path == null || path.isEmpty() || path.equals("/")) path = "/index.html";
            try {
                String type = mime(path);
                boolean text = type.startsWith("text/") || type.endsWith("json") || type.endsWith("svg+xml");
                return new WebResourceResponse(type, text ? "utf-8" : null, getAssets().open("www" + path));
            } catch (IOException e) {
                return missing();
            }
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                    Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        // 안드로이드 7에 생긴 메서드라, 6의 android.jar로 빌드하면 @Override를 붙일 수 없다. 휴대폰에서는 그대로 불린다
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
            return !HOST.equals(req.getUrl().getHost());
        }
    }

    /** 모듈 스크립트는 종류가 정확해야 돌아간다. 휴대폰마다 다른 표에 맡기지 않고 게임이 쓰는 것은 직접 적는다 */
    private static String mime(String path) {
        String ext = path.substring(path.lastIndexOf('.') + 1);
        switch (ext) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "svg": return "image/svg+xml";
            case "webp": return "image/webp";
            case "jpg": return "image/jpeg";
            case "png": return "image/png";
            case "woff2": return "font/woff2";
            default:
                String t = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                return t == null ? "application/octet-stream" : t;
        }
    }
}
