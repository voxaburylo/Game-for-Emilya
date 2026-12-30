package ua.pribrezhnyrayon.game;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.zip.CRC32;

/** Настоящая докачка: список из сборки, папка, сколько байт скачать до «обрыва» (0 — до конца). */
public class GameFilesCheck {

    public static void main(String[] a) throws Exception {
        String list = new String(Files.readAllBytes(new File(a[0]).toPath()), StandardCharsets.UTF_8);
        File dir = new File(a[1]);
        long stop = Long.parseLong(a[2]);
        GameFiles files = new GameFiles(new ByteArrayInputStream(list.getBytes(StandardCharsets.UTF_8)), dir);
        files.start();
        long began = System.currentTimeMillis();
        for (String s = ""; !s.contains("\"ready\":true"); ) {
            Thread.sleep(500);
            s = files.status();
            if (System.currentTimeMillis() - began > 540000) throw new Exception("Долго: " + s);
            if (stop > 0 && Long.parseLong(s.replaceAll(".*\"got\":(\\d+).*", "$1")) > stop) {
                System.out.println("обрыв " + s);
                Runtime.getRuntime().halt(0);
            }
        }
        int n = 0;
        for (String line : list.split("\n")) {
            String[] p = line.split(" ", 3);
            if (line.startsWith("https:")||line.startsWith("http:")) continue;
            CRC32 crc = new CRC32();
            try (FileInputStream in = new FileInputStream(files.open("/" + p[2]))) {
                byte[] b = new byte[65536];
                for (int k; (k = in.read(b)) > 0; ) crc.update(b, 0, k);
            }
            if (crc.getValue() != Long.parseLong(p[1], 16)) throw new Exception("Испорчен " + p[2]);
            n++;
        }
        System.out.println("готово " + n + " файлов, " + (System.currentTimeMillis() - began) / 1000 + " с " + files.status());
    }
}
