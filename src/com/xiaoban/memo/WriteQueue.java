package com.xiaoban.memo;

/**
 * 整本笔记重写的写盘队列（v3.38.0 起在 MainActivity，v3.44.0 搬出来）。
 *
 * 为什么不直接写：整本笔记是几百 KB 的全量写，JS 那边等着磁盘等于白卡一帧。
 * 这里只留一个「最新待写内容」槽位，后面的覆盖前面的（都是全量快照，安全），
 * 由一条单独线程慢悠悠写；导出、切后台、读文件之前先 {@link #flush} 一下。
 */
public class WriteQueue {

    public interface Sink {
        /** 写失败时告诉网页一声（toast + App.State.saveErr） */
        void postJs(String js);
    }

    private final FileStore fs;
    private final Sink sink;

    private final Object lock = new Object();
    private String pendAll = null;
    private boolean writing = false;
    private final java.util.concurrent.ExecutorService pool =
            java.util.concurrent.Executors.newSingleThreadExecutor();

    public WriteQueue(FileStore fs, Sink sink) {
        this.fs = fs;
        this.sink = sink;
    }

    public void queue(final String all) {
        synchronized (lock) {
            pendAll = all;
            if (writing) return;          // 已经在写了：换掉槽位里的内容就够了
            writing = true;
        }
        pool.execute(new Runnable() {
            public void run() {
                while (true) {
                    String s;
                    synchronized (lock) {
                        s = pendAll; pendAll = null;
                        if (s == null) { writing = false; lock.notifyAll(); return; }
                    }
                    boolean ok = fs.rewrite(s);
                    if (!ok && sink != null) {
                        sink.postJs("window.App && App.Store && App.Store._saveFail && App.Store._saveFail('写不进存储')");
                    }
                }
            }
        });
    }

    /** 等队列清空。队列本来就空时立即返回。 */
    public void flush(long maxMs) {
        long end = System.currentTimeMillis() + maxMs;
        synchronized (lock) {
            while ((writing || pendAll != null) && System.currentTimeMillis() < end) {
                try { lock.wait(20); } catch (Exception e) { return; }
            }
        }
    }
}
