package ua.pribrezhnyrayon.game;

import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.view.WindowManager;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.io.File;
import java.io.IOException;

public class MainActivity extends BridgeActivity {
    private long startedAt;
    private GameFiles files;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Пока ребёнок смотрит на игру, экран не гаснет, и докачка не прерывается.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        startedAt = SystemClock.elapsedRealtime();
        try {
            // Есть только в маленьком установщике; в магазинной версии вся игра уже внутри.
            files = new GameFiles(getAssets().open("files.txt"), new File(getFilesDir(), "game"));
            bridge.setWebViewClient(new GameWebViewClient(bridge, files));
            files.start();
        } catch (IOException wholeGame) {
            // Целая игра поставлена поверх маленького установщика: скачанные им 550 МБ больше не нужны.
            File[] old = new File(getFilesDir(), "game").listFiles();
            if (old != null) new Thread(() -> {
                for (File f : old) f.delete();
            }).start();
        }
        // Крупный шрифт в настройках телефона не должен ломать кнопки игры.
        bridge.getWebView().getSettings().setTextZoom(100);
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Телефону не хватило памяти: открываем игру заново, а не закрываем приложение.
                // Если это случилось сразу после запуска, не зацикливаемся.
                if (SystemClock.elapsedRealtime() - startedAt < 60000) return false;
                startActivity(Intent.makeRestartActivityTask(getComponentName()));
                finish();
                return true;
            }
        });
    }

    @Override
    public void onDestroy() {
        if (files != null) files.stop();
        super.onDestroy();
    }
}
