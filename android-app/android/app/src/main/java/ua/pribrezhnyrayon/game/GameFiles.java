package ua.pribrezhnyrayon.game;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.zip.CRC32;

/**
 * Файлы игры для маленького установщика: при первом запуске скачиваются на телефон и остаются там.
 * Список (размер, контрольная сумма, путь) лежит в самом приложении, поэтому испорченный
 * или чужой файл не сохранится. Имя на диске — сумма и размер: обновление докачает только новое.
 * Без классов Android: проверяется обычной Java (test/GameFilesCheck.java).
 */
public class GameFiles {

    static final class Entry {

        final String path;
        final long size, crc;

        Entry(String path, long size, long crc) {
            this.path = path;
            this.size = size;
            this.crc = crc;
        }

        String name() {
            return Long.toHexString(crc) + "-" + size;
        }
    }

    private final File dir;
    private final String[] sources;
    private final Map<String, Entry> byPath = new HashMap<>();
    private final Map<String, Entry> byName = new HashMap<>();
    private final AtomicLong got = new AtomicLong();
    private long total;
    private volatile boolean ready;
    private volatile boolean stopped;
    private volatile String problem = "";

    /** Первая строка списка — адреса, откуда качать, по порядку. */
    public GameFiles(InputStream list, File dir) throws IOException {
        this.dir = dir;
        BufferedReader in = new BufferedReader(new InputStreamReader(list, StandardCharsets.UTF_8));
        sources = in.readLine().split(" ");
        for (String line; (line = in.readLine()) != null; ) {
            String[] p = line.split(" ", 3);
            Entry e = new Entry(p[2], Long.parseLong(p[0]), Long.parseLong(p[1], 16));
            byPath.put("/" + e.path, e);
            if (byName.put(e.name(), e) == null) total += e.size;
        }
        in.close();
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Нет места для файлов игры");
    }

    private File file(Entry e) {
        return new File(dir, e.name());
    }

    /** Запускает докачку недостающего. Обрыв связи не страшен: пробует снова, пока не скачает всё. */
    public void start() {
        Thread t = new Thread(this::run, "game-files");
        t.setDaemon(true);
        t.start();
    }

    public void stop() {
        stopped = true;
    }

    void run() {
        Set<String> have = new HashSet<>();
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) {
            Entry e = byName.get(f.getName());
            // Файл получает своё имя только после проверки суммы, поэтому здесь хватает размера.
            if (e != null && f.length() == e.size) have.add(f.getName());
            else f.delete();
        }
        long bytes = 0;
        for (String name : have) bytes += byName.get(name).size;
        got.set(bytes);
        List<Entry> left = missing(byName.values());
        for (int pause = 1; !left.isEmpty() && !stopped; pause = Math.min(pause * 2, 15)) {
            long need = 0;
            for (Entry e : left) need += e.size;
            if (dir.getUsableSpace() < need + 50_000_000L) {
                problem = "space";
            } else {
                int before = left.size();
                pass(left);
                left = missing(left);
                if (left.isEmpty()) break;
                if (left.size() < before) pause = 1;
                problem = "net";
            }
            try {
                Thread.sleep(pause * 1000L);
            } catch (InterruptedException e) {
                return;
            }
        }
        if (left.isEmpty()) {
            problem = "";
            ready = true;
        }
    }

    private List<Entry> missing(Collection<Entry> from) {
        List<Entry> out = new ArrayList<>();
        for (Entry e : from) if (file(e).length() != e.size) out.add(e);
        return out;
    }

    private void pass(List<Entry> list) {
        ExecutorService pool = Executors.newFixedThreadPool(6);
        for (Entry e : list) pool.execute(() -> {
            if (stopped) return;
            try {
                fetch(e);
                problem = "";
            } catch (IOException ignored) {
                // Останется в списке недостающих, следующий круг попробует снова.
            }
        });
        pool.shutdown();
        try {
            pool.awaitTermination(1, TimeUnit.DAYS);
        } catch (InterruptedException e) {
            pool.shutdownNow();
        }
    }

    private void fetch(Entry e) throws IOException {
        // Тот же файл может понадобиться игре, пока он качается: второй ждёт первого.
        synchronized (e) {
            if (file(e).length() == e.size) return;
            IOException last = null;
            for (String source : sources) {
                try {
                    fetch(e, source);
                    return;
                } catch (IOException ex) {
                    last = ex;
                }
            }
            throw last;
        }
    }

    private void fetch(Entry e, String source) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(source + e.path.replace(" ", "%20")).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        File part = new File(dir, e.name() + ".part");
        long n = 0;
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            CRC32 crc = new CRC32();
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                byte[] buf = new byte[65536];
                for (int k; (k = in.read(buf)) > 0; ) {
                    n += k;
                    got.addAndGet(k);
                    if (n > e.size || stopped) throw new IOException("Другой файл");
                    crc.update(buf, 0, k);
                    out.write(buf, 0, k);
                }
            }
            if (n != e.size || crc.getValue() != e.crc) throw new IOException("Другой файл");
            if (!part.renameTo(file(e))) throw new IOException("Не сохранился");
        } catch (IOException ex) {
            got.addAndGet(-n);
            part.delete();
            throw ex;
        } finally {
            c.disconnect();
        }
    }

    /** Файл для игры; если его ещё нет, скачивает сейчас. null — такого файла в списке нет или нет связи. */
    public File open(String path) {
        Entry e = byPath.get(path);
        if (e == null) return null;
        try {
            fetch(e);
            return file(e);
        } catch (IOException ex) {
            return null;
        }
    }

    public boolean knows(String path) {
        return byPath.containsKey(path);
    }

    public String status() {
        return "{\"ready\":" + ready + ",\"got\":" + Math.min(got.get(), total) + ",\"total\":" + total + ",\"problem\":\"" + problem + "\"}";
    }
}
