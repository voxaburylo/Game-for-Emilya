package ua.pribrezhnyrayon.game;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Обновления «по воздуху»: приложение сверяет свои файлы игры с последней версией (ветка main на GitHub,
 * из неё же собирается сайт) и скачивает только изменившиеся. Контрольные суммы берёт из самого git.
 *
 * Новая версия включается только целиком и только при следующем запуске: пока не скачан и не проверен
 * каждый файл, игра работает на прежней. Файлы из установочного пакета не копируются и не меняются.
 *
 * В папке dir: файлы с именем-суммой, список now (что работает сейчас) и next (что включится при запуске).
 * Без классов Android: проверяется обычной Java (test/GameUpdateCheck.java).
 */
public class GameUpdate {

    private static final class Entry {

        final String sha, path;
        final long size;

        Entry(String sha, long size, String path) {
            this.sha = sha;
            this.size = size;
            this.path = path;
        }
    }

    private static final class Version {

        String tree;
        final Map<String, Entry> files = new HashMap<>();
    }

    private final File dir;
    private final String api, raw, site;
    /** Сборка приложения и версия игры внутри неё: обновление считалось именно от них. */
    private final String build;
    private final Map<String, String> inside = new HashMap<>();
    private final Set<String> unused = new HashSet<>();
    private final List<Pattern> skip = new ArrayList<>();
    private final String baseTree;
    private final Version now;
    private volatile Version next;
    private volatile boolean stopped;

    /** base — список файлов, вложенных в приложение (www/base.txt); build — номер сборки приложения. */
    public GameUpdate(InputStream base, File dir, String build, String api, String raw, String site) throws IOException {
        this.dir = dir;
        this.api = api;
        this.raw = raw;
        this.site = site;
        try (BufferedReader in = new BufferedReader(new InputStreamReader(base, StandardCharsets.UTF_8))) {
            baseTree = in.readLine();
            this.build = build + "-" + baseTree;
            for (String line; (line = in.readLine()) != null; ) {
                String rest = line.substring(2);
                if (line.charAt(0) == '!') skip.add(Pattern.compile(rest));
                else if (line.charAt(0) == '-') unused.add(rest);
                else inside.put(rest.substring(41), rest.substring(0, 40));
            }
        }
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Нет папки для обновлений");
        File ready = new File(dir, "next"), current = new File(dir, "now");
        if (ready.exists()) {
            if (read(ready) != null) ready.renameTo(current);
            else ready.delete();
        }
        now = read(current);
        if (now == null) current.delete();
    }

    /** Список версии, если она для этой сборки приложения и все её файлы на месте; иначе null. */
    private Version read(File list) {
        try (BufferedReader in = new BufferedReader(new InputStreamReader(new FileInputStream(list), StandardCharsets.UTF_8))) {
            Version v = new Version();
            String[] head = String.valueOf(in.readLine()).split(" ");
            // Поставили новое приложение: внутри него уже более свежая игра.
            if (head.length != 2 || !head[0].equals(build)) return null;
            v.tree = head[1];
            for (String line; (line = in.readLine()) != null; ) {
                if (line.equals("end")) return v;
                String[] p = line.split(" ", 3);
                Entry e = new Entry(p[0], Long.parseLong(p[1]), p[2]);
                if (!have(e)) return null;
                v.files.put(e.path, e);
            }
        } catch (IOException | RuntimeException ignored) {}
        return null;
    }

    private File file(Entry e) {
        return new File(dir, e.sha);
    }

    private boolean have(Entry e) {
        File f = file(e);
        return f.isFile() && f.length() == e.size;
    }

    /** Обновлённый файл игры или null, если брать надо из приложения. */
    public File open(String path) {
        Entry e = now == null || path.isEmpty() ? null : now.files.get(path.substring(1));
        return e == null ? null : file(e);
    }

    /** Новая версия скачана и ждёт следующего запуска. */
    public boolean ready() {
        return next != null;
    }

    public void stop() {
        stopped = true;
    }

