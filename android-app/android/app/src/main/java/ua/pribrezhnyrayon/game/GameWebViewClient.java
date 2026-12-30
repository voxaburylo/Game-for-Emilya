package ua.pribrezhnyrayon.game;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Отдаёт игре файлы, скачанные маленьким установщиком. Всё остальное, как обычно, берёт из приложения. */
class GameWebViewClient extends BridgeWebViewClient {

    private final GameFiles files;
    private final String host;

    GameWebViewClient(Bridge bridge, GameFiles files) {
        super(bridge);
        this.files = files;
        host = bridge.getHost();
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String path = request.getUrl().getPath();
        if (path != null && host.equalsIgnoreCase(request.getUrl().getHost())) {
            if (path.equals("/_files")) return answer("application/json", 200, "OK", new HashMap<>(),
                new ByteArrayInputStream(files.status().getBytes(StandardCharsets.UTF_8)));
            if (files.knows(path)) return file(path, request.getRequestHeaders());
        }
        return super.shouldInterceptRequest(view, request);
    }

    private static WebResourceResponse answer(String type, int code, String reason, Map<String, String> headers, InputStream body) {
        headers.put("Cache-Control", "no-cache");
        return new WebResourceResponse(type, null, code, reason, headers, body);
    }

    private WebResourceResponse file(String path, Map<String, String> asked) {
        Map<String, String> headers = new HashMap<>();
        try {
            File f = files.open(path);
            if (f == null) throw new IOException(path);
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

    private static String type(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1)) {
            case "webp": return "image/webp";
            case "jpg": return "image/jpeg";
            case "png": return "image/png";
            case "mp4": return "video/mp4";
            case "mp3": return "audio/mpeg";
            default: return "application/octet-stream";
        }
    }
}
