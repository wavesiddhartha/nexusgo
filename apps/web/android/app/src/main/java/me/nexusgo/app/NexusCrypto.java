package me.nexusgo.app;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.List;

/** P-256 identity. Payload strings match apps/presence/protocol.mjs. */
public final class NexusCrypto {

    private NexusCrypto() {}

    public static KeyPair generate() throws Exception {
        KeyPairGenerator gen = KeyPairGenerator.getInstance("EC");
        gen.initialize(new ECGenParameterSpec("secp256r1"));
        return gen.generateKeyPair();
    }

    public static String b64(byte[] raw) {
        return Base64.getEncoder().encodeToString(raw);
    }

    public static byte[] b64d(String raw) {
        return Base64.getDecoder().decode(raw);
    }

    public static String deviceId(byte[] spki) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(spki);
        StringBuilder sb = new StringBuilder(16);
        for (int i = 0; i < 8; i++) sb.append(String.format("%02x", digest[i]));
        return sb.toString();
    }

    public static String cleanName(String raw) {
        if (raw == null) return "";
        String s = raw.trim().replaceAll("[\\u0000-\\u001F\\u007F]", "");
        int count = s.codePointCount(0, s.length());
        if (count > 24) s = s.substring(0, s.offsetByCodePoints(0, 24));
        return s;
    }

    public static String beaconPayload(String id, String name, int rev, int port, long seq) {
        return "NEXUS2\n" + id + "\n" + name + "\n" + rev + "\n" + port + "\n" + seq;
    }

    public static String helloPayload(String id, String name, int rev, int port, String nonce) {
        return "NEXUS2-HELLO\n" + id + "\n" + name + "\n" + rev + "\n" + port + "\n" + nonce;
    }

    public static String proofPayload(String id, String nonce) {
        return "NEXUS2-PROOF\n" + id + "\n" + nonce;
    }

    public static String sign(PrivateKey key, String payload) throws Exception {
        Signature sig = Signature.getInstance("SHA256withECDSA");
        sig.initSign(key);
        sig.update(payload.getBytes(StandardCharsets.UTF_8));
        return b64(sig.sign());
    }

    public static boolean verify(PublicKey key, String payload, String sigB64) {
        try {
            Signature sig = Signature.getInstance("SHA256withECDSA");
            sig.initVerify(key);
            sig.update(payload.getBytes(StandardCharsets.UTF_8));
            return sig.verify(b64d(sigB64));
        } catch (Exception e) {
            return false;
        }
    }

    public static PrivateKey privateKey(String pkcs8) throws Exception {
        return KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(b64d(pkcs8)));
    }

    public static PublicKey publicKey(String spki) throws Exception {
        return KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(b64d(spki)));
    }

    /** CLI used by apps/presence/protocol.test.mjs. Not called from the app. */
    public static void main(String[] args) throws Exception {
        if (args.length < 2) throw new IllegalArgumentException("usage");
        List<String> lines = Files.readAllLines(Path.of(args[1]), StandardCharsets.UTF_8);
        if ("check".equals(args[0])) {
            String pub = lines.get(0).trim();
            String payload = new String(Base64.getDecoder().decode(lines.get(2).trim()), StandardCharsets.UTF_8);
            String sig = lines.get(3).trim();
            String id = lines.get(4).trim();
            if (!deviceId(b64d(pub)).equals(id)) throw new IllegalStateException("id");
            if (!verify(publicKey(pub), payload, sig)) throw new IllegalStateException("sig");
            System.out.println("ok");
            return;
        }
        if ("sign".equals(args[0])) {
            String reply = new String(Base64.getDecoder().decode(lines.get(1).trim()), StandardCharsets.UTF_8);
            System.out.println(sign(privateKey(lines.get(0).trim()), reply));
            return;
        }
        throw new IllegalArgumentException(args[0]);
    }
}
