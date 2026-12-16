package com.xiaoban.memo;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Base64;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * 系统 Intent 那一摊：选图 / 拍照 / 选背景图 / 选备份 / 存备份 / 分享长图 / 存相册。
 * （v3.x 起都在 MainActivity，v3.44.0 搬出来）
 *
 * 只有「必须 Activity 才能干」的部分留在这里：startActivityForResult 和
 * onActivityResult 的分发。跟 zip 有关的两条（REQ_ZIP / REQ_EXPORT）分给 ZipPort。
 */
public class Pickers {

    public interface Sink {
        void postJs(String js);
        void toast(String m);
    }

    public static final int REQ_PICK = 101;
    public static final int REQ_CAM = 102;
    public static final int REQ_ZIP = 103;
    public static final int REQ_EXPORT = 104;
    public static final int REQ_BG = 105;

    private final Activity act;
    private final FileStore fs;
    private final Sink sink;

    /** 正在选的是背景图（bg）还是卡片图（card） */
    private String bgKind = null;
    private Uri camUri = null;

    public Pickers(Activity act, FileStore fs, Sink sink) {
        this.act = act;
        this.fs = fs;
        this.sink = sink;
    }

    /* ---------- 入口（JS 调的那几个） ---------- */

    public void pickImage() { pick(false); }
    public void takePhoto() { pick(true); }

