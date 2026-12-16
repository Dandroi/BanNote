package com.xiaoban.memo;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;

/**
 * 所有 HTTP 都从这儿走（放在 Java 侧是为了绕开 WebView 的跨域限制）。
 * 四个入口：post / get / ping / stream，结果统一回一句 JS 给页面。
 * 这里不碰文件、不碰界面，只认 Sink 这一件事：把 JS 交给页面执行。
 */
public class HttpKit {

    public interface Sink { void postJs(String js); }

    private final Sink sink;

    public HttpKit(Sink sink) { this.sink = sink; }

    /** POST，完成后回调 window.__aiCb(reqId, status, ms, bodyText) */
    public void post(final String reqId, final String url, final String headers, final String body) {
        request("__aiCb", reqId, "POST", url, headers, body, 20000, 180000);
    }

    /** GET，完成后回调 window.__aiGetCb(reqId, status, ms, bodyText) */
    public void get(final String reqId, final String url, final String headers) {
        request("__aiGetCb", reqId, "GET", url, headers, null, 20000, 180000);
    }

    /** 只探连通性：GET 一次，只回状态码。回调 window.__aiPingCb(reqId, code, ms, err) */
    public void ping(final String reqId, final String url) {
        new Thread(new Runnable() {
            public void run() {
                long t0 = System.currentTimeMillis();
                int code = -1;
                String err = "";
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(10000);
                    c.setReadTimeout(15000);
                    c.setRequestMethod("GET");
                    code = c.getResponseCode();
                } catch (Exception e) {
                    err = e.getClass().getSimpleName() + ": " + e.getMessage();
                } finally {
                    try { if (c != null) c.disconnect(); } catch (Exception e) {}
                }
                long ms = System.currentTimeMillis() - t0;
                sink.postJs("window.__aiPingCb && window.__aiPingCb(" + quote(reqId) + ","
                        + code + "," + ms + "," + quote(err) + ")");
            }
        }).start();
    }

    /**
     * 流式请求（SSE）。逐块回调：
     *   window.__aiThink(id, text)            思考过程（reasoning_content）
     *   window.__aiStream(id, text)           正文增量
     *   window.__aiStreamErr(id, code, body)  失败
     *   window.__aiStreamEnd(id, ms, full, finish)  结束
     */
    public void stream(final String reqId, final String url, final String headers, final String body) {
        new Thread(new Runnable() {
            public void run() {
                long t0 = System.currentTimeMillis();
                HttpURLConnection c = null;
                StringBuilder acc = new StringBuilder();
                String finish = "";
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(20000);
                    c.setReadTimeout(300000);
                    c.setRequestMethod("POST");
                    c.setDoOutput(true);
                    c.setInstanceFollowRedirects(true);
                    c.setRequestProperty("Accept", "text/event-stream");
                    applyHeaders(c, headers);

                    byte[] data = (body == null ? "" : body).getBytes(Charset.forName("UTF-8"));
                    c.setFixedLengthStreamingMode(data.length);
                    OutputStream os = c.getOutputStream();
                    os.write(data);
                    os.flush();
                    os.close();

                    int code = c.getResponseCode();
                    if (code != 200) {
                        String err = readStream(c.getErrorStream());
                        sink.postJs("window.__aiStreamErr && window.__aiStreamErr("
                                + quote(reqId) + "," + code + "," + quote(err) + ")");
                        return;
                    }

                    BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"));
                    String line;
                    boolean seenData = false;
                    StringBuilder rawBlock = new StringBuilder();
                    while ((line = br.readLine()) != null) {
                        if (!line.startsWith("data:")) { rawBlock.append(line); continue; }
                        seenData = true;
                        String d = line.substring(5).trim();
                        if (d.length() == 0 || d.equals("[DONE]")) continue;
                        try {
                            JSONObject o = new JSONObject(d);
                            JSONArray ch = o.optJSONArray("choices");
                            if (ch == null || ch.length() == 0) continue;
                            JSONObject c0 = ch.optJSONObject(0);
                            if (c0 == null) continue;
                            String fr = c0.optString("finish_reason", "");
                            if (fr.length() > 0 && !"null".equals(fr)) finish = fr;

                            // 注意：content 可能是 JSON null，optString 会把它变成字符串 "null"
                            String rc = "", ct = "";
                            JSONObject delta = c0.optJSONObject("delta");
                            if (delta != null) {
                                if (delta.has("reasoning_content") && !delta.isNull("reasoning_content")) {
                                    rc = delta.optString("reasoning_content", "");
                                }
                                if (delta.has("content") && !delta.isNull("content")) {
                                    ct = delta.optString("content", "");
                                }
                            } else {
                                // 少数实现把整段正文放 message 里
                                JSONObject mo = c0.optJSONObject("message");
                                if (mo != null && mo.has("content") && !mo.isNull("content")) {
                                    ct = mo.optString("content", "");
                                }
                            }
                            if (rc.length() > 0) {
                                sink.postJs("window.__aiThink && window.__aiThink(" + quote(reqId) + "," + quote(rc) + ")");
                            }
                            if (ct.length() > 0) {
                                acc.append(ct);
                                sink.postJs("window.__aiStream && window.__aiStream(" + quote(reqId) + "," + quote(ct) + ")");
                            }
                        } catch (Exception ex) {
                            // 单行解析失败就跳过，不影响整体
                        }
                    }
                    if (!seenData) {
                        // 服务商不支持流式：把整篇当一次性回复
                        String t = parseContent(rawBlock.toString());
                        if (t.length() > 0) {
                            acc.append(t);
                            sink.postJs("window.__aiStream && window.__aiStream(" + quote(reqId) + "," + quote(t) + ")");
                        }
                    }
                } catch (Exception e) {
                    String msg = e.getClass().getSimpleName() + ": " + e.getMessage();
                    sink.postJs("window.__aiStreamErr && window.__aiStreamErr(" + quote(reqId) + ", -1, " + quote(msg) + ")");
                    return;
                } finally {
                    try { if (c != null) c.disconnect(); } catch (Exception e) {}
                }
                long ms = System.currentTimeMillis() - t0;
                sink.postJs("window.__aiStreamEnd && window.__aiStreamEnd(" + quote(reqId) + "," + ms + ","
                        + quote(acc.toString()) + "," + quote(finish) + ")");
            }
        }).start();
    }

    // ---------- 内部 ----------

    /** 抓网页标题：GET 一次，读前 300KB，取 <title>（没有就 og:title）。回调 window.__onTitle(reqId, title) */
    public void title(final String reqId, final String url) {
        new Thread(new Runnable() {
            public void run() {
                String t = "";
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(10000);
                    c.setReadTimeout(15000);
                    c.setInstanceFollowRedirects(true);
                    c.setRequestProperty("User-Agent",
                        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36");
                    c.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9");
                    InputStream in = c.getInputStream();
                    ByteArrayOutputStream bo = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n, total = 0;
                    while ((n = in.read(buf)) > 0) {
                        bo.write(buf, 0, n);
                        total += n;
                        if (total > 300000) break;
                    }
                    in.close();
                    t = pickTitle(new String(bo.toByteArray(), Charset.forName("UTF-8")));
                } catch (Exception e) {
                    t = "";
                } finally {
                    try { if (c != null) c.disconnect(); } catch (Exception e) {}
                }
                sink.postJs("window.__onTitle && window.__onTitle(" + quote(reqId) + "," + quote(t) + ")");
            }
        }).start();
    }

    /** 抓网页正文：GET 一次，最多读 6MB，抽成纯文本（上限 3 万字）。
     *  回调 window.__onArticle(reqId, code, text, err) */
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
                    c.setRequestProperty("User-Agent",
                        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36");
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
                        byte[] data = bo.toByteArray();
                        String html = Article.decode(data, c.getContentType());
                        text = Article.extract(html);
                        if (text.length() == 0) err = "页面里没抽到正文";
                    }
                } catch (Exception e) {
                    err = e.getClass().getSimpleName() + ": " + e.getMessage();
                } finally {
                    try { if (c != null) c.disconnect(); } catch (Exception e) {}
                }
                sink.postJs("window.__onArticle && window.__onArticle(" + quote(reqId) + ","
                        + code + "," + quote(text) + "," + quote(err) + ")");
            }
        }).start();
    }

    /** 从 HTML 里抠标题：<title> 优先，其次 og:title */
    private static String pickTitle(String html) {
        String t = betweenTag(html, "<title", "</title>");
        if (t.length() == 0) t = ogTitle(html);
        t = unent(t).replaceAll("\\s+", " ").trim();
        if (t.length() > 120) t = t.substring(0, 120);
        return t;
    }

    private static String betweenTag(String s, String open, String close) {
        int i = s.indexOf(open);
        if (i < 0) return "";
        i = s.indexOf('>', i);
        if (i < 0) return "";
        int j = s.indexOf(close, i + 1);
        if (j < 0) return "";
        return s.substring(i + 1, j);
    }

    private static String ogTitle(String html) {
        int i = html.indexOf("og:title");
        if (i < 0) return "";
        int k = html.indexOf("content=", i);
        if (k < 0) return "";
        k += 8;
        if (k >= html.length()) return "";
        char q = html.charAt(k);
        if (q != '"' && q != '\'') return "";
        int j = html.indexOf(q, k + 1);
        if (j < 0) return "";
        return html.substring(k + 1, j);
    }

    private static String unent(String s) {
        return s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
                .replace("&quot;", "\"").replace("&#39;", "'").replace("&apos;", "'")
                .replace("&nbsp;", " ").replace("&mdash;", "—").replace("&hellip;", "…");
    }

    private void request(final String cbName, final String reqId, final String method,
                         final String url, final String headers, final String body,
                         final int connectTimeout, final int readTimeout) {
        new Thread(new Runnable() {
            public void run() {
                long t0 = System.currentTimeMillis();
                int code = -1;
                String resp = "";
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(connectTimeout);
                    c.setReadTimeout(readTimeout);
                    c.setRequestMethod(method);
                    c.setInstanceFollowRedirects(true);
                    c.setRequestProperty("Accept", "application/json");
                    applyHeaders(c, headers);
                    if ("POST".equals(method)) {
                        c.setDoOutput(true);
                        byte[] data = (body == null ? "" : body).getBytes(Charset.forName("UTF-8"));
                        c.setFixedLengthStreamingMode(data.length);
                        OutputStream os = c.getOutputStream();
                        os.write(data);
                        os.flush();
                        os.close();
                    }
                    code = c.getResponseCode();
                    InputStream in = (code >= 400) ? c.getErrorStream() : c.getInputStream();
                    resp = readStream(in);
                } catch (Exception e) {
                    code = -1;
                    String msg = e.getClass().getSimpleName() + ": " + e.getMessage();
                    resp = "{\"error\":{\"message\":" + quote(msg) + "}}";
                } finally {
                    try { if (c != null) c.disconnect(); } catch (Exception e) {}
                }
                long ms = System.currentTimeMillis() - t0;
                if (resp != null && resp.length() > 200000) resp = resp.substring(0, 200000);
                sink.postJs("window." + cbName + " && window." + cbName + "("
                        + quote(reqId) + "," + code + "," + ms + "," + quote(resp == null ? "" : resp) + ")");
            }
        }).start();
    }

    /** headers 用换行分隔的 "Name: value" */
    private static void applyHeaders(HttpURLConnection c, String headers) {
        String[] hs = (headers == null ? "" : headers).split("\n");
        for (int i = 0; i < hs.length; i++) {
            String h = hs[i].trim();
            int k = h.indexOf(':');
            if (k > 0) {
                try {
                    c.setRequestProperty(h.substring(0, k).trim(), h.substring(k + 1).trim());
                } catch (Exception e) {}
            }
        }
    }

    /** 读流成字符串 */
    public static String readStream(InputStream in) {
        if (in == null) return "";
        try {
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

    /** 从非流式的 chat/completions 响应里取正文 */
    public static String parseContent(String raw) {
        try {
            JSONObject o = new JSONObject(raw);
            JSONArray ch = o.optJSONArray("choices");
            if (ch == null || ch.length() == 0) return "";
            JSONObject c0 = ch.optJSONObject(0);
            if (c0 == null) return "";
            JSONObject msg = c0.optJSONObject("message");
            if (msg == null || !msg.has("content") || msg.isNull("content")) return "";
            return msg.optString("content", "");
        } catch (Exception e) {
            return "";
        }
    }

    /** 转成可以塞进 evaluateJavascript 的 JS 字符串字面量 */
    public static String quote(String s) {
        if (s == null) return "\"\"";
        StringBuilder sb = new StringBuilder(s.length() + 16);
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                case '<': sb.append("\\u003c"); break;
                default:
                    if (c < 0x20 || c == '\u2028' || c == '\u2029') {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append('"');
        return sb.toString();
    }
}
