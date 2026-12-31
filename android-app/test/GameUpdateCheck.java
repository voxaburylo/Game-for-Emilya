package ua.pribrezhnyrayon.game;

import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.Executors;

/**
 * Проверка обновлений обычной Java на своём маленьком сервере: обрыв, порча, нет связи, новый APK.
 *   javac -cp json.jar -d /tmp/cls android/app/src/main/java/ua/pribrezhnyrayon/game/GameUpdate.java test/GameUpdateCheck.java
 *   java -cp json.jar:/tmp/cls ua.pribrezhnyrayon.game.GameUpdateCheck
 */
public class GameUpdateCheck {

    static Map<String, String> repo = new TreeMap<>();
    static volatile String fault = "";
    static volatile int served;
    static String url;

    static String sha(String s) throws Exception {
        byte[] b = s.getBytes(StandardCharsets.UTF_8);
        MessageDigest d = MessageDigest.getInstance("SHA-1");
        d.update(("blob " + b.length + "\0").getBytes(StandardCharsets.UTF_8));
        StringBuilder x = new StringBuilder();
        for (byte v : d.digest(b)) x.append(String.format("%02x", v));
        return x.toString();
    }

    static String tree() throws Exception {
        return sha(repo.toString());
    }

    static void ok(boolean b, String what) {
        if (!b) throw new AssertionError(what);
        System.out.println("ok  " + what);
    }

    static GameUpdate app(String base, File dir, String build) throws Exception {
        return new GameUpdate(new ByteArrayInputStream(base.getBytes(StandardCharsets.UTF_8)), dir, build, url + "/api", url + "/raw", url + "/site");
    }

    static String read(GameUpdate u, String path) throws Exception {
        File f = u.open(path);
        return f == null ? null : new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
    }

    static boolean check(GameUpdate u) {
        try {
            return u.check(() -> true);
        } catch (Exception e) {
            return false;
        }
    }

    public static void main(String[] a) throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(Executors.newFixedThreadPool(4));
        server.createContext("/", x -> {
            try {
                String p = x.getRequestURI().getPath(), out = null;
                if (p.equals("/api/commits/main")) out = "c".repeat(40);
                else if (p.equals("/api/git/trees/" + "c".repeat(40))) out = "{\"tree\":[{\"path\":\"voxel-field\",\"sha\":\"" + tree() + "\"}]}";
                else if (p.equals("/api/git/trees/" + tree())) {
                    StringBuilder s = new StringBuilder("{\"truncated\":" + fault.equals("cut") + ",\"tree\":[{\"path\":\"walk\",\"type\":\"tree\",\"sha\":\"0\"}");
                    for (Map.Entry<String, String> e : repo.entrySet()) s.append(",{\"path\":\"" + e.getKey() + "\",\"type\":\"blob\",\"sha\":\"" + sha(e.getValue())
                        + "\",\"size\":" + e.getValue().getBytes(StandardCharsets.UTF_8).length + "}");
                    out = s + "]}";
                } else if (p.startsWith("/raw/") || p.startsWith("/site/")) {
                    out = repo.get(p.replaceFirst("^/raw/c+/voxel-field/|^/site/", ""));
                    served++;
                    if (p.endsWith("b.js") && fault.equals("spoil")) out = out.replace('2', '3');
                    if (p.endsWith("b.js") && fault.equals("break")) {
                        x.sendResponseHeaders(200, 1000);
                        x.getResponseBody().write(1);
                        x.close();
                        return;
                    }
                    if (p.startsWith("/raw/") && fault.equals("raw")) out = null;
                }
                byte[] b = out == null ? new byte[0] : out.getBytes(StandardCharsets.UTF_8);
                x.sendResponseHeaders(out == null || fault.equals("down") ? 500 : 200, b.length == 0 ? -1 : b.length);
                if (b.length > 0) x.getResponseBody().write(b);
                x.close();
            } catch (Exception e) {
                e.printStackTrace();
            }
        });
        server.start();
        url = "http://127.0.0.1:" + server.getAddress().getPort();

        repo.put("walk/index.html", "<head>1");
        repo.put("walk/a.js", "a1");
        repo.put("walk/b.js", "b1");
        repo.put("walk/pc.webp", "pc1");
        String base = tree() + "\n! -4k\\.\n! ^tests/\n- walk/pc.webp\n";
        for (String p : new String[] { "walk/index.html", "walk/a.js", "walk/b.js" }) base += "+ " + sha(repo.get(p)) + " " + p + "\n";
        File dir = Files.createTempDirectory("upd").toFile();

        GameUpdate u = app(base, dir, "1");
        ok(check(u) && !u.ready() && served == 0, "та же версия: ничего не качаем");

        repo.put("walk/b.js", "b2");
        repo.put("walk/pc.webp", "pc2");
        repo.put("walk/новый файл.js", "n2");
        repo.put("walk/x-4k.mp4", "big");
        repo.put("tests/t.js", "t");
        for (String f : new String[] { "down", "cut", "spoil", "break" }) {
            fault = f;
            ok(!check(u) && !u.ready(), "сбой " + f + ": версия не готова");
            u = app(base, dir, "1");
            ok(u.open("/walk/b.js") == null && u.open("/walk/новый файл.js") == null, "сбой " + f + ": после перезапуска прежняя игра");
        }
        fault = "";
        served = 0;
        ok(!u.check(() -> false) && served == 0 && !u.ready(), "без Wi-Fi не качаем");
        ok(check(u) && u.ready() && served == 1, "докачали только недостающее");
        ok(u.open("/walk/b.js") == null, "до перезапуска прежняя игра целиком");
        u = app(base, dir, "1");
        ok("b2".equals(read(u, "/walk/b.js")) && "n2".equals(read(u, "/walk/новый файл.js")), "после перезапуска новая");
        ok(u.open("/walk/a.js") == null && u.open("/walk/pc.webp") == null && u.open("/walk/x-4k.mp4") == null && u.open("/") == null, "остальное из приложения");

        fault = "down";
        ok(!check(u) && "b2".equals(read(app(base, dir, "1"), "/walk/b.js")), "без интернета работает скачанная версия");
        fault = "raw";
        repo.put("walk/a.js", "a3");
        ok(check(u) && u.ready(), "запасной адрес");
        fault = "";
        u = app(base, dir, "1");
        ok("a3".equals(read(u, "/walk/a.js")) && "b2".equals(read(u, "/walk/b.js")), "второе обновление поверх первого");
        repo.put("walk/b.js", "b1");
        ok(check(u) && "b2".equals(read(u, "/walk/b.js")), "откат на сайте: пока играем, файлы на месте");
        u = app(base, dir, "1");
        ok(u.open("/walk/b.js") == null && check(u) && !new File(dir, sha("b2")).exists(), "откат пришёл, лишнее удалено");

        Files.write(new File(dir, sha("a3")).toPath(), new byte[0]);
        ok(app(base, dir, "1").open("/walk/a.js") == null, "файл пропал с диска: игра из приложения");
        u = app(base, dir, "1");
        ok(check(u) && "a3".equals(read(u = app(base, dir, "1"), "/walk/a.js")), "и снова обновилась");
        ok(app(base.replaceFirst("^\\w+", "d".repeat(40)), dir, "1").open("/walk/a.js") == null, "тот же номер, но другая игра внутри: тоже не мешает");
        ok(check(u = app(base, dir, "1")) && "a3".equals(read(u = app(base, dir, "1"), "/walk/a.js")), "обновилась ещё раз");
        ok(app(base, dir, "2").open("/walk/a.js") == null, "новый APK: старое обновление не мешает");
        server.stop(0);
        System.exit(0);
    }
}