    public void pickBg(final String kind) {
        bgKind = "card".equals(kind) ? "card" : "bg";
        act.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    Intent i = new Intent(Intent.ACTION_PICK);
                    i.setType("image/*");
                    act.startActivityForResult(i, REQ_BG);
                } catch (Exception e) {
                    try {
                        Intent i2 = new Intent(Intent.ACTION_GET_CONTENT);
                        i2.setType("image/*");
                        act.startActivityForResult(Intent.createChooser(i2, "选图"), REQ_BG);
                    } catch (Exception e2) {
                        sink.toast("没有可用的图片选择器");
                    }
                }
            }
        });
    }

    public void pickZip() {
        act.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/zip", "application/octet-stream", "*/*"});
                    act.startActivityForResult(i, REQ_ZIP);
                } catch (Exception e) {
                    sink.toast("打不开文件选择器：" + e.getMessage());
                    sink.postJs("window.__onZip && window.__onZip(0,'','打不开文件选择器')");
                }
            }
        });
    }

    public void pickExport() {
        act.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    String stamp = new java.text.SimpleDateFormat("yyyyMMdd-HHmm", java.util.Locale.US)
                            .format(new java.util.Date());
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("application/zip");
                    i.putExtra(Intent.EXTRA_TITLE, "BanNote-backup-" + stamp + ".zip");
                    act.startActivityForResult(i, REQ_EXPORT);
                } catch (Exception e) {
                    sink.toast("打不开保存框：" + e.getMessage());
                    sink.postJs("window.__onExport && window.__onExport(0,'打不开保存框')");
                }
            }
        });
    }

    public void shareImage(final String dataUrl) {
        act.runOnUiThread(new Runnable() {
            public void run() { doShare(dataUrl); }
        });
    }

    public void saveImage(final String dataUrl) {
        act.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    Uri u = writePng(dataUrl);
                    sink.toast(u != null ? "已存到相册" : "保存失败");
                } catch (Exception e) {
                    sink.toast("保存失败：" + e.getMessage());
                }
            }
        });
    }

    /* ---------- onActivityResult 分发 ----------
       返回 true = 这个 req 我处理了（REQ_ZIP / REQ_EXPORT 由 MainActivity 交给 ZipPort）。 */
    public boolean onResult(int req, int res, Intent data) {
        if (req == REQ_CAM) {
            if (res == Activity.RESULT_OK && camUri != null) copyToImg(camUri);
            try {
                if (camUri != null) act.getContentResolver().delete(camUri, null, null);
            } catch (Exception e) {}
            camUri = null;
            return true;
        }
        if (req == REQ_BG) {
            if (res == Activity.RESULT_OK && data != null && data.getData() != null) copyToBg(data.getData(), bgKind);
            bgKind = null;
            return true;
        }
        if (req != REQ_PICK || res != Activity.RESULT_OK || data == null || data.getData() == null) return true;
        copyToImg(data.getData());
        return true;
    }

    /* ---------- 内部：拍照 / 存图 / 分享 ---------- */

    private void pick(boolean camera) {
        if (camera) {
            try {
                String name = "xb_" + System.currentTimeMillis() + ".jpg";
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                cv.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                camUri = act.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
                Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                i.putExtra(MediaStore.EXTRA_OUTPUT, camUri);
                i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                act.startActivityForResult(i, REQ_CAM);
                return;
            } catch (Exception e) {
                sink.toast("打不开相机：" + e.getMessage());
            }
        }
        try {
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("image/*");
            act.startActivityForResult(i, REQ_PICK);
        } catch (Exception e) {
            try {
                Intent i2 = new Intent(Intent.ACTION_GET_CONTENT);
                i2.setType("image/*");
                act.startActivityForResult(Intent.createChooser(i2, "选图"), REQ_PICK);
            } catch (Exception e2) {
                sink.toast("没有可用的图片选择器");
            }
        }
    }

    /** 选来的图缩到长边 1600、压一遍再存，别让一张 8MB 的照片拖慢背景 */
    private void copyToBg(Uri u, String kind) {
        try {
            File dir = new File(fs.dir(), "bg");
            if (!dir.exists()) dir.mkdirs();
            String name = "b" + System.currentTimeMillis() + ".jpg";
            File out = new File(dir, name);

            InputStream in = act.getContentResolver().openInputStream(u);
            Bitmap bm = BitmapFactory.decodeStream(in);
            if (in != null) in.close();
            if (bm == null) { sink.toast("这张图读不出来"); return; }
            int w = bm.getWidth(), h = bm.getHeight();
            int max = Math.max(w, h);
            if (max > 1600) {
                float k = 1600f / max;
                bm = Bitmap.createScaledBitmap(bm, Math.max(1, Math.round(w * k)),
                                               Math.max(1, Math.round(h * k)), true);
            }
            FileOutputStream fos = new FileOutputStream(out);
            bm.compress(Bitmap.CompressFormat.JPEG, 86, fos);
            fos.close();

            String rel = "bg/" + name;
            String k2 = (kind == null || kind.length() == 0) ? "bg" : kind;
            sink.postJs("window.App && App.Bg && App.Bg.picked('" + rel + "','" + k2 + "')");
        } catch (Exception e) {
            sink.toast("存图失败");
        }
    }

    private void copyToImg(Uri u) {
        try {
            String name = "i" + System.currentTimeMillis() + ".jpg";
            File out = new File(fs.imgDir(), name);
            InputStream in = act.getContentResolver().openInputStream(u);
            FileOutputStream fos = new FileOutputStream(out);
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) fos.write(buf, 0, n);
            in.close();
            fos.close();
            sink.postJs("window.__onImg && window.__onImg('img/" + name + "')");
        } catch (Exception e) {
            sink.toast("存图失败：" + e.getMessage());
        }
    }

    private Uri writePng(String dataUrl) throws Exception {
        String b64 = dataUrl;
        int i = dataUrl.indexOf(",");
        if (i > 0) b64 = dataUrl.substring(i + 1);
        byte[] data = Base64.decode(b64, Base64.DEFAULT);
        String name = "BanNote_" + System.currentTimeMillis() + ".png";
        ContentValues cv = new ContentValues();
        cv.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        cv.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
        Uri u = act.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
        OutputStream os = act.getContentResolver().openOutputStream(u);
        os.write(data);
        os.close();
        return u;
    }

    private void doShare(String dataUrl) {
        try {
            Uri u = writePng(dataUrl);
            Intent it = new Intent(Intent.ACTION_SEND);
            it.setType("image/png");
            it.putExtra(Intent.EXTRA_STREAM, u);
            it.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            act.startActivity(Intent.createChooser(it, "分享长图"));
        } catch (Exception e) {
            sink.toast("生成分享图失败：" + e.getMessage());
        }
    }
}
