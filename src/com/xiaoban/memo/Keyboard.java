package com.xiaoban.memo;

import android.app.Activity;
import android.os.Build;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.WebView;

/**
 * 键盘高度（v3.21.10~3.21.14 在 MainActivity，v3.44.0 搬出来）。
 *
 * 约定：manifest 里是 adjustNothing，这里只把 ime 高度报给网页（window.__kb），
 * 界面自己让出这块（CSS 变量 --kb），顶上内容一动不动。
 *
 * 通用性三层：
 *   ① Android 11+ 用 ime insets；
 *   ② 老系统没这接口 —— 由 MainActivity 在 setContentView 之前就切 adjustResize；
 *   ③ 新系统但这个 ROM 不派发 ime —— probe() 2.1 秒后还没见到高度就退回 adjustResize。
 *      只要这台设备成功报过一次高度（seen），就永远不再探测、也不退回。
 */
public class Keyboard {

    public interface Sink { void postJs(String js); }

    private final Activity act;
    private final Sink sink;

    private int lastKb = -1;      // 上一次报给网页的键盘高度（物理像素）
    private boolean fallback = false;
    private boolean probing = false;
    private boolean seen = false;

    public Keyboard(Activity act, Sink sink) {
        this.act = act;
        this.sink = sink;
    }

    public void attach(final WebView wv) {
        if (Build.VERSION.SDK_INT < 30) return;
        wv.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                int ime = insets.getInsets(WindowInsets.Type.ime()).bottom;
                int nav = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
                int kb = Math.max(0, ime - nav);
                if (kb > 0) {
                    seen = true;
                    if (fallback) {           // 之前误判过，这里自己纠回来
                        fallback = false;
                        android.util.Log.i("xbkb", "ime is back, use insets again");
                    }
                }
                if (kb != lastKb) {
                    lastKb = kb;
                    android.util.Log.i("xbkb", "ime=" + ime + " nav=" + nav + " kb=" + kb);
                    sink.postJs("window.__kb && window.__kb(" + kb + ")");
                }
                return insets;
            }
        });
        wv.requestApplyInsets();
    }

    /** 网页那边输入框一聚焦就叫一声。600ms 后如果键盘高度还是 0，
        说明这台设备（或这个 ROM）根本不给 ime insets —— 退回 adjustResize。 */
    public void probe(final WebView wv) {
        if (Build.VERSION.SDK_INT < 30 || fallback || probing) return;
        if (seen) return;
        probing = true;
        step(wv, 0);
    }

    private void step(final WebView wv, final int n) {
        wv.postDelayed(new Runnable() {
            public void run() {
                if (fallback || lastKb > 0) { probing = false; return; }
                if (n < 2) { step(wv, n + 1); return; }   // 键盘慢的机器多等两轮
                probing = false;
                fallback = true;
                act.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
                android.util.Log.i("xbkb", "no ime insets after 2.1s, fallback to adjustResize");
                sink.postJs("window.__kb && window.__kb(0)");
            }
        }, 700);
    }
}
