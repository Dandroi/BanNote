package com.xiaoban.memo;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;

/**
 * 每天自动抓一次信源。
 *
 * 只读 feed.json（信源列表），把抓到的条目写进 feed-job.json；
 * 主程序打开资讯页时再合并进正式数据、删掉这个文件。
 * 这样后台任务和网页端不会同时改写同一份文件。
 *
 * 说明：HyperOS 会推迟甚至放弃后台任务，准点靠不住；
 * 真正的兜底是「打开 App 就抓一次」，这个 Job 只是补充。
 */
public class RssJob extends JobService {

    private static final int JOB_ID = 8721;
    private static final long DAY = 24L * 3600 * 1000;

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(new Runnable() {
            public void run() {
                try { runOnce(RssJob.this); } catch (Exception e) {}
                jobFinished(params, false);
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) { return false; }

    public static void schedule(Context ctx) {
        try {
            JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            if (js.getPendingJob(JOB_ID) != null) return;
            JobInfo ji = new JobInfo.Builder(JOB_ID, new ComponentName(ctx, RssJob.class))
                    .setPeriodic(DAY, 2 * 3600 * 1000L)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPersisted(true)
                    .build();
            js.schedule(ji);
        } catch (Exception e) {}
    }

    /** 抓所有开着的信源，把结果合并进 feed-job.json */
    public static int runOnce(Context ctx) {
        File base = ctx.getExternalFilesDir(null);
        if (base == null) base = ctx.getFilesDir();
        FileStore fs = new FileStore(base);

        String raw = fs.readText("feed.json");
        if (raw == null || raw.length() == 0) return 0;

        JSONObject feedCfg;
        try { feedCfg = new JSONObject(raw); } catch (Exception e) { return 0; }
        JSONArray feeds = feedCfg.optJSONArray("feeds");
        if (feeds == null || feeds.length() == 0) return 0;

        JSONArray items = new JSONArray();
        JSONObject errs = new JSONObject();
        java.util.HashSet<String> seen = new java.util.HashSet<String>();

        /* 上一轮没被主程序取走的，先带进来 */
        try {
            String old = fs.readText("feed-job.json");
            if (old != null && old.length() > 0) {
                JSONArray oa = new JSONObject(old).optJSONArray("items");
                if (oa != null) for (int i = 0; i < oa.length(); i++) {
                    JSONObject o = oa.optJSONObject(i);
                    if (o == null) continue;
                    String k = o.optString("f") + "|" + o.optString("id");
                    if (seen.add(k)) items.put(o);
                }
            }
        } catch (Exception e) {}

        for (int i = 0; i < feeds.length() && i < 20; i++) {
            JSONObject f = feeds.optJSONObject(i);
            if (f == null) continue;
            if (!f.optBoolean("on", true)) continue;
            String id = f.optString("id"), url = f.optString("url");
            if (id.length() == 0 || url.length() == 0) continue;
            try {
                JSONObject r = Rss.fetchSync(url, f.optString("ib", ""));
                JSONArray arr = r.optJSONArray("items");
                if (arr == null) continue;
                for (int j = 0; j < arr.length(); j++) {
                    JSONObject o = arr.optJSONObject(j);
                    if (o == null) continue;
                    String k = id + "|" + o.optString("id");
                    if (!seen.add(k)) continue;
                    o.put("f", id);
                    o.put("got", System.currentTimeMillis());
                    items.put(o);
                }
                f.put("lastOk", System.currentTimeMillis());
                f.remove("err");
            } catch (Exception e) {
                try { errs.put(id, e.getClass().getSimpleName()); } catch (Exception e2) {}
            }
        }

        /* 别让文件无限长，按时间留最近的 600 条 */
        JSONArray out = new JSONArray();
        int n = items.length();
        int from = Math.max(0, n - 600);
        for (int i = from; i < n; i++) out.put(items.optJSONObject(i));

        /* 注意：不要回写 feed.json。那个文件归主程序管，
           两边同时写会把信源列表冲掉。抓取状态放 feed-job.json 里带给前端。 */
        try {
            JSONObject pack = new JSONObject();
            pack.put("ts", System.currentTimeMillis());
            JSONArray arr = new JSONArray();
            for (int i = 0; i < feeds.length(); i++) {
                JSONObject f = feeds.optJSONObject(i);
                if (f == null) continue;
                JSONObject o = new JSONObject();
                o.put("id", f.optString("id"));
                o.put("ok", f.optLong("lastOk", 0));
                arr.put(o);
            }
            pack.put("feeds", arr);
            String old = fs.readText("feed-job.json");
            JSONObject merged = old != null && old.length() > 0 ? new JSONObject(old) : new JSONObject();
            merged.put("ts", System.currentTimeMillis());
            merged.put("items", out);
            merged.put("errs", errs);
            merged.put("feeds", arr);
            fs.writeText("feed-job.json", merged.toString());
        } catch (Exception e) {}

        return out.length();
    }
}
