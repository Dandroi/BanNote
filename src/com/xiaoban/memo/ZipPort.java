package com.xiaoban.memo;

import android.app.Activity;
import android.net.Uri;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * 备份的导入 / 导出（v3.0.x 起在 MainActivity，v3.44.0 搬出来）。
 *
 * 导入认两种包：自家 BanNote 备份（根上有 memo.jsonl，可能套一层文件夹）
 * 和 flomo 导出的 html（挑最大的那个 html）。结果都走 window.__onZip 回给网页。
 * 导出前必须先让写盘队列落完，不然打包的是旧内容。
 *
 * 故意不进的：ai.json（含 API Key）、undo.json / feed-job.json /
 * memo.before-import.jsonl（临时现场，换设备带过去没意义）。
 */
public class ZipPort {

    public interface Sink { void postJs(String js); }

    private final Activity act;
    private final FileStore fs;
    private final WriteQueue wq;
    private final Sink sink;

    public ZipPort(Activity act, FileStore fs, WriteQueue wq, Sink sink) {
        this.act = act;
        this.fs = fs;
        this.wq = wq;
        this.sink = sink;
    }

    public void importZip(final Uri u) {
        new Thread(new Runnable() {
            public void run() {
                try {
                    File dir = fs.importDir();
                    fs.clear("import");
                    dir.mkdirs();
                    String dp = dir.getCanonicalPath();
                    ZipInputStream zin = new ZipInputStream(new BufferedInputStream(act.getContentResolver().openInputStream(u)));
                    ZipEntry e;
                    String html = null;
                    long htmlSize = 0;
                    // 自家备份里根上有个 memo.jsonl，看到它就按 BanNote 备份走
                    String memoFile = null;
                    long memoSize = 0;
                    int n = 0;
                    long total = 0;
                    byte[] buf = new byte[16384];
                    while ((e = zin.getNextEntry()) != null) {
                        String name = e.getName().replace('\\', '/');
                        if (e.isDirectory() || name.indexOf("..") >= 0) continue;
                        if (name.startsWith("__MACOSX")) continue;
                        File out = new File(dir, name);
                        String cp = out.getCanonicalPath();
                        if (!cp.startsWith(dp + File.separator)) continue;
                        File p = out.getParentFile();
                        if (p != null && !p.exists()) p.mkdirs();
                        FileOutputStream fos = new FileOutputStream(out);
                        int k;
                        while ((k = zin.read(buf)) > 0) {
                            fos.write(buf, 0, k);
                            total += k;
                        }
                        fos.close();
                        // 正片那个 html 最大，拿它
                        if (name.toLowerCase().endsWith(".html") && out.length() > htmlSize) {
                            html = name;
                            htmlSize = out.length();
                        }
                        // BanNote 自家备份：找 memo.jsonl（可能包了一层文件夹）
                        if ((name.equals("memo.jsonl") || name.endsWith("/memo.jsonl"))
                                && out.length() > memoSize) {
                            memoFile = name;
                            memoSize = out.length();
                        }
                        if (++n > 20000 || total > 400L * 1024 * 1024) break;
                    }
                    zin.close();
                    if (memoFile != null) {
                        // 有 memo.jsonl 就是 BanNote 自家备份，优先于 flomo 的 html
                        sink.postJs("window.__onZip && window.__onZip(1," + jsq(memoFile) + ",'','ban')");
                    } else if (html == null) {
                        sink.postJs("window.__onZip && window.__onZip(0,'','压缩包里既没有 flomo 的 html，也没有 BanNote 的 memo.jsonl')");
                    } else {
                        sink.postJs("window.__onZip && window.__onZip(1," + jsq(html) + ",'','flomo')");
                    }
                } catch (Exception ex) {
                    sink.postJs("window.__onZip && window.__onZip(0,''," + jsq(String.valueOf(ex.getMessage())) + ")");
                }
            }
        }).start();
    }

    public void exportZip(final Uri u) {
        new Thread(new Runnable() {
            public void run() {
                ZipOutputStream zos = null;
                try {
                    wq.flush(3000);       // 打包的必须是已经落盘的最新版本
                    zos = new ZipOutputStream(act.getContentResolver().openOutputStream(u));
                    addOne(zos, "memo.jsonl");
                    addOne(zos, "index.md");
                    addOne(zos, "meta.json");
                    addOne(zos, "profile.json");
                    addOne(zos, "insights.json");
                    addOne(zos, "types.json");
                    addOne(zos, "prompts.json");   // 提示词库（自己改过 / 加过的）
                    addOne(zos, "settle.json");    // AI 沉淀：推荐候选 + 旧版快照
                    addOne(zos, "chats.json");     // 继续聊的对话
                    addOne(zos, "dialogs.json");   // 通用对话会话
                    addOne(zos, "feed.json");      // 信源 + 缓存 + 今日精选
                    addOne(zos, "draft.json");     // 编辑器草稿
                    addOne(zos, "gloss.json");     // 解释过的概念（划线用）
                    addDir(zos, "img");
                    addDir(zos, "audio");
                    addDir(zos, "bg");       // 主题背景图
                    addDir(zos, "article");  // 抓下来的网页正文 article/<笔记id>.txt
                    addOne(zos, "ui.json");  // 主题 / 背景 / 显示大小
                    zos.close();
                    sink.postJs("window.__onExport && window.__onExport(1,'')");
                } catch (Exception ex) {
                    try { if (zos != null) zos.close(); } catch (Exception ex2) {}
                    sink.postJs("window.__onExport && window.__onExport(0," + jsq(String.valueOf(ex.getMessage())) + ")");
                }
            }
        }).start();
    }

    private void addOne(ZipOutputStream zos, String rel) throws Exception {
        File f = fs.sub(rel);
        if (f == null || !f.isFile()) return;
        zos.putNextEntry(new ZipEntry(rel));
        FileInputStream in = new FileInputStream(f);
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) zos.write(buf, 0, n);
        in.close();
        zos.closeEntry();
    }

    private void addDir(ZipOutputStream zos, String rel) throws Exception {
        File d = fs.sub(rel);
        if (d == null || !d.isDirectory()) return;
        File[] arr = d.listFiles();
        if (arr == null) return;
        for (File f : arr) {
            if (f.isFile()) addOne(zos, rel + "/" + f.getName());
        }
    }

    static String jsq(String s) {
        try { return JSONObject.quote(s); } catch (Exception e) { return "\"\""; }
    }
}
