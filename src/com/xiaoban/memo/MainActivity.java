package com.xiaoban.memo;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * BanNote 外壳：生命周期、WebView、系统 Intent（分享进来 / 选图 / 拍照 / 存图分享）。
 * 具体能力都在旁边的类里：
 *   FileStore —— 数据目录读写
 *   Recorder  —— 录音
 *   HttpKit   —— 网络与 SSE
 * 这里只留「必须 Activity 才能干」的事，Bridge 只做参数搬运。
 */
public class MainActivity extends Activity {

    private WebView wv;
    private FileStore fs;
    private Recorder recorder;
    private HttpKit http;
    private Rss rss;

    /* v3.44.0：写盘队列 / 导入导出 / 图片防盗链都搬去独立类了 */
    private WriteQueue wq;
    private ZipPort zip;
    private Pickers pickers;
    private Keyboard kb;
    private final ImgReferer imgRef = new ImgReferer();

    private String sharedText = null;

    /** 桌面小组件点击带过来的标记（Widgets.tap 写的）。 */
    public static final String EXTRA_WIDGET = "xbWidget";
    private volatile boolean widgetHit = false;

    /** 长按图标快捷方式带过来的动作（res/xml/shortcuts.xml 写的）。 */
    public static final String EXTRA_ACT = "xbAct";
    private volatile String actHit = null;

