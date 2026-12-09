package me.nexusgo.app;

import java.util.Calendar;
import java.util.Iterator;
import java.util.Map;
import java.util.TimeZone;
import java.util.TreeMap;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Data saved counter: bytes moved phone-to-phone (sent and received, in chats, rooms and QR drops) that would
 * otherwise have gone over mobile data, plus bytes smart sync didn't need to move at all (kept separately).
 * Counted per calendar month in the phone's time zone; a new month starts at zero on the 1st and old months stay
 * as history. A manual reset zeroes this month and the all-time total, and keeps older months.
 */
final class DataSaved {
    static final int KEEP_MONTHS = 36;

    static final class Month {
        long sent, received, skipped;
        long total() { return sent + received + skipped; }
    }

    final TreeMap<String, Month> months = new TreeMap<>();
    long allSent, allReceived, allSkipped;
    long resetAt;
    private final TimeZone zone;

    DataSaved(TimeZone zone) { this.zone = zone == null ? TimeZone.getDefault() : zone; }

    String monthKey(long now) {
        Calendar c = Calendar.getInstance(zone);
        c.setTimeInMillis(now);
        return String.format(java.util.Locale.ROOT, "%04d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1);
    }

    private Month month(long now) {
        String key = monthKey(now);
        Month m = months.get(key);
        if (m == null) {
            m = new Month();
            months.put(key, m);
            while (months.size() > KEEP_MONTHS) months.pollFirstEntry();
        }
        return m;
    }

    synchronized void addSent(long bytes, long now) { if (bytes > 0) { month(now).sent += bytes; allSent += bytes; } }
    synchronized void addReceived(long bytes, long now) { if (bytes > 0) { month(now).received += bytes; allReceived += bytes; } }
    synchronized void addSkipped(long bytes, long now) { if (bytes > 0) { month(now).skipped += bytes; allSkipped += bytes; } }

    synchronized Month thisMonth(long now) {
        Month m = months.get(monthKey(now));
        return m == null ? new Month() : m;
    }

    synchronized long allTime() { return allSent + allReceived + allSkipped; }

    synchronized void reset(long now) {
        months.remove(monthKey(now));
        allSent = allReceived = allSkipped = 0;
        resetAt = now;
    }

    synchronized JSONObject toJson() {
        JSONObject o = new JSONObject();
        try {
            JSONObject ms = new JSONObject();
            for (Map.Entry<String, Month> e : months.entrySet()) {
                ms.put(e.getKey(), new JSONArray().put(e.getValue().sent).put(e.getValue().received).put(e.getValue().skipped));
            }
            o.put("months", ms);
            o.put("all", new JSONArray().put(allSent).put(allReceived).put(allSkipped));
            o.put("resetAt", resetAt);
        } catch (Exception ignored) {}
        return o;
    }

    synchronized void load(String json) {
        months.clear();
        allSent = allReceived = allSkipped = 0;
        resetAt = 0;
        if (json == null || json.isEmpty()) return;
        try {
            JSONObject o = new JSONObject(json);
            JSONObject ms = o.optJSONObject("months");
            if (ms != null) {
                for (Iterator<String> it = ms.keys(); it.hasNext();) {
                    String k = it.next();
                    JSONArray a = ms.optJSONArray(k);
                    if (a == null || !k.matches("\\d{4}-\\d{2}")) continue;
                    Month m = new Month();
                    m.sent = Math.max(0, a.optLong(0)); m.received = Math.max(0, a.optLong(1)); m.skipped = Math.max(0, a.optLong(2));
                    months.put(k, m);
                }
            }
            JSONArray all = o.optJSONArray("all");
            if (all != null) { allSent = Math.max(0, all.optLong(0)); allReceived = Math.max(0, all.optLong(1)); allSkipped = Math.max(0, all.optLong(2)); }
            resetAt = o.optLong("resetAt");
            while (months.size() > KEEP_MONTHS) months.pollFirstEntry();
        } catch (Exception ignored) {
            months.clear(); // a damaged counter starts again rather than crash
        }
    }

    /** What the Profile card shows. */
    synchronized JSONObject summary(long now) {
        JSONObject o = new JSONObject();
        try {
            Month m = thisMonth(now);
            o.put("month", monthKey(now));
            o.put("monthSent", m.sent);
            o.put("monthReceived", m.received);
            o.put("monthSkipped", m.skipped);
            o.put("monthTotal", m.total());
            o.put("allTime", allTime());
            o.put("allSkipped", allSkipped);
            o.put("resetAt", resetAt);
            JSONArray hist = new JSONArray();
            for (Map.Entry<String, Month> e : months.descendingMap().entrySet()) {
                hist.put(new JSONObject().put("month", e.getKey()).put("total", e.getValue().total()).put("skipped", e.getValue().skipped));
            }
            o.put("history", hist);
        } catch (Exception ignored) {}
        return o;
    }
}
