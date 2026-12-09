package me.nexusgo.app;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Room broadcast bookkeeping, kept pure so it can be unit tested:
 * the room this phone hosts (members, cap, relay dedupe), the room it joined, and rooms heard nearby.
 */
final class RoomState {
    static final int MAX_MEMBERS = 32;
    static final int MAX_NAME = 32;
    /** A nearby room disappears when its host's beacons stop for this long. */
    static final long NEARBY_TTL_MS = 12_000L;

    static final class Nearby {
        String id, name, hostId, hostName;
        int count;
        long seen;
    }

    // Hosting
    String hostedId = "";
    String hostedName = "";
    final Map<String, String> members = new LinkedHashMap<>(); // peerId -> name (host not included)
    private final Set<String> relayed = Collections.newSetFromMap(new LinkedHashMap<String, Boolean>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Boolean> e) { return size() > 2000; }
    });

    // Joined
    String joinedId = "";
    String joinedHost = "";
    String joinedName = "";
    final List<String[]> joinedMembers = new ArrayList<>(); // {id, name}, host first
    /** When the link to the joined room's host dropped (0 while linked). */
    long hostLostAt;
    /** A member gives up on a host that has been unreachable this long. */
    static final long HOST_GRACE_MS = 60_000L;

    // Nearby
    final Map<String, Nearby> nearby = new LinkedHashMap<>();

    static String cleanRoomName(String raw) {
        String n = raw == null ? "" : raw.replaceAll("[\\p{Cntrl}]", " ").replaceAll("\\s+", " ").trim();
        if (n.length() > MAX_NAME) n = n.substring(0, MAX_NAME).trim();
        return n;
    }

    static boolean validRoomId(String id) {
        return id != null && id.matches("[0-9a-f]{8,32}");
    }

    boolean hosting() { return !hostedId.isEmpty(); }
    boolean joined() { return !joinedId.isEmpty(); }

    /** Starts hosting. Leaving a joined room first is the caller's job. */
    void host(String id, String name) {
        hostedId = id;
        hostedName = name;
        members.clear();
        relayed.clear();
    }

    void endHosting() {
        hostedId = "";
        hostedName = "";
        members.clear();
        relayed.clear();
    }

    /** Adds a member to the hosted room. False when it isn't ours, or it's full. */
    boolean addMember(String roomId, String peerId, String name) {
        if (!hosting() || !hostedId.equals(roomId) || peerId == null || peerId.isEmpty()) return false;
        if (members.containsKey(peerId)) { members.put(peerId, name); return true; }
        if (members.size() + 1 >= MAX_MEMBERS) return false;
        members.put(peerId, name == null ? "" : name);
        return true;
    }

    boolean removeMember(String peerId) {
        return members.remove(peerId) != null;
    }

    /** Count shown to others: host plus members. */
    int count() { return hosting() ? members.size() + 1 : 0; }

    /** True the first time a message id is seen, so a relay never loops or doubles. */
    boolean firstSeen(String msgId) {
        if (msgId == null || msgId.isEmpty()) return false;
        return relayed.add(msgId);
    }

    /** Peers a message from `from` must be relayed to: every member except the sender. */
    List<String> relayTargets(String from) {
        List<String> out = new ArrayList<>();
        for (String id : members.keySet()) if (!id.equals(from)) out.add(id);
        return out;
    }

    void join(String roomId, String hostId, String name) {
        joinedId = roomId;
        joinedHost = hostId;
        joinedName = name;
        joinedMembers.clear();
        hostLostAt = 0;
    }

    boolean hostGone(long now) {
        return joined() && hostLostAt > 0 && now - hostLostAt > HOST_GRACE_MS;
    }

    void leave() {
        hostLostAt = 0;
        joinedId = "";
        joinedHost = "";
        joinedName = "";
        joinedMembers.clear();
    }

    void heard(String id, String name, String hostId, String hostName, int count, long now) {
        if (!validRoomId(id)) return;
        Nearby n = nearby.get(id);
        if (n == null) { n = new Nearby(); nearby.put(id, n); }
        n.id = id;
        n.name = cleanRoomName(name);
        n.hostId = hostId;
        n.hostName = hostName;
        n.count = Math.max(1, Math.min(MAX_MEMBERS, count));
        n.seen = now;
    }

    /** Drops rooms whose host went quiet. True when anything changed. */
    boolean expire(long now) {
        boolean changed = false;
        for (java.util.Iterator<Nearby> it = nearby.values().iterator(); it.hasNext();) {
            if (now - it.next().seen > NEARBY_TTL_MS) { it.remove(); changed = true; }
        }
        return changed;
    }

    void forgetHost(String hostId) {
        nearby.values().removeIf(n -> n.hostId.equals(hostId));
    }
}
