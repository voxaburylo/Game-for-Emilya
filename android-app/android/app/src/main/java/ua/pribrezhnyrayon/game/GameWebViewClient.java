package ua.pribrezhnyrayon.game;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Отдаёт игре обновлённые файлы. Всё остальное, как обычно, берёт из приложения. */
class GameWebViewClient extends BridgeWebViewClient {

    static final String TAGS = "<script src=\"/capacitor.js\"></script><script src=\"/app-shell.js\"></script>";

    private final GameUpdate update;
    private final String host;

    GameWebViewClient(Bridge bridge, GameUpdate update) {
        super(bridge);
        this.update = update;
        host = bridge.getHost();
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String path = request.getUrl().getPath();
        if (path != null && host.equalsIgnoreCase(request.getUrl().getHost())) {
            File file = update.open(path);
            if (file != null) return file(file, path, request.getRequestHeaders());
        }
        return super.shouldInterceptRequest(view, request);
    }

    private static WebResourceResponse answer(String type, int code, String reason, Map<String, String> headers, InputStream body) {
        headers.put("Cache-Control", "no-cache");
        return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("javascript") ? "utf-8" : null, code, reason, headers, body);
    }

    private static WebResourceResponse file(File f, String path, Map<String, String> asked) {
        Map<String, String> headers = new HashMap<>();
        try {
            if (path.endsWith(".html")) return page(f, headers);
            FileInputStream in = new FileInputStream(f);
            long size = f.length();
            headers.put("Accept-Ranges", "bytes");
            String range = asked == null ? null : asked.get("Range") != null ? asked.get("Range") : asked.get("range");
            if (range == null || !range.matches("bytes=\\d+-\\d*")) {
                headers.put("Content-Length", Long.toString(size));
                return answer(type(path), 200, "OK", headers, in);
            }
            // Ролики браузер просит кусками. Отдаём до конца файла: лишнее он не читает.
            long from = Long.parseLong(range.substring(6, range.indexOf('-')));
            if (from >= size) {
                in.close();
                headers.put("Content-Range", "bytes */" + size);
                return answer(type(path), 416, "Range Not Satisfiable", headers, new ByteArrayInputStream(new byte[0]));
            }
            in.getChannel().position(from);
            headers.put("Content-Range", "bytes " + from + "-" + (size - 1) + "/" + size);
            headers.put("Content-Length", Long.toString(size - from));
            return answer(type(path), 206, "Partial Content", headers, in);
        } catch (IOException e) {
            return answer("text/plain", 404, "Not Found", headers, new ByteArrayInputStream(new byte[0]));
        }
    }

    /** Те же строки, что prepare.mjs добавляет в страницы внутри приложения. */
    private static WebResourceResponse page(File f, Map<String, String> headers) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[65536];
            for (int k; (k = in.read(buf)) > 0; ) out.write(buf, 0, k);
        }
        String html = out.toString("UTF-8").replaceFirst("(?i)<head[^>]*>", "$0" + TAGS);
        return answer("text/html", 200, "OK", headers, new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
    }

    private static String type(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1)) {
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "json": case "gltf": case "webmanifest": return "application/json";
            case "svg": return "image/svg+xml";
            case "wasm": return "application/wasm";
            case "woff2": return "font/woff2";
            case "webp": return "image/webp";
            case "jpg": return "image/jpeg";
            case "png": return "image/png";
            case "mp4": return "video/mp4";
            case "mp3": return "audio/mpeg";
            default: return "application/octet-stream";
        }
    }
}
