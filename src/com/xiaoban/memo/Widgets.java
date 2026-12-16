package com.xiaoban.memo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/**
 * 小组件的绘制层：全项目只有这里知道「一个小组件长什么样」。
 *
 * 分工：
 *   WidgetProvider —— Android 要求的入口壳子，只转发 onUpdate
 *   Widgets        —— 拼 RemoteViews、挂点击（本文件）
 *   WData          —— 要显示什么数据
 *
 * 加新样式只需要：KIND_* 加一个、layoutOf 加一行、build 里加个分支、
 * WidgetProvider 加一个几行的内部类、manifest 注册一次。
 */
public final class Widgets {

    public static final int KIND_A = 1; // 1×1 极简
    public static final int KIND_B = 2; // 1×1 带最近一条
    public static final int KIND_C = 3; // 2×1 横条

    private static final int REQ_TAP = 0x5B01;

    private Widgets() {}

    static int layoutOf(int kind) {
        if (kind == KIND_B) return R.layout.widget_b;
        if (kind == KIND_C) return R.layout.widget_c;
        return R.layout.widget_a;
    }

    /** AppWidgetProvider.onUpdate 过来的地方。 */
    public static void update(Context c, AppWidgetManager mgr, int[] ids, int kind) {
        if (ids == null || ids.length == 0) return;
        RemoteViews v = build(c, kind);
        for (int id : ids) mgr.updateAppWidget(id, v);
    }

    public static RemoteViews build(Context c, int kind) {
        RemoteViews v = new RemoteViews(c.getPackageName(), layoutOf(kind));

        if (kind == KIND_B) {
            WData.Snap s = WData.snap(c);
            v.setImageViewResource(R.id.wbPic, faceOf(c, false));
            v.setTextViewText(R.id.wbWhen, s.lastTs > 0 ? WData.ago(s.lastTs) : "");
        } else if (kind == KIND_C) {
            v.setImageViewResource(R.id.wcPic, faceOf(c, true));
        } else {
            v.setImageViewResource(R.id.waPic, faceOf(c, false));
        }
        v.setOnClickPendingIntent(R.id.wRoot, tap(c));
        return v;
    }

    /** 心情 → 表情图。宽版（2×1）是另一套构图，所以分两个 id。 */
    static int faceOf(Context c, boolean wide) {
        String m = WData.mood(c);
        if ("morning".equals(m)) return wide ? R.drawable.wg_face_morning_w : R.drawable.wg_face_morning;
        if ("evening".equals(m)) return wide ? R.drawable.wg_face_evening_w : R.drawable.wg_face_evening;
        if ("night".equals(m))   return wide ? R.drawable.wg_face_night_w   : R.drawable.wg_face_night;
        if ("away".equals(m))    return wide ? R.drawable.wg_face_away_w    : R.drawable.wg_face_away;
        if ("busy".equals(m))    return wide ? R.drawable.wg_face_busy_w    : R.drawable.wg_face_busy;
        return wide ? R.drawable.wg_face_day_w : R.drawable.wg_face_day;
    }

    /** 点小组件 = 打开 App 并直接进编辑器（MainActivity 认 xbWidget 这个 extra）。 */
    private static PendingIntent tap(Context c) {
        Intent it = new Intent(c, MainActivity.class);
        it.setAction(Intent.ACTION_MAIN);
        it.addCategory(Intent.CATEGORY_LAUNCHER);
        it.putExtra(MainActivity.EXTRA_WIDGET, 1);
        it.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, REQ_TAP, it,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** App 里的数据变了，主动把桌面上的三个都刷一遍（没有实例的直接跳过）。 */
    public static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        Class<?>[] cls = { WidgetProvider.A.class, WidgetProvider.B.class, WidgetProvider.C.class };
        int[] kinds = { KIND_A, KIND_B, KIND_C };
        for (int i = 0; i < cls.length; i++) {
            ComponentName cn = new ComponentName(c, cls[i]);
            int[] ids = m.getAppWidgetIds(cn);
            if (ids != null && ids.length > 0) update(c, m, ids, kinds[i]);
        }
    }
}
