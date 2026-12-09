package me.nexusgo.app;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Offline link previews. The sender (who may have internet) reads the page's title, site name and image and
 * sends them along with the message, so the receiver sees the card on a Wi-Fi with no internet.
 * Everything here is pure text work so it can be tested off-device; the fetching lives in NexusEngine.
 */
final class LinkPreview {

    static final int MAX_HTML = 512 * 1024;
    static final int MAX_IMAGE = 3 * 1024 * 1024;
    static final int MAX_THUMB_B64 = 48 * 1024;
    static final int MAX_TITLE = 160;
    static final int MAX_DESC = 200;
    static final int MAX_SITE = 60;

    private static final Pattern URL = Pattern.compile("(https?://[^\\s<>\"']+|www\\.[^\\s<>\"']+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern META = Pattern.compile("<meta\\b[^>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern ATTR = Pattern.compile("([a-zA-Z:_-]+)\\s*=\\s*(\"([^\"]*)\"|'([^']*)')");
    private static final Pattern TITLE = Pattern.compile("<title[^>]*>([\\s\\S]*?)</title>", Pattern.CASE_INSENSITIVE);

    private LinkPreview() {}

    static final class Page {
        String title = "";
        String desc = "";
        String site = "";
        String image = "";
    }

    /** The first web link in a message, trimmed of trailing punctuation, or null. Matches the bubble's link rule. */
    static String firstUrl(String text) {
        if (text == null) return null;
        Matcher m = URL.matcher(text);
        if (!m.find()) return null;
        String url = m.group(1).replaceAll("[.,!?;:)\\]]+$", "");
        if (url.toLowerCase(Locale.ROOT).startsWith("www.")) url = "https://" + url;
        if (url.length() > 2000) return null;
        return url;
    }

    /** Reads og:/twitter: tags and the title from a page's head. */
    static Page parse(String html, String pageUrl) {
        Page page = new Page();
        if (html == null) return page;
        int end = indexOfIgnoreCase(html, "</head>");
        String head = end > 0 ? html.substring(0, end) : html;
        Matcher m = META.matcher(head);
        String ogTitle = "", twTitle = "", ogDesc = "", desc = "", ogImage = "", twImage = "", ogSite = "";
        while (m.find()) {
            String key = "", content = null;
            Matcher a = ATTR.matcher(m.group());
            while (a.find()) {
                String name = a.group(1).toLowerCase(Locale.ROOT);
                String value = a.group(3) != null ? a.group(3) : a.group(4);
                if (name.equals("property") || name.equals("name")) key = value.toLowerCase(Locale.ROOT).trim();
                else if (name.equals("content")) content = value;
            }
            if (content == null) continue;
            switch (key) {
                case "og:title": if (ogTitle.isEmpty()) ogTitle = content; break;
                case "twitter:title": if (twTitle.isEmpty()) twTitle = content; break;
                case "og:description": if (ogDesc.isEmpty()) ogDesc = content; break;
                case "description": if (desc.isEmpty()) desc = content; break;
                case "og:image": case "og:image:url": case "og:image:secure_url": if (ogImage.isEmpty()) ogImage = content; break;
                case "twitter:image": case "twitter:image:src": if (twImage.isEmpty()) twImage = content; break;
                case "og:site_name": if (ogSite.isEmpty()) ogSite = content; break;
                default: break;
            }
        }
        String title = !ogTitle.isEmpty() ? ogTitle : twTitle;
        if (title.isEmpty()) {
            Matcher t = TITLE.matcher(head);
            if (t.find()) title = t.group(1);
        }
        page.title = clip(decode(title), MAX_TITLE);
        page.desc = clip(decode(!ogDesc.isEmpty() ? ogDesc : desc), MAX_DESC);
        page.site = clip(decode(!ogSite.isEmpty() ? ogSite : host(pageUrl)), MAX_SITE);
        page.image = resolve(pageUrl, decode(!ogImage.isEmpty() ? ogImage : twImage));
        return page;
    }

    /** Absolute http(s) URL for an image reference, or "". */
    static String resolve(String base, String ref) {
        if (ref == null || ref.trim().isEmpty()) return "";
        try {
            java.net.URI out = new java.net.URI(base).resolve(ref.trim());
            String scheme = out.getScheme() == null ? "" : out.getScheme().toLowerCase(Locale.ROOT);
            return scheme.equals("http") || scheme.equals("https") ? out.toString() : "";
        } catch (Exception e) {
            return "";
        }
    }

    static String host(String url) {
        try {
            String h = new java.net.URI(url).getHost();
            if (h == null) return "";
            return h.startsWith("www.") ? h.substring(4) : h;
        } catch (Exception e) {
            return "";
        }
    }

    /**
     * What a receiver keeps from a preview frame: the URL must be in the message text, fields are trimmed,
     * and the thumbnail must be a small base64 JPEG. Returns null if nothing worth showing.
     */
    static JSONObject clean(JSONObject in, String messageText) {
        if (in == null) return null;
        String url = in.optString("url", "");
        String first = firstUrl(messageText);
        if (url.isEmpty() || first == null || !url.equals(first)) return null;
        String title = clip(in.optString("title", ""), MAX_TITLE);
        String desc = clip(in.optString("desc", ""), MAX_DESC);
        String site = clip(in.optString("site", ""), MAX_SITE);
        String thumb = in.optString("thumb", "");
        if (thumb.length() > MAX_THUMB_B64 || !thumb.matches("[A-Za-z0-9+/=]*")) thumb = "";
        if (title.isEmpty() && thumb.isEmpty()) return null;
        try {
            JSONObject out = new JSONObject();
            out.put("url", url);
            out.put("title", title);
            if (!desc.isEmpty()) out.put("desc", desc);
            out.put("site", site.isEmpty() ? host(url) : site);
            if (!thumb.isEmpty()) out.put("thumb", thumb);
            return out;
        } catch (Exception e) {
            return null;
        }
    }

    static String decode(String s) {
        if (s == null) return "";
        String out = s.replaceAll("<[^>]+>", " ")
            .replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'").replace("&#x27;", "'")
            .replace("&apos;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&nbsp;", " ");
        Matcher num = Pattern.compile("&#(x?)([0-9a-fA-F]{1,6});").matcher(out);
        StringBuffer sb = new StringBuffer();
        while (num.find()) {
            int cp;
            try { cp = Integer.parseInt(num.group(2), num.group(1).isEmpty() ? 10 : 16); } catch (Exception e) { cp = '?'; }
            String rep = Character.isValidCodePoint(cp) ? new String(Character.toChars(cp)) : "";
            num.appendReplacement(sb, Matcher.quoteReplacement(rep));
        }
        num.appendTail(sb);
        return sb.toString().replaceAll("\\s+", " ").trim();
    }

    static String clip(String s, int max) {
        if (s == null) return "";
        s = s.replaceAll("[\\p{Cntrl}]", " ").trim();
        if (s.length() <= max) return s;
        return s.substring(0, max - 1).trim() + "…";
    }

    private static int indexOfIgnoreCase(String s, String what) {
        return s.toLowerCase(Locale.ROOT).indexOf(what);
    }
}
