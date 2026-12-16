package com.xiaoban.memo;

import android.content.Context;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.util.Calendar;

/**
 * 小组件要用的那一点数据：最近一条写了什么、多久以前、今天写了几条。
 *
 * 边界：只读 memo.jsonl（和 FileStore 同一个文件），绝不写、不改、不碰别的文件。
 * 缓存：文件没变（路径 + 长度 + mtime 都没动）就直接返回上次的结果。
 */
public final class WData {

    /** 一次读取的结果（构造后不再变）。 */
    public static final class Snap {
        public final int total;
        public final int today;
        public final long lastTs;
        public final String lastText;

        Snap(int total, int today, long lastTs, String lastText) {
            this.total = total;
            this.today = today;
            this.lastTs = lastTs;
            this.lastText = lastText == null ? "" : lastText;
        }
    }

    private static String cacheKey = "";
    private static Snap cache = null;

    private WData() {}

    public static Snap snap(Context c) {
        File f = file(c);
        String key = f.getAbsolutePath() + "|" + f.length() + "|" + f.lastModified();
        if (cache != null && key.equals(cacheKey)) return cache;
        Snap s = read(f);
        cacheKey = key;
        cache = s;
        return s;
    }

    /** 和 FileStore 的目录规则保持一致：外部私有目录优先。 */
    static File file(Context c) {
        File ext = c.getExternalFilesDir(null);
        File base = (ext != null) ? ext : c.getFilesDir();
        return new File(base, "memo.jsonl");
    }

    private static Snap read(File f) {
        int total = 0, today = 0;
        long lastTs = 0;
        String lastText = "";
        long dayStart = startOfToday();
        BufferedReader r = null;
        try {
            r = new BufferedReader(new InputStreamReader(new FileInputStream(f), "UTF-8"));
            String line;
            while ((line = r.readLine()) != null) {
                line = line.trim();
                if (line.length() == 0) continue;
                JSONObject o;
                try { o = new JSONObject(line); } catch (Exception e) { continue; }
                total++;
                long mt = o.optLong("mt", 0);
                if (mt <= 0) mt = o.optLong("ts", 0);
                if (mt >= dayStart) today++;
                if (mt > lastTs) {
                    lastTs = mt;
                    lastText = o.isNull("text") ? "" : o.optString("text", "");
                }
            }
        } catch (Exception e) {
            // 文件还没建、或者读不了：当成空库，小组件只显示默认文案
        } finally {
            if (r != null) try { r.close(); } catch (Exception e) { }
        }
        return new Snap(total, today, lastTs, preview(lastText));
    }

    static long startOfToday() {
        Calendar c = Calendar.getInstance();
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    /** 把一条笔记压成能塞进一格的一行：去双链壳、去网址、去 md 符号、取开头。 */
    static String preview(String raw) {
        if (raw == null) return "";
        String s = raw;
        s = s.replaceAll("\\[\\[([^\\]|]*)\\|[^\\]]*\\]\\]", "$1"); // [[标题|id]] → 标题
        s = s.replaceAll("https?://\\S+", " ");
        s = s.replaceAll("[#*`>]+", " ");
        s = s.replaceAll("\\s+", " ").trim();
        if (s.length() > 24) s = s.substring(0, 24) + "…";
        return s;
    }

    /** 现在该用哪张表情。优先级：太久没写 > 今天写得多 > 一天里的时段。 */
    public static String mood(Context c) {
        Snap s = snap(c);
        long now = System.currentTimeMillis();
        if (s.lastTs > 0 && now - s.lastTs > 3 * 86400000L) return "away";
        if (s.today >= 3) return "busy";
        int h = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        if (h >= 22 || h < 6) return "night";
        if (h < 11) return "morning";
        if (h < 18) return "day";
        return "evening";
    }

    /** 人话时间：刚刚 / 22 分钟前 / 3 小时前 / 2 天前。 */
    public static String ago(long ts) {
        if (ts <= 0) return "还没写过";
        long d = System.currentTimeMillis() - ts;
        if (d < 0) d = 0;
        if (d < 60000L) return "刚刚";
        if (d < 3600000L) return (d / 60000L) + " 分钟前";
        if (d < 86400000L) return (d / 3600000L) + " 小时前";
        long days = d / 86400000L;
        if (days < 30) return days + " 天前";
        if (days < 365) return (days / 30) + " 个月前";
        return (days / 365) + " 年前";
    }
}
