package com.xiaoban.memo;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.Charset;

/**
 * 数据目录里的文件读写，只干这一件事。
 * memo.jsonl / index.md / meta.json / ai.json / insights.json 全从这里进出，
 * 别的类不要自己碰 File。
 */
public class FileStore {

    private final File base;

    public FileStore(File base) {
        this.base = base;
        if (!base.exists()) base.mkdirs();
    }

    public File dir() { return base; }
    public String dirPath() { return base.getAbsolutePath(); }
    public File dataFile() { return new File(base, "memo.jsonl"); }

    public File imgDir() {
        File d = new File(base, "img");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    public File audioDir() {
        File d = new File(base, "audio");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    public String load() { return read(dataFile()); }

    public void save(String line) {
        if (line == null || line.length() == 0) return;
        append(dataFile(), line + "\n");
    }

    /** 整本笔记重写：原子写 + fsync + 留一份 .bak。返回 false 表示没写进去。 */
    public boolean rewrite(String all) {
        return writeAtomic(dataFile(), all == null ? "" : all, true, true);
    }

    public boolean writeIndex(String md) {
        return writeAtomic(new File(base, "index.md"), md == null ? "" : md, false, false);
    }

    public String readText(String name) {
        return read(new File(base, safeName(name)));
    }

    public boolean writeText(String name, String s) {
        return writeAtomic(new File(base, safeName(name)), s == null ? "" : s, false, false);
    }

    /** 往数据目录里一个文件追加内容（坏行留档这类小写入），成功返回 true */
    public boolean appendText(String name, String s) {
        if (s == null || s.length() == 0) return true;
        try {
            File f = new File(base, safeName(name));
            FileOutputStream fos = new FileOutputStream(f, true);
            fos.write(s.getBytes(Charset.forName("UTF-8")));
            fos.flush();
            fos.close();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** 删数据目录里的一个文件（img/xxx.jpg 这种相对路径） */
    public void delete(String rel) {
        if (rel == null || rel.indexOf("..") >= 0) return;
        File f = new File(base, rel);
        if (f.exists()) f.delete();
    }

    /** 只允许数据目录内的普通文件名，去掉路径分隔和 .. */
    public static String safeName(String n) {
        if (n == null || n.length() == 0) return "tmp.txt";
        n = n.replace("..", "").replace("/", "_").replace("\\", "_");
        return n.length() > 60 ? n.substring(0, 60) : n;
    }

    /* ---------- 带子目录的相对路径（导入 / 导出用） ---------- */

    /** 数据目录内的相对路径，越界返回 null */
    public File sub(String rel) {
        if (rel == null) return null;
        rel = rel.replace('\\', '/');
        while (rel.startsWith("/")) rel = rel.substring(1);
        if (rel.indexOf("..") >= 0) return null;
        File f = new File(base, rel);
        try {
            String p = f.getCanonicalPath();
            String b = base.getCanonicalPath();
            if (!p.equals(b) && !p.startsWith(b + File.separator)) return null;
        } catch (Exception e) {
            return null;
        }
        return f;
    }

    public File importDir() {
        File d = new File(base, "import");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    public String readRel(String rel) { return read(sub(rel)); }

    /** 写数据目录里的相对路径（自动建父目录），article/xxx.txt 这种用得上 */
    public void writeRel(String rel, String s) {
        File f = sub(rel);
        if (f == null) return;
        try {
            File p = f.getParentFile();
            if (p != null && !p.exists()) p.mkdirs();
        } catch (Exception e) {}
        writeAtomic(f, s == null ? "" : s, false, false);
    }

    /** 列一层目录：JSON [{n,s,d}] */
    public String listJson(String rel) {
        File d = sub(rel);
        StringBuilder sb = new StringBuilder("[");
        if (d != null && d.isDirectory()) {
            File[] arr = d.listFiles();
            boolean first = true;
            if (arr != null) {
                for (File f : arr) {
                    if (!first) sb.append(',');
                    first = false;
                    sb.append("{\"n\":\"").append(jsonStr(f.getName()))
                      .append("\",\"s\":").append(f.length())
                      .append(",\"d\":").append(f.isDirectory()).append('}');
                }
            }
        }
        return sb.append(']').toString();
    }

    /** 数据目录内拷贝（自动建父目录） */
    public boolean copy(String fromRel, String toRel) {
        File a = sub(fromRel), b = sub(toRel);
        if (a == null || b == null || !a.isFile()) return false;
        try {
            File p = b.getParentFile();
            if (p != null && !p.exists()) p.mkdirs();
            FileInputStream in = new FileInputStream(a);
            FileOutputStream out = new FileOutputStream(b, false);
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            in.close();
            out.close();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** 递归删数据目录里的一个子目录（import 这种） */
    public void clear(String rel) {
        File d = sub(rel);
        if (d == null || !d.exists()) return;
        rm(d);
    }

    private static void rm(File f) {
        if (f.isDirectory()) {
            File[] a = f.listFiles();
            if (a != null) for (File c : a) rm(c);
        }
        f.delete();
    }

    private static String jsonStr(String s) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') sb.append('\\').append(c);
            else if (c == '\n') sb.append("\\n");
            else if (c == '\r') sb.append("\\r");
            else sb.append(c);
        }
        return sb.toString();
    }

    public static String read(File f) {
        if (f == null || !f.exists()) return "";
        try {
            FileInputStream in = new FileInputStream(f);
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            in.close();
            return new String(bo.toByteArray(), Charset.forName("UTF-8"));
        } catch (Exception e) {
            return "";
        }
    }

    public static void write(File f, String s) {
        try {
            FileOutputStream fos = new FileOutputStream(f, false);
            fos.write(s.getBytes(Charset.forName("UTF-8")));
            fos.close();
        } catch (Exception e) {
        }
    }

    /**
     * 原子写：先写 xxx.tmp → flush（需要时 fsync）→ 旧文件改名为 xxx.bak → tmp 改名成正式文件。
     * 任何一步失败，正式文件要么是旧内容、要么是新内容，不会出现写到一半的半截文件。
     *
     * @param durable 是否 fsync 到闪存（整本笔记这类关键数据开；草稿、正文缓存这类高频小文件不开）
     * @param keepBak 是否保留上一版为 .bak（只给 memo.jsonl 用，别的文件留了也是垃圾）
     */
    public static boolean writeAtomic(File f, String s, boolean durable, boolean keepBak) {
        if (f == null) return false;
        File dir = f.getParentFile();
        try { if (dir != null && !dir.exists()) dir.mkdirs(); } catch (Exception e) {}
        File tmp = new File(f.getAbsolutePath() + ".tmp");
        FileOutputStream fos = null;
        try {
            fos = new FileOutputStream(tmp, false);
            fos.write((s == null ? "" : s).getBytes(Charset.forName("UTF-8")));
            fos.flush();
            if (durable) { try { fos.getFD().sync(); } catch (Exception e) {} }
            fos.close();
            fos = null;
            if (keepBak && f.isFile() && f.length() > 0) {
                File bak = new File(f.getAbsolutePath() + ".bak");
                if (bak.exists()) bak.delete();
                // 留不下备份也要接着写，别让备份失败挡住正事
                f.renameTo(bak);
            }
            if (!tmp.renameTo(f)) return false;
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            if (fos != null) { try { fos.close(); } catch (Exception e) {} }
            if (tmp.exists()) { try { tmp.delete(); } catch (Exception e) {} }
        }
    }

    public static void append(File f, String s) {
        try {
            FileOutputStream fos = new FileOutputStream(f, true);
            fos.write(s.getBytes(Charset.forName("UTF-8")));
            fos.close();
        } catch (Exception e) {
        }
    }
}
