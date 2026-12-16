package com.xiaoban.memo;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 从网页 HTML 里抠正文，给 AI 读。
 * 纯字符串扫描，不用大正则 —— 公众号页面能到 4MB，正则回溯容易炸。
 *
 * 顺序：常见正文容器（公众号 / article / content）→ 段落聚合 → 整页去标签兜底。
 */
public class Article {

    public static final int MAX_CHARS = 30000;

    public static String extract(String html) {
        if (html == null || html.length() == 0) return "";
        String h = stripBlocks(html, "script");
        h = stripBlocks(h, "style");
        h = stripBlocks(h, "noscript");
        h = stripBlocks(h, "svg");
        h = stripBlocks(h, "iframe");
        h = stripComments(h);

        String body = "";
        body = byMark(h, "id=\"js_content\"");
        if (body.length() < 120) body = byMark(h, "rich_media_content");
        if (body.length() < 120) body = byTag(h, "article");
        if (body.length() < 120) body = byMark(h, "id=\"content\"");
        if (body.length() < 120) body = byMark(h, "article-content");
        if (body.length() < 120) body = byMark(h, "post-content");
        if (body.length() < 120) body = byMark(h, "entry-content");
        if (body.length() < 120) body = byMark(h, "markdown-body");
        if (body.length() < 120) body = byParagraphs(h);
        if (body.length() < 120) body = toText(h);

        body = tidy(body);
        if (body.length() > MAX_CHARS) body = body.substring(0, MAX_CHARS);
        return body;
    }

    /* ================= 带图带表的版本 =================
       extract() 只回纯文本（给 AI 读）；extractHtml() 回一段安全的 HTML（给阅读页渲染）。
       安全靠白名单：只放行固定标签 + 每标签固定属性，脚本/样式/事件/内联 style 一律不复制。 */

    public static final int MAX_HTML = 60000;

    private static final java.util.HashSet<String> OK_TAG = new java.util.HashSet<String>(java.util.Arrays.asList(
        "p","div","br","h1","h2","h3","h4","h5","h6","ul","ol","li","blockquote","pre","code",
        "strong","b","em","i","u","s","del","ins","span","figure","figcaption","img","a",
        "table","thead","tbody","tfoot","tr","td","th","caption","hr","sub","sup","section"));

    private static final java.util.HashSet<String> VOID_TAG = new java.util.HashSet<String>(java.util.Arrays.asList(
        "br","hr","img"));

    private static final java.util.regex.Pattern ATTR_RE = java.util.regex.Pattern.compile(
        "([a-zA-Z_:][-a-zA-Z0-9_:.]*)\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s\"'>]+))");

    /** 整页 → 正文 HTML 片段 */
    public static String extractHtml(String html, String baseUrl) {
        if (html == null || html.length() == 0) return "";
        String h = stripBlocks(html, "script");
        h = stripBlocks(h, "style");
        h = stripBlocks(h, "noscript");
        h = stripBlocks(h, "svg");
        h = stripBlocks(h, "iframe");
        h = stripBlocks(h, "form");
        h = stripComments(h);

        String body = "";
        body = byMarkRaw(h, "id=\"js_content\"");
        if (body.length() < 120) body = byMarkRaw(h, "rich_media_content");
        if (body.length() < 120) body = byTagRaw(h, "article");
        if (body.length() < 120) body = byMarkRaw(h, "class=\"article\"");
        if (body.length() < 120) body = byMarkRaw(h, "id=\"content\"");
        if (body.length() < 120) body = byMarkRaw(h, "article-content");
        if (body.length() < 120) body = byMarkRaw(h, "post-content");
        if (body.length() < 120) body = byMarkRaw(h, "entry-content");
        if (body.length() < 120) body = byMarkRaw(h, "markdown-body");
        if (body.length() < 120) body = byMarkRaw(h, "id=\"main\"");
        if (body.length() < 120) body = h;
        return clean(body, baseUrl);
    }

    /** 一段 HTML（RSS 里的 content / description）→ 安全片段，图片链接补全 */
    public static String clean(String seg, String baseUrl) {
        return clean(seg, baseUrl, null);
    }

