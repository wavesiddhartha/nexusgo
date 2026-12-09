package me.nexusgo.app;

import static org.junit.Assert.*;

import org.json.JSONObject;
import org.junit.Test;

public class LinkPreviewTest {

    @Test public void firstUrlTrimsPunctuationAndAddsScheme() {
        assertEquals("https://example.com/a?b=1", LinkPreview.firstUrl("look https://example.com/a?b=1)."));
        assertEquals("https://www.nepal.gov.np", LinkPreview.firstUrl("see www.nepal.gov.np, ok"));
        assertNull(LinkPreview.firstUrl("no links here"));
        assertNull(LinkPreview.firstUrl(null));
    }

    @Test public void parsesOpenGraphFirst() {
        String html = "<html><head><title>Fallback</title>"
            + "<meta property=\"og:title\" content=\"Trek &amp; Tea\">"
            + "<meta content='Short trip' property='og:description'>"
            + "<meta property=\"og:image\" content=\"/img/cover.jpg\">"
            + "<meta property=\"og:site_name\" content=\"Hike Blog\"></head><body>x</body></html>";
        LinkPreview.Page p = LinkPreview.parse(html, "https://hike.example/posts/1");
        assertEquals("Trek & Tea", p.title);
        assertEquals("Short trip", p.desc);
        assertEquals("Hike Blog", p.site);
        assertEquals("https://hike.example/img/cover.jpg", p.image);
    }

    @Test public void fallsBackToTitleTagAndHost() {
        LinkPreview.Page p = LinkPreview.parse("<head><title>\n  Hello &#8212; World </title></head>", "https://www.site.example/");
        assertEquals("Hello — World", p.title);
        assertEquals("site.example", p.site);
        assertEquals("", p.image);
    }

    @Test public void ignoresMetaInBodyAndBadImageSchemes() {
        String html = "<head><meta property=\"og:image\" content=\"javascript:alert(1)\"></head><body><meta property=\"og:title\" content=\"Nope\"></body>";
        LinkPreview.Page p = LinkPreview.parse(html, "https://a.example/");
        assertEquals("", p.title);
        assertEquals("", p.image);
    }

    @Test public void longTitlesAreClipped() {
        StringBuilder t = new StringBuilder();
        for (int i = 0; i < 400; i++) t.append('a');
        LinkPreview.Page p = LinkPreview.parse("<head><title>" + t + "</title></head>", "https://a.example/");
        assertEquals(LinkPreview.MAX_TITLE, p.title.length());
        assertTrue(p.title.endsWith("…"));
    }

    @Test public void receiverKeepsOnlyAPreviewForTheLinkInTheText() throws Exception {
        JSONObject in = new JSONObject().put("url", "https://a.example/x").put("title", "A").put("site", "a.example").put("thumb", "QUJD");
        assertNotNull(LinkPreview.clean(in, "hi https://a.example/x"));
        assertNull(LinkPreview.clean(in, "hi https://evil.example/x"));
        assertNull(LinkPreview.clean(in, "no link"));
        JSONObject bad = new JSONObject(in.toString()).put("thumb", "<script>");
        assertFalse(LinkPreview.clean(bad, "https://a.example/x").has("thumb"));
        JSONObject empty = new JSONObject().put("url", "https://a.example/x");
        assertNull(LinkPreview.clean(empty, "https://a.example/x"));
    }
}
