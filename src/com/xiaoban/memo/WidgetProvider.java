package com.xiaoban.memo;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/**
 * 小组件的入口壳子。Android 只认 AppWidgetProvider 这一层，而且每个桌面组件
 * 必须是一个独立的 receiver —— 1×1 的两个样式尺寸完全一样，没法靠尺寸区分，
 * 所以只能一类型一个子类。
 *
 * 这里除了「我是哪种」之外什么都不做，画什么、读什么全在 Widgets / WData。
 */
public class WidgetProvider extends AppWidgetProvider {

    protected int kind() { return Widgets.KIND_A; }

    @Override
    public void onUpdate(Context c, AppWidgetManager mgr, int[] ids) {
        Widgets.update(c, mgr, ids, kind());
    }

    /** 1×1 极简。 */
    public static class A extends WidgetProvider {
        protected int kind() { return Widgets.KIND_A; }
    }

    /** 1×1 带最近一条。 */
    public static class B extends WidgetProvider {
        protected int kind() { return Widgets.KIND_B; }
    }

    /** 2×1 横条。 */
    public static class C extends WidgetProvider {
        protected int kind() { return Widgets.KIND_C; }
    }
}