    /** imgBase：站点把图片放在另一个域名上时用（如澎湃 image 在 imgpai.thepaper.cn），只影响 <img> */
    public static String clean(String seg, String baseUrl, String imgBase) {
        if (seg == null || seg.length() == 0) return "";
        seg = stripBlocks(seg, "script");
        seg = stripBlocks(seg, "style");
        seg = stripBlocks(seg, "noscript");
        seg = stripBlocks(seg, "svg");
        seg = stripBlocks(seg, "iframe");
        seg = stripBlocks(seg, "form");
        seg = stripComments(seg);
        StringBuilder out = new StringBuilder(seg.length());
        int i = 0;
        while (i < seg.length()) {
            int lt = seg.indexOf('<', i);
            if (lt < 0) { out.append(seg, i, seg.length()); break; }
            out.append(seg, i, lt);
            int gt = seg.indexOf('>', lt);
            if (gt < 0) break;
            String raw = seg.substring(lt + 1, gt);
            String tag = tagNameOf(raw);
            if (tag.length() == 0) { i = gt + 1; continue; }   // <!doctype / 注释 ?>
            boolean closing = raw.trim().startsWith("/");
            if (!OK_TAG.contains(tag)) { i = gt + 1; continue; }   // 标签丢掉，文字留下
            if (!closing && isJunkBlock(tag, raw)) {
                /* 页头页脚、作者卡、分享条、评论区、相关推荐……整块跳过 */
                int end = matchEnd(seg, gt + 1, tag);
                if (end > gt) { i = end + tag.length() + 3; continue; }
            }
            if (closing) {
                out.append("</").append(tag).append('>');
                i = gt + 1;
                continue;
            }
            out.append('<').append(tag);
            if (tag.equals("img")) {
                String src = attrOf(raw, "src");
                String alt = attrOf(raw, "alt");
                String s2 = src;
                if (s2 == null || s2.length() == 0 || s2.startsWith("data:")) {
                    s2 = attrOf(raw, "data-src");
                    if (s2 == null || s2.length() == 0) s2 = attrOf(raw, "data-original");
                }
                s2 = absUrl(s2, imgBase != null && imgBase.length() > 0 ? imgBase : baseUrl);
                if (s2.length() > 0 && !s2.startsWith("data:")) {
                    out.append(" src=\"").append(escAttr(s2)).append('"');
                    if (alt != null && alt.length() > 0) out.append(" alt=\"").append(escAttr(alt)).append('"');
                } else {
                    i = gt + 1; continue;   // 没图就不留空 img
                }
            } else if (tag.equals("a")) {
                String href = absUrl(attrOf(raw, "href"), baseUrl);
                if (href.length() > 0) out.append(" href=\"").append(escAttr(href)).append('"');
            } else if (tag.equals("td") || tag.equals("th")) {
                String cs = attrOf(raw, "colspan"), rs = attrOf(raw, "rowspan");
                if (cs != null && cs.matches("\\d{1,2}")) out.append(" colspan=\"").append(cs).append('"');
                if (rs != null && rs.matches("\\d{1,2}")) out.append(" rowspan=\"").append(rs).append('"');
            }
            out.append('>');
            i = gt + 1;
            if (out.length() > MAX_HTML) break;
        }
        String s = out.toString();
        if (s.length() > MAX_HTML) s = s.substring(0, MAX_HTML);
        return s.trim();
    }

    private static final String[] JUNK_WORDS = {
        "header", "footer", "navbar", "comment", "share", "related", "recommend",
        "author", "meta", "toolbar", "sidebar", "banner", "popover", "dialog",
        "breadcrumb", "subscribe", "qrcode", "advert", "social", "pagination",
        "copyright", "charge", "directory", "sticky",
        /* 量子位这类站把「扫码关注」弹窗、作者卡塞在正文里（2026-12-04） */
        "weixin_pop", "article_info", "wx_img", "share_box"
    };

    private static boolean isJunkBlock(String tag, String raw) {
        if (!tag.equals("div") && !tag.equals("section") && !tag.equals("figure")) return false;
        String id = attrOf(raw, "id").toLowerCase();
        String cls = attrOf(raw, "class").toLowerCase();
        String both = id + " " + cls;
        if (both.trim().length() == 0) return false;
        for (int i = 0; i < JUNK_WORDS.length; i++) {
            if (both.indexOf(JUNK_WORDS[i]) >= 0) return true;
        }
        return false;
    }

