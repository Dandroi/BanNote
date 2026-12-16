package com.xiaoban.memo;

import android.webkit.WebResourceResponse;

/**
 * 图片防盗链（v3.28.1 起在 MainActivity，v3.44.0 搬出来）。
 *
 * 页面是 file:// 加载的，<img> 请求的 Referer 是 "null"，量子位这类站直接 403。
 * 这里自己带「图片所在域名」的 Referer 取一次；取不到就返回 null，交回 WebView
 * 用原来的方式再试（有另一类站要求空 Referer，两条路都留着）。
 *
 * 同一个域名刚证明不行（非 200），60 秒内不再试，免得每张图都白等一次超时。
 */
public class ImgReferer {

    private final Object lock = new Object();
    private final java.util.HashMap<String, String> bad = new java.util.HashMap<String, String>();

    public static boolean isImg(String u) {
        String l = u.toLowerCase();
        int q = l.indexOf('?');
        if (q >= 0) l = l.substring(0, q);
        return l.endsWith(".jpg") || l.endsWith(".jpeg") || l.endsWith(".png") || l.endsWith(".webp")
            || l.endsWith(".gif") || l.endsWith(".bmp") || l.endsWith(".avif") || l.endsWith(".svg");
    }

    public WebResourceResponse fetch(String url) {
        java.net.HttpURLConnection c = null;
        try {
            java.net.URL u = new java.net.URL(url);
            final String host = u.getHost();
            final String ref = u.getProtocol() + "://" + host + "/";
            synchronized (lock) {
                String b = bad.get(host);
                if (b != null && System.currentTimeMillis() - Long.parseLong(b) < 60000L) return null;
            }
            c = (java.net.HttpURLConnection) u.openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(30000);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent",
                "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36");
            c.setRequestProperty("Referer", ref);
            int code = c.getResponseCode();
            if (code != 200) {
                c.disconnect();
                synchronized (lock) { bad.put(host, String.valueOf(System.currentTimeMillis())); }
                return null;
            }
            String ct = c.getContentType();
            if (ct == null) ct = "";
            String mime = ct.split(";")[0].trim().toLowerCase();
            if (!mime.startsWith("image/")) { c.disconnect(); return null; }
            WebResourceResponse r = new WebResourceResponse(mime, "UTF-8", c.getInputStream());
            java.util.Map<String, String> h = new java.util.HashMap<String, String>();
            h.put("Cache-Control", "max-age=604800");
            r.setResponseHeaders(h);
            return r;
        } catch (Throwable t) {
            try { if (c != null) c.disconnect(); } catch (Throwable t2) {}
            return null;
        }
    }
}