    private static final int REQ_MIC = 201;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);

        File ext = getExternalFilesDir(null);
        File base = (ext != null) ? ext : getFilesDir();
        /* Android 11 以下没有 ime insets，靠系统自己缩窗口（老办法）。
           这一步必须在 setContentView 之前，晚了不生效。 */
        if (Build.VERSION.SDK_INT < 30) {
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        }

        fs = new FileStore(base);
        recorder = new Recorder(fs.audioDir());
        http = new HttpKit(new HttpKit.Sink() {
            public void postJs(String js) { MainActivity.this.postJs(js); }
        });
        rss = new Rss(new Rss.Sink() {
            public void postJs(String js) { MainActivity.this.postJs(js); }
        });
        wq = new WriteQueue(fs, new WriteQueue.Sink() {
            public void postJs(String js) { MainActivity.this.postJs(js); }
        });
        zip = new ZipPort(this, fs, wq, new ZipPort.Sink() {
            public void postJs(String js) { MainActivity.this.postJs(js); }
        });
        pickers = new Pickers(this, fs, new Pickers.Sink() {
            public void postJs(String js) { MainActivity.this.postJs(js); }
            public void toast(String m) { MainActivity.this.toast(m); }
        });
        kb = new Keyboard(this, new Keyboard.Sink() {
            public void postJs(String js) { MainActivity.this.postJs(js); }
        });

        wv = new WebView(this);
        wv.setBackgroundColor(Color.parseColor("#0b0d12"));
        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setDatabaseEnabled(true);
        wv.setVerticalScrollBarEnabled(false);
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setWebChromeClient(new WebChromeClient() {
            /* 页面里的 console 打到 logcat（标签 XBJS）：调试 JS 时不用连 devtools */
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage cm) {
                android.util.Log.d("XBJS", cm.message() + " @" + cm.lineNumber());
                return true;
            }
        });
        /* 图片防盗链：页面是 file:// 起的，<img> 请求的 Referer 是 "null"，
           量子位这类站直接 403。这里自己带「图片所在域名」的 Referer 取一次；
           取不到就返回 null，交回 WebView 用原来的方式再试。 */
        wv.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                try {
                    String u = req.getUrl().toString();
                    if (u.startsWith("http") && ImgReferer.isImg(u)) return imgRef.fetch(u);
                } catch (Throwable t) {}
                return null;
            }
        });
        wv.addJavascriptInterface(new Bridge(), "XB");
        setContentView(wv);
        /* 每天抓一次信源（HyperOS 可能推迟，打开 App 还会再抓一次兜底） */
        RssJob.schedule(this);
        /* 一开始就让内容延伸到状态栏后面，免得启动那一下顶一条黑边 */
        try {
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        } catch (Exception e) {}

        /* 键盘：不再让系统帮我们 resize / pan（manifest 里改成 adjustNothing），
           这里只把 ime 高度报给网页。界面自己让出这块（CSS 变量 --kb），
           顶上内容一动不动，底下的输入条和工具栏刚好落在键盘上面。 */
        kb.attach(wv);

        handleIntent(getIntent());
        wv.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        postJs("window.__reload && window.__reload(); window.__checkWidget && window.__checkWidget(); window.__checkAct && window.__checkAct()");
    }

    @Override
    protected void onPause() {
        super.onPause();
        // 离开 App 前把还没落盘的改动写完；队列空的时候这一步是 0 成本
        flushWrites(800);
    }

    @Override
    protected void onNewIntent(Intent it) {
        super.onNewIntent(it);
        setIntent(it);
        handleIntent(it);
        postJs("window.__checkShared && window.__checkShared(); window.__checkWidget && window.__checkWidget(); window.__checkAct && window.__checkAct()");
    }

    /* ---------- 图片：带 Referer 重新取（破「Referer 不能是 null」型防盗链） ---------- */

    private void handleIntent(Intent it) {
        if (it == null) return;
        // 点桌面小组件进来：先记下，等页面就绪后由 boot() 里的 checkWidget 开编辑器
        if (it.getIntExtra(EXTRA_WIDGET, 0) == 1) widgetHit = true;
        // 长按图标快捷方式：记下要做的事，页面就绪后由 checkAct 消化
        String act = it.getStringExtra(EXTRA_ACT);
        if (act != null && act.length() > 0) actHit = act;
        if (Intent.ACTION_SEND.equals(it.getAction())) {
            CharSequence cs = it.getCharSequenceExtra(Intent.EXTRA_TEXT);
            CharSequence sb = it.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
            if (cs != null && cs.length() > 0) sharedText = cs.toString();
            // 有的 App 把标题放在 SUBJECT 里、正文只给链接（微信公众号就是只给链接）
            if (sb != null && sb.length() > 0 && sharedText != null
                    && sharedText.indexOf(sb.toString()) < 0) {
                sharedText = sb.toString().trim() + "\n" + sharedText;
            }
        }
    }

    // ================= JS 桥（只搬运参数，逻辑都在 FileStore / Recorder / HttpKit） =================

    public class Bridge {
        /* 网页那边输入框一聚焦就叫一声。600ms 后如果键盘高度还是 0，
           说明这台设备（或这个 ROM）根本不给 ime insets —— 退回 adjustResize，
           让系统自己缩窗口，至少不会把输入框盖住。 */
        @JavascriptInterface
        public void kbProbe() { kb.probe(wv); }

        // ---------- 数据 ----------
        @JavascriptInterface
        public String load() {
            flushWrites(2000);      // 先让挂着的写落地，读到的才是最新的
            return fs.load();
        }

        @JavascriptInterface
        public void save(String line) { fs.save(line); }

        /** 整本重写：只入队，立刻返回；真正的写盘在后台线程里做 */
        @JavascriptInterface
        public boolean rewrite(String all) { queueRewrite(all); return true; }

        /** 等写盘队列清空（导出、导入前快照时用） */
        @JavascriptInterface
        public void flush() { flushWrites(3000); }

        @JavascriptInterface
        public void writeIndex(String md) { fs.writeIndex(md); }

        @JavascriptInterface
        public String readText(String name) { return fs.readText(name); }

        @JavascriptInterface
        public void writeText(String name, String s) { fs.writeText(name, s); }

        @JavascriptInterface
        public boolean appendText(String name, String s) { return fs.appendText(name, s); }

        @JavascriptInterface
        public String dirPath() { return fs.dirPath(); }

        // 状态栏高度（px）：WebView 的 env(safe-area-inset-top) 有时是 0，用它兜底
        @JavascriptInterface
        public int statusBarH() {
            try {
                int id = getResources().getIdentifier("status_bar_height", "dimen", "android");
                return id > 0 ? getResources().getDimensionPixelSize(id) : 0;
            } catch (Exception e) { return 0; }
        }

        // 外观 → 背景：从相册选一张图（kind = 'bg' 背景 / 'card' 卡片）
        @JavascriptInterface
        public void pickPic(final String kind) { pickers.pickBg(kind); }

        // 主题：状态栏/导航栏跟着换色（darkIcon = 浅色底用深图标）
        @JavascriptInterface
        public void setBars(final String color, final boolean darkIcon) {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        int c = Color.parseColor(color);
                        /* 状态栏透明、内容铺到它后面（背景图才能顶到边），
                           图标颜色还是按主题来；导航栏保持主题色，不然底部会露出窗口黑底 */
                        getWindow().setStatusBarColor(Color.TRANSPARENT);
                        getWindow().setNavigationBarColor(c);
                        if (wv != null) wv.setBackgroundColor(c);
                        View dv = getWindow().getDecorView();
                        int f = dv.getSystemUiVisibility();
                        f |= View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
                        int LIGHT_STATUS = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        int LIGHT_NAV = 0x00000010; // SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR (API 26)
                        if (darkIcon) { f |= LIGHT_STATUS | LIGHT_NAV; }
                        else { f &= ~(LIGHT_STATUS | LIGHT_NAV); }
                        dv.setSystemUiVisibility(f);
                    } catch (Exception e) {}
                }
            });
        }

        // 设置 → 关于：显示版本号
        @JavascriptInterface
        public String ver() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public void delFile(String rel) { fs.delete(rel); }

        // ---------- 导入 / 导出 ----------
        @JavascriptInterface
        public void pickZip() { pickers.pickZip(); }

        @JavascriptInterface
        public void pickExport() { pickers.pickExport(); }

        @JavascriptInterface
        public String listFiles(String rel) { return fs.listJson(rel); }

        @JavascriptInterface
        public String readRel(String rel) { return fs.readRel(rel); }

        /** [{f:"import/file/a.jpg", t:"img/f1.jpg"}] → 成功条数 */
        @JavascriptInterface
        public int moveFiles(String jsonList) {
            int ok = 0;
            try {
                JSONArray a = new JSONArray(jsonList == null ? "[]" : jsonList);
                for (int i = 0; i < a.length(); i++) {
                    JSONObject o = a.optJSONObject(i);
                    if (o == null) continue;
                    if (fs.copy(o.optString("f"), o.optString("t"))) ok++;
                }
            } catch (Exception e) {}
            return ok;
        }

        @JavascriptInterface
        public void clearDir(String rel) { fs.clear(rel); }

        /** 只为了抓网页标题：JS 传 reqId，抓完回调 window.__onTitle(reqId, title) */
        @JavascriptInterface
        public void fetchTitle(String reqId, String url) { http.title(reqId, url); }

        /** 抓网页正文：抓完回调 window.__onArticle(reqId, code, text, err) */
        @JavascriptInterface
        public void fetchArticle(String reqId, String url) { http.article(reqId, url); }

        /** 写数据目录里的相对路径（自动建父目录），正文存 article/<笔记id>.txt */
        @JavascriptInterface
        public void writeRel(String rel, String s) { fs.writeRel(rel, s); }

        @JavascriptInterface
        public String audioPath(String rel) { return "file://" + fs.dirPath() + "/" + rel; }

        // ---------- 分享进来 ----------
        @JavascriptInterface
        public String shared() {
            String t = sharedText;
            sharedText = null;
            return t == null ? "" : t;
        }

        // ---------- 桌面小组件 ----------
        /** 是不是从小组件点进来的（读一次就清掉，避免重复开编辑器）。 */
        @JavascriptInterface
        public boolean widgetHit() {
            boolean v = widgetHit;
            widgetHit = false;
            return v;
        }

        /** 长按图标快捷方式的动作（new/search/random/insight），读一次就清。 */
        @JavascriptInterface
        public String actHit() {
            String v = actHit;
            actHit = null;
            return v;
        }

        /** 数据变了让桌面上的小组件重画一遍（Widgets 里挑有空的那几个）。 */
        @JavascriptInterface
        public void refreshWidgets() {
            runOnUiThread(new Runnable() {
                public void run() {
                    try { Widgets.refreshAll(MainActivity.this); } catch (Exception e) { }
                }
            });
        }

        // ---------- 图片 ----------
        @JavascriptInterface
        public void pickImage() { pickers.pickImage(); }

        @JavascriptInterface
        public void takePhoto() { pickers.takePhoto(); }

        @JavascriptInterface
        public void shareImage(final String dataUrl) { pickers.shareImage(dataUrl); }

        @JavascriptInterface
        public void saveImage(final String dataUrl) { pickers.saveImage(dataUrl); }

        // ---------- 剪切板 / 提示 ----------
        @JavascriptInterface
        public void copy(String t) {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("memo", t == null ? "" : t));
                toast("已复制");
            } catch (Exception e) {
                toast("复制失败");
            }
        }

        /** 正文里的链接点一下：交给系统浏览器/对应 App 打开（知乎这类抓不到正文的也能去看原文） */
        @JavascriptInterface
        public void openUrl(final String url) {
            if (url == null || url.length() == 0) return;
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        Uri u = Uri.parse(url);
                        String s = u.getScheme();
                        if (s == null || !(s.equals("http") || s.equals("https"))) {
                            toast("这个链接打不开");
                            return;
                        }
                        Intent i = new Intent(Intent.ACTION_VIEW, u);
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                    } catch (Exception e) {
                        toast("没有能打开这个链接的 App");
                    }
                }
            });
        }

        @JavascriptInterface
        public void toast(final String m) {
            runOnUiThread(new Runnable() {
                public void run() {
                    Toast.makeText(MainActivity.this, m, Toast.LENGTH_SHORT).show();
                }
            });
        }

        // ---------- 录音 ----------
        @JavascriptInterface
        public boolean hasMic() {
            return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public void askMic() {
            runOnUiThread(new Runnable() {
                public void run() {
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                }
            });
        }

        @JavascriptInterface
        public boolean startRec() {
            if (recorder.isActive()) return true;
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
            boolean ok = recorder.start(MainActivity.this);
            if (!ok) toast("录音失败：" + recorder.lastError());
            return ok;
        }

        @JavascriptInterface
        public void pauseRec() { recorder.pause(); }

        @JavascriptInterface
        public void resumeRec() { recorder.resume(); }

        @JavascriptInterface
        public int amplitude() { return recorder.amplitude(); }

        @JavascriptInterface
        public String stopRec() { return recorder.stop(); }

        // ---------- AI 网络 ----------
        @JavascriptInterface
        public void aiPost(String reqId, String url, String headers, String body) {
            http.post(reqId, url, headers, body);
        }

        @JavascriptInterface
        public void aiGet(String reqId, String url, String headers) {
            http.get(reqId, url, headers);
        }

        @JavascriptInterface
        public void aiStream(String reqId, String url, String headers, String body) {
            http.stream(reqId, url, headers, body);
        }

        @JavascriptInterface
        public void aiPing(String reqId, String url) {
            http.ping(reqId, url);
        }

        // ---------- 资讯（RSS） ----------
        @JavascriptInterface
        public void rssFetch(String reqId, String url) { rss.fetch(reqId, url, null); }

        @JavascriptInterface
        public void rssFetch(String reqId, String url, String imgBase) { rss.fetch(reqId, url, imgBase); }

        @JavascriptInterface
        public void rssArticle(String reqId, String url) { rss.article(reqId, url); }

    }

    // ================= 图片与系统界面 =================

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == Pickers.REQ_ZIP) {
            if (res != RESULT_OK || data == null || data.getData() == null) {
                postJs("window.__onZip && window.__onZip(0,'','取消了')");
                return;
            }
            zip.importZip(data.getData());
            return;
        }
        if (req == Pickers.REQ_EXPORT) {
            if (res != RESULT_OK || data == null || data.getData() == null) {
                postJs("window.__onExport && window.__onExport(0,'取消了')");
                return;
            }
            zip.exportZip(data.getData());
            return;
        }
        pickers.onResult(req, res, data);
    }

    /** 选来的图缩到长边 1600、压一遍再存，别让一张 8MB 的照片拖慢背景 */

    // ================= 导入 / 导出（zip 都在后台线程跑，完了回调 JS） =================

    // ================= 生命周期杂项 =================

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] grants) {
        super.onRequestPermissionsResult(req, perms, grants);
        if (req == REQ_MIC) {
            boolean ok = grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED;
            postJs("window.__micResult && window.__micResult(" + (ok ? "1" : "0") + ")");
        }
    }

    @Override
    public void onBackPressed() {
        if (wv == null) {
            super.onBackPressed();
            return;
        }
        wv.evaluateJavascript("window.__handleBack && window.__handleBack()", new android.webkit.ValueCallback<String>() {
            public void onReceiveValue(String v) {
                if (v == null || v.contains("false")) {
                    runOnUiThread(new Runnable() {
                        public void run() { finish(); }
                    });
                }
            }
        });
    }

    private void toast(final String m) {
        runOnUiThread(new Runnable() {
            public void run() {
                Toast.makeText(MainActivity.this, m, Toast.LENGTH_SHORT).show();
            }
        });
    }

    /* ---------- 写盘队列 ---------- */

    private void queueRewrite(final String all) { wq.queue(all); }

    /** 等队列清空。队列本来就空时立即返回。 */
    public void flushWrites(long maxMs) { wq.flush(maxMs); }

    private void postJs(final String js) {
        if (wv == null) return;
        wv.post(new Runnable() {
            public void run() { wv.evaluateJavascript(js, null); }
        });
    }
}