    /** Проверяет обновления, пока приложение открыто. allowed — можно ли сейчас качать (Wi-Fi, игра на экране). */
    public void watch(BooleanSupplier allowed) {
        Thread t = new Thread(() -> {
            // Сначала пусть спокойно загрузится сама игра.
            long wait = 30;
            while (!stopped) {
                try {
                    Thread.sleep(wait * 1000);
                    wait = !allowed.getAsBoolean() ? 60 : check(allowed) ? 1800 : 300;
                } catch (InterruptedException e) {
                    return;
                } catch (Exception e) {
                    // Нет связи или места: игра работает на прежней версии, попробуем позже.
                    wait = 300;
                }
            }
        }, "game-update");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY);
        t.start();
    }

    /** true — у нас последняя версия (или она уже скачана). false — не всё скачалось, продолжим позже. */
    boolean check(BooleanSupplier allowed) throws Exception {
        String commit = text(api + "/commits/main", "application/vnd.github.sha").trim();
        if (!commit.matches("[0-9a-f]{40}")) throw new IOException("Не номер версии");
        String tree = null;
        JSONArray root = new JSONObject(text(api + "/git/trees/" + commit, "application/json")).getJSONArray("tree");
        for (int i = 0; i < root.length(); i++) {
            JSONObject o = root.getJSONObject(i);
            if (o.getString("path").equals("voxel-field")) tree = o.getString("sha");
        }
        if (tree == null) throw new IOException("В новой версии нет игры");
        String mine = next != null ? next.tree : now != null ? now.tree : baseTree;
        if (tree.equals(mine)) {
            clean(null);
            return true;
        }
        Version v = compare(tree);
        List<Entry> need = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        long bytes = 0;
        for (Entry e : v.files.values()) if (!have(e) && seen.add(e.sha)) {
            need.add(e);
            bytes += e.size;
        }
        if (dir.getUsableSpace() < bytes + 200_000_000L) throw new IOException("Мало места");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        for (Entry e : need) pool.execute(() -> {
            Thread.currentThread().setPriority(Thread.MIN_PRIORITY);
            try {
                if (!stopped && allowed.getAsBoolean()) fetch(e, commit);
            } catch (IOException ignored) {}   // не скачался — ниже увидим, что версия не полная
        });
        pool.shutdown();
        pool.awaitTermination(1, TimeUnit.DAYS);
        for (Entry e : v.files.values()) if (!have(e)) return false;
        if (stopped) return false;
        write(v);
        next = v;
        clean(v);
        return true;
    }

    /** Чем новая версия отличается от вложенной в приложение. */
    private Version compare(String tree) throws Exception {
        JSONObject json = new JSONObject(text(api + "/git/trees/" + tree + "?recursive=1", "application/json"));
        JSONArray list = json.getJSONArray("tree");
        if (json.optBoolean("truncated")) throw new IOException("Список неполный");
        Version v = new Version();
        v.tree = tree;
        boolean page = false;
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.getJSONObject(i);
            if (!o.getString("type").equals("blob")) continue;
            String path = o.getString("path"), sha = o.getString("sha");
            page |= path.equals("walk/index.html");
            if (sha.equals(inside.get(path)) || unused.contains(path) || skipped(path)) continue;
            if (!sha.matches("[0-9a-f]{40}")) throw new IOException("Не сумма");
            v.files.put(path, new Entry(sha, o.getLong("size"), path));
        }
        if (!page) throw new IOException("В новой версии нет страницы игры");
        return v;
    }

    private boolean skipped(String path) {
        for (Pattern p : skip) if (p.matcher(path).find()) return true;
        return false;
    }

    private void write(Version v) throws IOException {
        StringBuilder s = new StringBuilder(build + " " + v.tree + "\n");
        for (Entry e : v.files.values()) s.append(e.sha).append(' ').append(e.size).append(' ').append(e.path).append('\n');
        File part = new File(dir, "next.part");
        try (FileOutputStream out = new FileOutputStream(part)) {
            out.write(s.append("end\n").toString().getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        }
        if (!part.renameTo(new File(dir, "next"))) throw new IOException("Не сохранился список");
    }

    /** Удаляет файлы, которые не нужны ни работающей версии, ни той, что ждёт запуска. */
    private void clean(Version fresh) {
        Set<String> keep = new HashSet<>();
        keep.add("now");
        keep.add("next");
        for (Version v : new Version[] { now, next, fresh }) if (v != null) for (Entry e : v.files.values()) keep.add(e.sha);
        File[] all = dir.listFiles();
        if (all != null) for (File f : all) if (!keep.contains(f.getName())) f.delete();
    }

    private void fetch(Entry e, String commit) throws IOException {
        String path;
        try {
            path = new URI(null, null, "/" + e.path, null).toASCIIString();
        } catch (Exception ex) {
            throw new IOException(ex);
        }
        try {
            fetch(e, new URL(raw + "/" + commit + "/voxel-field" + path));
        } catch (IOException ex) {
            // Запасной адрес — сайт. Если там другая версия файла, сумма не сойдётся и он не сохранится.
            fetch(e, new URL(site + path));
        }
    }

    private void fetch(Entry e, URL url) throws IOException {
        File part = new File(dir, e.sha + ".part");
        HttpURLConnection c = open(url);
        try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(part)) {
            MessageDigest sum = MessageDigest.getInstance("SHA-1");
            // Так считает суммы git.
            sum.update(("blob " + e.size + "\0").getBytes(StandardCharsets.UTF_8));
            byte[] buf = new byte[65536];
            long n = 0;
            for (int k; (k = in.read(buf)) > 0; ) {
                n += k;
                if (n > e.size || stopped) throw new IOException("Другой файл");
                sum.update(buf, 0, k);
                out.write(buf, 0, k);
            }
            StringBuilder hex = new StringBuilder();
            for (byte b : sum.digest()) hex.append(String.format("%02x", b));
            if (n != e.size || !hex.toString().equals(e.sha)) throw new IOException("Другой файл");
            out.getFD().sync();
            if (!part.renameTo(file(e))) throw new IOException("Не сохранился");
        } catch (java.security.NoSuchAlgorithmException ex) {
            throw new IOException(ex);
        } finally {
            part.delete();
            c.disconnect();
        }
    }

    private static HttpURLConnection open(URL url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) url.openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setUseCaches(false);
        return c;
    }

    private static String text(String url, String accept) throws IOException {
        HttpURLConnection c = open(new URL(url));
        c.setRequestProperty("Accept", accept);
        c.setRequestProperty("User-Agent", "game-update");
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            for (int k; (k = in.read(buf)) > 0; ) out.write(buf, 0, k);
            return out.toString("UTF-8");
        } finally {
            c.disconnect();
        }
    }
}
