package com.xiaoban.memo;

import android.content.Context;
import android.media.MediaRecorder;
import android.os.Build;

import java.io.File;

/**
 * 录音。只管 MediaRecorder 的开关与状态，不碰界面、不碰数据文件。
 * 录出来的文件落在数据目录的 audio/ 下，返回 "audio/xxx.m4a|毫秒"。
 */
public class Recorder {

    private final File dir;
    private MediaRecorder rec = null;
    private File file = null;
    private long startedAt = 0;
    private String lastError = "";

    public Recorder(File audioDir) {
        this.dir = audioDir;
    }

    public boolean isActive() { return rec != null; }

    public String lastError() { return lastError == null ? "" : lastError; }

    public boolean start(Context ctx) {
        if (rec != null) return true;
        try {
            File f = new File(dir, "r" + System.currentTimeMillis() + ".m4a");
            MediaRecorder r;
            if (Build.VERSION.SDK_INT >= 31) {
                r = new MediaRecorder(ctx);
            } else {
                r = new MediaRecorder();
            }
            r.setAudioSource(MediaRecorder.AudioSource.MIC);
            r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            r.setAudioSamplingRate(44100);
            r.setAudioEncodingBitRate(96000);
            r.setOutputFile(f.getAbsolutePath());
            r.prepare();
            r.start();
            rec = r;
            file = f;
            startedAt = System.currentTimeMillis();
            return true;
        } catch (Exception e) {
            lastError = e.getMessage();
            release();
            return false;
        }
    }

    public void pause() {
        try { if (rec != null) rec.pause(); } catch (Exception e) {}
    }

    public void resume() {
        try { if (rec != null) rec.resume(); } catch (Exception e) {}
    }

    public int amplitude() {
        try { return rec != null ? rec.getMaxAmplitude() : 0; } catch (Exception e) { return 0; }
    }

    /** 返回 "audio/xxx.m4a|毫秒"，失败或太短返回空串 */
    public String stop() {
        if (rec == null) return "";
        long ms = System.currentTimeMillis() - startedAt;
        try {
            rec.stop();
        } catch (Exception e) {
            // 太短会抛，文件可能是坏的
            release();
            return "";
        }
        release();
        if (file == null || !file.exists() || file.length() < 1024) return "";
        return "audio/" + file.getName() + "|" + ms;
    }

    public void release() {
        try { if (rec != null) rec.release(); } catch (Exception e) {}
        rec = null;
    }
}
