package com.xiaoban.memo;

import android.util.Xml;

import org.json.JSONArray;
import org.json.JSONObject;
import org.xmlpull.v1.XmlPullParser;

import java.io.StringReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

/**
 * RSS / Atom 抓取与解析。只干两件事：
 *   1. fetch()   把信源地址抓下来，解析成 {title,site,items:[...]}，回给网页
 *   2. article() 抓某一条的网页正文（复用 Article.extract），给阅读页补全文
 *
 * 不引第三方库：XML 用 Android 自带的 XmlPullParser，HTTP 用 HttpURLConnection。
 * 定时抓取在 RssJob 里，它复用这里的 fetchSync()。
 */
public class Rss {

    public interface Sink { void postJs(String js); }

    private static final String UA =
        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

    private final Sink sink;

    public Rss(Sink sink) { this.sink = sink; }

    /* ---------------- 抓一个信源，回给网页 ---------------- */

    public void fetch(final String reqId, final String url) { fetch(reqId, url, null); }

    public void fetch(final String reqId, final String url, final String imgBase) {
        new Thread(new Runnable() {
            public void run() {
                int code = -1;
                String err = "", json = "{}";
                try {
                    Raw r = get(url, 4000000);
                    code = r.code;
                    if (code >= 400) {
                        err = "站点返回 " + code;
                    } else {
                        json = parse(r.text, url, imgBase).toString();
                    }
                } catch (Exception e) {
                    err = e.getClass().getSimpleName() + ": " + e.getMessage();
                }
                sink.postJs("window.__rssCb && window.__rssCb(" + HttpKit.quote(reqId) + ","
                        + code + "," + HttpKit.quote(json) + "," + HttpKit.quote(err) + ")");
            }
        }).start();
    }