    private static String tagNameOf(String raw) {
        int i = 0;
        while (i < raw.length() && Character.isWhitespace(raw.charAt(i))) i++;
        if (i < raw.length() && raw.charAt(i) == '/') i++;
        StringBuilder sb = new StringBuilder();
        while (i < raw.length()) {
            char c = raw.charAt(i);
            if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (sb.length() > 0 && c >= '0' && c <= '9')) {
                sb.append(Character.toLowerCase(c));
                i++;
            } else break;
        }
        return sb.toString();
    }

    private static String attrOf(String raw, String name) {
        java.util.regex.Matcher m = ATTR_RE.matcher(raw);
        while (m.find()) {
            if (name.equalsIgnoreCase(m.group(1))) {
                String v = m.group(2) != null ? m.group(2) : (m.group(3) != null ? m.group(3) : m.group(4));
                return v == null ? "" : unesc(v);
            }
        }
        return "";
    }

    private static String escAttr(String s) {
        return s.replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;").replace(">", "&gt;");
    }

    /** 相对链接补全；只放行 http(s)/mailto，javascript: 之类直接丢掉 */
    /**
     * 把源里常见的坏链接洗成正常地址：
     *   · https:https://img.xx/a.jpg   （界面新闻的 RSS 就这样，协议套了两层）
     *   · https://a.jiemian.com/https:https://img.xx/a.jpg （外层被拼了源地址）
     *   · data:/blob:/javascript: 这类占位图、脚本一律作废，交给上层跳过
     * 只处理图片/链接，不认识的地址原样返回。
     */
    public static String normUrl(String u) {
        if (u == null) return "";
        u = u.trim();
        if (u.length() == 0) return "";
        for (int i = 0; i < 4; i++) {
            String l = u.toLowerCase(Locale.US);
            if (l.startsWith("data:") || l.startsWith("javascript:") || l.startsWith("vbscript:")
                    || l.startsWith("blob:") || l.startsWith("file:") || l.startsWith("#")) return "";
            /* 协议套两层：把最外面那层剥掉 */
            if (l.startsWith("https:https://") || l.startsWith("https:http://")
                    || l.startsWith("http:https://") || l.startsWith("http:http://")) {
                u = u.substring(u.indexOf(':') + 1);
                continue;
            }
            /* 源地址被拼在前面：https://host/https:https://real —— 从 /https: 处切 */
            int k1 = l.indexOf("/https:"), k2 = l.indexOf("/http:");
            int k = k1 < 0 ? k2 : (k2 < 0 ? k1 : Math.min(k1, k2));
            if (k > 8) { u = u.substring(k + 1); continue; }
            if (l.indexOf("/data:") > 8) return "";      /* 占位图被拼在了源域名后面 */
            break;
        }
        if (u.startsWith("//")) u = "https:" + u;
        return u;
    }

    public static String absUrl(String u, String base) {
        u = normUrl(u);
        if (u.length() == 0) return "";
        String low = u.toLowerCase();
        if (low.startsWith("mailto:")) return u;
        if (u.startsWith("http://") || u.startsWith("https://")) return u;
        if (u.startsWith("//")) return "https:" + u;
        if (base == null || base.length() == 0) return "";
        try {
            java.net.URL b = new java.net.URL(base);
            if (u.startsWith("/")) {
                return b.getProtocol() + "://" + b.getHost()
                    + (b.getPort() > 0 ? ":" + b.getPort() : "") + u;
            }
            String path = b.getPath();
            int slash = path == null ? -1 : path.lastIndexOf('/');
            String dir = slash >= 0 ? path.substring(0, slash + 1) : "/";
            return b.getProtocol() + "://" + b.getHost()
                + (b.getPort() > 0 ? ":" + b.getPort() : "") + dir + u;
        } catch (Exception e) {
            return "";
        }
    }

    /* ---------- 容器 ---------- */



    /** 按标记（id="xx" / class 片段）找到元素，取到它的闭合标签 */
    private static String byMarkRaw(String h, String mark) {
        int i = indexOfIgnore(h, mark, 0);
        if (i < 0) return "";
        int lt = h.lastIndexOf('<', i);
        if (lt < 0) return "";
        String tag = tagNameAt(h, lt);
        if (tag.length() == 0) return "";
        int gt = h.indexOf('>', i);
        if (gt < 0) return "";
        int end = matchEnd(h, gt + 1, tag);
        if (end < 0) return "";
        return h.substring(gt + 1, end);
    }

    private static String byTagRaw(String h, String tag) {
        int a = indexOfIgnore(h, "<" + tag, 0);
        if (a < 0) return "";
        int gt = h.indexOf('>', a);
        if (gt < 0) return "";
        int end = indexOfIgnore(h, "</" + tag + ">", gt);
        if (end < 0) return "";
        return h.substring(gt + 1, end);
    }

    private static String byMark(String h, String mark) {
        int i = indexOfIgnore(h, mark, 0);
        if (i < 0) return "";
        int lt = h.lastIndexOf('<', i);
        if (lt < 0) return "";
        String tag = tagNameAt(h, lt);
        if (tag.length() == 0) return "";
        int gt = h.indexOf('>', i);
        if (gt < 0) return "";
        int end = matchEnd(h, gt + 1, tag);
        if (end < 0) return toText(h.substring(gt + 1));
        return toText(h.substring(gt + 1, end));
    }

    private static String byTag(String h, String tag) {
        int a = indexOfIgnore(h, "<" + tag, 0);
        if (a < 0) return "";
        int gt = h.indexOf('>', a);
        if (gt < 0) return "";
        int end = indexOfIgnore(h, "</" + tag + ">", gt);
        if (end < 0) return toText(h.substring(gt + 1));
        return toText(h.substring(gt + 1, end));
    }

    private static String tagNameAt(String h, int lt) {
        int i = lt + 1;
        StringBuilder sb = new StringBuilder();
        while (i < h.length() && sb.length() < 10) {
            char c = h.charAt(i);
            if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (sb.length() > 0 && ((c >= '0' && c <= '9')))) {
                sb.append(Character.toLowerCase(c));
                i++;
            } else break;
        }
        return sb.toString();
    }

    /** 从 from 开始找 tag 的闭合位置（自己算深度，不靠正则） */
    private static int matchEnd(String h, int from, String tag) {
        String open = "<" + tag;
        String close = "</" + tag;
        int depth = 1, i = from;
        while (i < h.length()) {
            int o = indexOfIgnore(h, open, i);
            int c = indexOfIgnore(h, close, i);
            if (c < 0) return -1;
            if (o >= 0 && o < c) {
                int after = o + open.length();
                char ch = after < h.length() ? h.charAt(after) : '>';
                if (ch == '>' || ch == ' ' || ch == '\t' || ch == '\n' || ch == '\r' || ch == '/') depth++;
                i = Math.max(after, o + 1);
            } else {
                depth--;
                if (depth == 0) return c;
                i = c + close.length();
            }
        }
        return -1;
    }

    /* ---------- 段落兜底 ---------- */

    private static String byParagraphs(String h) {
        List<String> ps = new ArrayList<String>();
        int i = 0;
        while (true) {
            int a = indexOfIgnore(h, "<p", i);
            if (a < 0) break;
            int gt = h.indexOf('>', a);
            if (gt < 0) break;
            int b = indexOfIgnore(h, "</p>", gt);
            if (b < 0) break;
            String seg = toText(h.substring(gt + 1, b));
            if (seg.length() > 0) ps.add(seg);
            i = b + 4;
        }
        int min = ps.size() > 80 ? 30 : 12;
        StringBuilder sb = new StringBuilder();
        for (int k = 0; k < ps.size(); k++) {
            String s = ps.get(k);
            if (s.length() >= min) sb.append(s).append('\n');
        }
        return sb.toString();
    }

    /* ---------- 清洗 ---------- */

    private static String stripBlocks(String h, String tag) {
        StringBuilder sb = new StringBuilder(h.length());
        int i = 0;
        while (i < h.length()) {
            int a = indexOfIgnore(h, "<" + tag, i);
            if (a < 0) { sb.append(h, i, h.length()); break; }
            sb.append(h, i, a);
            int gt = h.indexOf('>', a);
            if (gt < 0) break;
            int b = indexOfIgnore(h, "</" + tag + ">", gt);
            if (b < 0) break;
            i = b + tag.length() + 3;
        }
        return sb.toString();
    }

    private static String stripComments(String h) {
        StringBuilder sb = new StringBuilder(h.length());
        int i = 0;
        while (i < h.length()) {
            int a = h.indexOf("<!--", i);
            if (a < 0) { sb.append(h, i, h.length()); break; }
            sb.append(h, i, a);
            int b = h.indexOf("-->", a + 4);
            if (b < 0) break;
            i = b + 3;
        }
        return sb.toString();
    }

    /** HTML 片段 → 纯文本（块级标签换行） */
    private static String toText(String seg) {
        if (seg == null || seg.length() == 0) return "";
        StringBuilder sb = new StringBuilder(seg.length());
        int i = 0;
        while (i < seg.length()) {
            char c = seg.charAt(i);
            if (c != '<') { sb.append(c); i++; continue; }
            int gt = seg.indexOf('>', i);
            if (gt < 0) { sb.append(seg, i, seg.length()); break; }
            String tag = seg.substring(i + 1, Math.min(gt, i + 24)).toLowerCase();
            boolean block = tag.startsWith("br") || tag.startsWith("/p") || tag.startsWith("/div")
                    || tag.startsWith("/h") || tag.startsWith("/li") || tag.startsWith("/tr")
                    || tag.startsWith("/section") || tag.startsWith("/blockquote")
                    || tag.startsWith("/article") || tag.startsWith("/pre")
                    || tag.startsWith("p ") || tag.startsWith("p>") || tag.startsWith("div");
            if (block) sb.append('\n');
            i = gt + 1;
        }
        return unesc(sb.toString());
    }

    private static String unesc(String s) {
        s = s.replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">")
                .replace("&quot;", "\"").replace("&#39;", "'").replace("&apos;", "'")
                .replace("&mdash;", "—").replace("&ndash;", "–").replace("&hellip;", "…")
                .replace("&ldquo;", "“").replace("&rdquo;", "”").replace("&lsquo;", "‘")
                .replace("&rsquo;", "’").replace("&amp;", "&");
        // 数字实体 &#123; / &#x1F600;
        StringBuilder sb = new StringBuilder(s.length());
        int i = 0;
        while (i < s.length()) {
            int a = s.indexOf("&#", i);
            if (a < 0) { sb.append(s, i, s.length()); break; }
            sb.append(s, i, a);
            int b = s.indexOf(';', a);
            if (b < 0 || b - a > 10) { sb.append(s, a, Math.min(a + 2, s.length())); i = a + 2; continue; }
            String num = s.substring(a + 2, b);
            int cp = -1;
            try {
                if (num.startsWith("x") || num.startsWith("X")) cp = Integer.parseInt(num.substring(1), 16);
                else cp = Integer.parseInt(num);
            } catch (Exception e) { cp = -1; }
            if (cp > 0 && cp < 0x110000) sb.appendCodePoint(cp);
            else sb.append(s, a, b + 1);
            i = b + 1;
        }
        return sb.toString();
    }

    /** 行级整理：trim、去纯符号行、合并空行、去相邻重复 */
    private static String tidy(String s) {
        String[] lines = s.split("\n");
        StringBuilder sb = new StringBuilder(s.length());
        String last = "";
        boolean blank = true;
        for (int i = 0; i < lines.length; i++) {
            String l = lines[i].replace('\u00a0', ' ').replace('\u3000', ' ');
            l = l.replaceAll("[ \\t\\r]+", " ").trim();
            if (l.length() == 0) {
                if (sb.length() > 0 && sb.charAt(sb.length() - 1) != '\n') sb.append('\n');
                blank = true;
                continue;
            }
            if (l.length() <= 2 && !l.matches(".*[\\p{L}\\p{N}].*")) continue;
            if (l.equals(last)) continue;
            sb.append(l).append('\n');
            last = l;
            blank = false;
        }
        return sb.toString().trim();
    }

    /* ---------- 工具 ---------- */

    private static int indexOfIgnore(String h, String needle, int from) {
        if (needle.length() == 0) return from;
        int n = h.length() - needle.length();
        for (int i = Math.max(0, from); i <= n; i++) {
            if (h.regionMatches(true, i, needle, 0, needle.length())) return i;
        }
        return -1;
    }

    /** 从 HTML 头部猜编码：Content-Type 或 meta charset */
    public static String charsetOf(byte[] data, String contentType) {
        String ct = contentType == null ? "" : contentType.toLowerCase();
        int i = ct.indexOf("charset=");
        if (i >= 0) {
            String cs = ct.substring(i + 8).trim();
            int e = cs.indexOf(';');
            if (e > 0) cs = cs.substring(0, e);
            cs = cs.replace("\"", "").replace("'", "").trim();
            if (cs.length() > 0) return cs;
        }
        String head = new String(data, 0, Math.min(data.length, 4096), java.nio.charset.Charset.forName("ISO-8859-1")).toLowerCase();
        int m = head.indexOf("charset=");
        if (m >= 0) {
            String cs = head.substring(m + 8, Math.min(head.length(), m + 30));
            int e = cs.indexOf('"');
            if (e < 0) e = cs.indexOf('\'');
            if (e < 0) e = cs.indexOf('>');
            if (e < 0) e = cs.indexOf(' ');
            if (e >= 0) cs = cs.substring(0, e);
            cs = cs.trim();
            if (cs.length() > 0) return cs;
        }
        return "utf-8";
    }

    public static String decode(byte[] data, String contentType) {
        String cs = charsetOf(data, contentType);
        try {
            return new String(data, java.nio.charset.Charset.forName(normalizeCharset(cs)));
        } catch (Exception e) {
            return new String(data, java.nio.charset.Charset.forName("UTF-8"));
        }
    }

    private static String normalizeCharset(String cs) {
        String c = cs.toLowerCase();
        if (c.equals("gb2312") || c.equals("gbk") || c.equals("gb18030")) return "GBK";
        return cs;
    }
}