    /** 抓网页正文：阅读页点开一条、RSS 里没带全文时用 */
    public void article(final String reqId, final String url) {
        new Thread(new Runnable() {
            public void run() {
                int code = -1;
                String text = "", err = "";
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(12000);
                    c.setReadTimeout(25000);
                    c.setInstanceFollowRedirects(true);
                    c.setRequestProperty("User-Agent", UA);
                    c.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9");
                    c.setRequestProperty("Accept", "text/html,application/xhtml+xml,*/*;q=0.8");
                    code = c.getResponseCode();
                    if (code >= 400) {
                        err = code == 403 ? "站点不让抓（403）" : "HTTP " + code;
                    } else {
                        InputStream in = c.getInputStream();
                        ByteArrayOutputStream bo = new ByteArrayOutputStream();
                        byte[] buf = new byte[16384];
                        int n;
                        long total = 0;
                        while ((n = in.read(buf)) > 0) {
                            bo.write(buf, 0, n);
                            total += n;
                            if (total > 6000000L) break;
                        }
                        in.close();
                        String page = Article.decode(bo.toByteArray(), c.getContentType());
                        text = Article.extractHtml(page, url);
                        if (text.length() == 0) err = "页面里没抽到正文";
                    }
                } catch (Exception e) {
                    err = e.getClass().getSimpleName() + ": " + e.getMessage();
                } finally {
                    try { if (c != null) c.disconnect(); } catch (Exception e) {}
                }
                sink.postJs("window.__rssArtCb && window.__rssArtCb(" + HttpKit.quote(reqId) + ","
                        + code + "," + HttpKit.quote(text) + "," + HttpKit.quote(err) + ")");
            }
        }).start();
    }

    /* ---------------- 同步抓（RssJob 用） ---------------- */

    public static JSONObject fetchSync(String url) throws Exception {
        return fetchSync(url, null);
    }

    public static JSONObject fetchSync(String url, String imgBase) throws Exception {
        Raw r = get(url, 4000000);
        if (r.code >= 400) throw new Exception("HTTP " + r.code);
        return parse(r.text, url, imgBase);
    }

    private static class Raw {
        int code;
        String text;
    }

    private static Raw get(String url, int maxBytes) throws Exception {
        HttpURLConnection c = null;
        Raw r = new Raw();
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(12000);
            c.setReadTimeout(20000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent", UA);
            c.setRequestProperty("Accept", "application/rss+xml, application/atom+xml, application/xml, text/xml, */*");
            c.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9");
            c.setRequestProperty("Accept-Encoding", "gzip");
            r.code = c.getResponseCode();
            if (r.code >= 400) { r.text = ""; return r; }
            InputStream in = c.getInputStream();
            String ce = c.getContentEncoding();
            if (ce != null && ce.toLowerCase(Locale.US).indexOf("gzip") >= 0) {
                in = new GZIPInputStream(in);
            }
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            long total = 0;
            while ((n = in.read(buf)) > 0) {
                bo.write(buf, 0, n);
                total += n;
                if (total > maxBytes) break;
            }
            in.close();
            byte[] data = bo.toByteArray();
            r.text = decode(data, c.getContentType());
        } finally {
            try { if (c != null) c.disconnect(); } catch (Exception e) {}
        }
        return r;
    }

    /** 编码：先看 HTTP 头，再看 XML 声明，最后按 UTF-8 */
    private static String decode(byte[] data, String contentType) {
        if (data == null) return "";
        Charset cs = Charset.forName("UTF-8");
        String name = "";
        if (data.length > 3 && (data[0] & 0xFF) == 0xEF && (data[1] & 0xFF) == 0xBB
                && (data[2] & 0xFF) == 0xBF) {
            return new String(data, 3, data.length - 3, Charset.forName("UTF-8"));
        }
        if (contentType != null) {
            Matcher m = Pattern.compile("charset=([^;\\s]+)", Pattern.CASE_INSENSITIVE).matcher(contentType);
            if (m.find()) name = m.group(1);
        }
        if (name.length() == 0) {
            int n = Math.min(data.length, 300);
            String head = new String(data, 0, n, Charset.forName("ISO-8859-1"));
            Matcher m = Pattern.compile("encoding=[\"']([^\"']+)[\"']", Pattern.CASE_INSENSITIVE).matcher(head);
            if (m.find()) name = m.group(1);
        }
        if (name.length() > 0) {
            try { cs = Charset.forName(name); } catch (Exception e) {
                /* GB2312/GBK 统一按 GB18030 解，少踩缺字 */
                if (name.toLowerCase(Locale.US).indexOf("gb") >= 0) {
                    try { cs = Charset.forName("GB18030"); } catch (Exception e2) {}
                }
            }
        }
        return new String(data, cs);
    }

    /* ---------------- 解析 RSS 2.0 / Atom / RDF ---------------- */

    private static class Item {
        String id = "", title = "", link = "", desc = "", full = "";
        String date = "", author = "", img = "";
    }

    public static JSONObject parse(String xml, String baseUrl) throws Exception {
        return parse(xml, baseUrl, null);
    }

    /** imgBase：图片单独放别的域名时用，只影响图片地址的补全 */
    public static JSONObject parse(String xml, String baseUrl, String imgBase) throws Exception {
        JSONObject out = new JSONObject();
        JSONArray arr = new JSONArray();
        out.put("items", arr);

        if (xml == null || xml.length() == 0) {
            out.put("title", "");
            return out;
        }

        XmlPullParser p = Xml.newPullParser();
        p.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false);
        p.setInput(new StringReader(xml));

        String feedTitle = "", site = "";
        Item cur = null;
        String field = null;
        int fieldDepth = -1;
        StringBuilder buf = null;

        int ev = p.getEventType();
        while (ev != XmlPullParser.END_DOCUMENT) {
            if (ev == XmlPullParser.START_TAG) {
                String n = low(p.getName());
                int d = p.getDepth();

                if (n.equals("item") || n.equals("entry")) {
                    cur = new Item();
                } else if (field == null) {
                    if (cur == null) {
                        if (n.equals("title")) { field = "feedtitle"; fieldDepth = d; buf = new StringBuilder(); }
                    } else {
                        /* Atom 的 <link href> 是自闭合的，不走文本捕获 */
                        if (n.equals("link")) {
                            String href = attr(p, "href");
                            if (href != null) {
                                String rel = attr(p, "rel");
                                if (rel == null || rel.equals("alternate")) {
                                    if (cur.link.length() == 0) cur.link = abs(href, baseUrl);
                                }
                                if (rel != null && rel.equals("self") && site.length() == 0) {
                                    site = abs(href, baseUrl);
                                }
                            } else {
                                field = "link"; fieldDepth = d; buf = new StringBuilder();
                            }
                        } else if (n.equals("enclosure")) {
                            String u = attr(p, "url"), ty = attr(p, "type");
                            if (u != null && (ty == null || ty.indexOf("image") >= 0)
                                    && cur.img.length() == 0) cur.img = abs(u, baseUrl);
                        } else if (n.equals("media:content") || n.equals("media:thumbnail")) {
                            String u = attr(p, "url");
                            if (u != null && cur.img.length() == 0) cur.img = abs(u, baseUrl);
                        } else if (isField(n)) {
                            field = n; fieldDepth = d; buf = new StringBuilder();
                        }
                    }
                }
            } else if (ev == XmlPullParser.TEXT || ev == XmlPullParser.CDSECT) {
                if (buf != null) buf.append(p.getText() == null ? "" : p.getText());
            } else if (ev == XmlPullParser.END_TAG) {
                String n = low(p.getName());
                if (field != null && p.getDepth() == fieldDepth) {
                    String val = buf == null ? "" : buf.toString();
                    if (field.equals("feedtitle")) {
                        feedTitle = clean(val);
                    } else if (cur != null) {
                        take(cur, field, val);
                    }
                    field = null;
                    fieldDepth = -1;
                    buf = null;
                }
                if (n.equals("item") || n.equals("entry")) {
                    if (cur != null && cur.title.length() > 0) {
                        JSONObject o = toJson(cur, baseUrl, imgBase);
                        if (o != null) arr.put(o);
                    }
                    cur = null;
                }
            }
            ev = p.next();
        }

        out.put("title", feedTitle);
        out.put("site", site);
        return out;
    }

    private static void take(Item it, String f, String v) {
        if (f.equals("title")) it.title = clean(v);
        else if (f.equals("link") || f.equals("guid") || f.equals("id")) {
            String s = clean(v);
            if (f.equals("link")) { if (it.link.length() == 0) it.link = s; }
            else if (it.id.length() == 0) it.id = s;
        } else if (f.equals("description")) it.desc = v;
        else if (f.equals("summary")) { if (it.desc.length() == 0) it.desc = v; }
        else if (f.equals("content") || f.equals("content:encoded")) it.full = v;
        else if (f.equals("pubdate") || f.equals("published") || f.equals("updated")
                || f.equals("dc:date") || f.equals("date")) {
            if (it.date.length() == 0) it.date = v.trim();
        } else if (f.equals("author") || f.equals("dc:creator")) {
            if (it.author.length() == 0) it.author = clean(v);
        }
    }

    private static JSONObject toJson(Item it, String baseUrl, String imgBase) {
        try {
            String link = it.link.length() > 0 ? abs(it.link, baseUrl) : "";
            String id = it.id.length() > 0 ? it.id : link;
            if (id.length() == 0) return null;
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("title", it.title);
            o.put("url", link);
            String desc = htmlToText(it.desc, 400);
            if (desc.length() == 0) desc = htmlToText(it.full, 400);
            o.put("desc", desc);
            String src = it.full.length() > 0 ? it.full : it.desc;
            String rich = Article.clean(src, baseUrl, imgBase);
            /* 只有「真的带图带表」或者足够长才附 HTML，免得每条都塞一份重复正文 */
            if (rich.length() > 400 || rich.indexOf("<img") >= 0 || rich.indexOf("<table") >= 0) {
                o.put("html", rich);
            }
            o.put("ts", parseDate(it.date));
            if (it.author.length() > 0) o.put("by", htmlToText(it.author, 40));
            if (it.img.length() == 0) {
                String first = firstImg(src);            /* 正文里第一张图当封面（RSSHub 的 B站源就是这样） */
                if (first.length() > 0) it.img = abs(first, imgBase != null && imgBase.length() > 0 ? imgBase : baseUrl);
            }
            if (it.img.length() > 0) o.put("img", it.img);
            return o;
        } catch (Exception e) {
            return null;
        }
    }

    private static String firstImg(String html) {
        if (html == null) return "";
        java.util.regex.Matcher im = Pattern.compile("(?i)<img[^>]*>").matcher(html);
        while (im.find()) {
            String tag = im.group();
            /* 懒加载站把真图放 data-*，src 是 1 像素占位 gif（澎湃就这样） */
            String s = attrIn(tag, "data-src");
            if (s.length() == 0) s = attrIn(tag, "data-original");
            if (s.length() == 0) s = attrIn(tag, "data-lazy-src");
            if (s.length() == 0) s = attrIn(tag, "data-actualsrc");
            if (s.length() == 0) s = attrIn(tag, "src");
            if (s.length() == 0) continue;
            String l = s.trim().toLowerCase(Locale.US);
            if (l.startsWith("data:") || l.startsWith("javascript:")) continue;
            return s.trim();
        }
        return "";
    }

    private static String attrIn(String tag, String name) {
        Matcher m = Pattern.compile("(?i)" + name + "\\s*=\\s*[\"']([^\"']*)[\"']").matcher(tag);
        return m.find() ? m.group(1) : "";
    }

    private static boolean isField(String n) {
        return n.equals("title") || n.equals("link") || n.equals("guid") || n.equals("id")
                || n.equals("description") || n.equals("summary") || n.equals("content")
                || n.equals("content:encoded") || n.equals("pubdate") || n.equals("published")
                || n.equals("updated") || n.equals("dc:date") || n.equals("date")
                || n.equals("author") || n.equals("dc:creator");
    }

    private static String attr(XmlPullParser p, String name) {
        try {
            String v = p.getAttributeValue(null, name);
            if (v == null) v = p.getAttributeValue("http://www.w3.org/2005/Atom", name);
            return v;
        } catch (Exception e) { return null; }
    }

    private static String low(String s) { return s == null ? "" : s.toLowerCase(Locale.US); }

    private static String clean(String s) {
        if (s == null) return "";
        return s.replaceAll("\\s+", " ").trim();
    }

    /* ---------------- HTML → 纯文本 ---------------- */

    public static String htmlToText(String html, int max) {
        if (html == null) return "";
        String s = html;
        s = s.replaceAll("(?is)<(script|style)[^>]*>.*?</\\1>", " ");
        s = s.replaceAll("(?i)<br\\s*/?>", "\n");
        s = s.replaceAll("(?i)</p\\s*>", "\n");
        s = s.replaceAll("(?i)</(div|li|h[1-6]|tr)\\s*>", "\n");
        s = s.replaceAll("<[^>]+>", "");
        s = unent(s);
        s = s.replaceAll("[ \\t\\x0B\\f\\r]+", " ");
        s = s.replaceAll("\\n\\s*\\n+", "\n\n");
        s = s.trim();
        if (s.length() > max) s = s.substring(0, max);
        return s;
    }

    private static String unent(String s) {
        s = s.replace("&lt;", "<").replace("&gt;", ">")
             .replace("&quot;", "\"").replace("&apos;", "'")
             .replace("&nbsp;", " ").replace("&mdash;", "—")
             .replace("&hellip;", "…").replace("&amp;", "&");
        /* 数字实体 */
        Matcher m = Pattern.compile("&#(x?)([0-9a-fA-F]+);").matcher(s);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            try {
                int cp = Integer.parseInt(m.group(2), m.group(1).length() > 0 ? 16 : 10);
                m.appendReplacement(sb, Matcher.quoteReplacement(new String(Character.toChars(cp))));
            } catch (Exception e) {
                m.appendReplacement(sb, Matcher.quoteReplacement(m.group(0)));
            }
        }
        m.appendTail(sb);
        return sb.toString();
    }

    /* ---------------- 时间 ---------------- */

    private static final String[] DATE_PATTERNS = {
        "EEE, dd MMM yyyy HH:mm:ss Z",
        "EEE, dd MMM yyyy HH:mm:ss zzz",
        "EEE, d MMM yyyy HH:mm:ss Z",
        "dd MMM yyyy HH:mm:ss Z",
        "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
        "yyyy-MM-dd'T'HH:mm:ssXXX",
        "yyyy-MM-dd'T'HH:mm:ss.SSSZ",
        "yyyy-MM-dd'T'HH:mm:ssZ",
        "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
        "yyyy-MM-dd'T'HH:mm:ss",
        "yyyy-MM-dd HH:mm:ss",
        "yyyy-MM-dd"
    };

    public static long parseDate(String s) {
        if (s == null) return 0;
        s = s.trim();
        if (s.length() == 0) return 0;
        for (String pat : DATE_PATTERNS) {
            try {
                SimpleDateFormat f = new SimpleDateFormat(pat, Locale.US);
                f.setLenient(true);
                Date d = f.parse(s);
                if (d != null) return d.getTime();
            } catch (Exception e) {}
        }
        return 0;
    }

    /* ---------------- 相对地址补全 ---------------- */

    public static String abs(String u, String base) {
        u = Article.normUrl(u);
        if (u.length() == 0) return "";
        if (u.startsWith("http://") || u.startsWith("https://")) return u;
        if (u.startsWith("//")) return "https:" + u;
        try {
            URL b = new URL(base);
            if (u.startsWith("/")) return b.getProtocol() + "://" + b.getHost()
                    + (b.getPort() > 0 ? ":" + b.getPort() : "") + u;
            String path = b.getPath();
            int i = path.lastIndexOf('/');
            if (i >= 0) path = path.substring(0, i + 1);
            else path = "/";
            return b.getProtocol() + "://" + b.getHost()
                    + (b.getPort() > 0 ? ":" + b.getPort() : "") + path + u;
        } catch (Exception e) {
            return u;
        }
    }
}
