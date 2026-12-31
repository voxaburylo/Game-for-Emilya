package ua.pribrezhnyrayon.game;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.content.pm.PackageInfoCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Logger;
import com.getcapacitor.WebViewListener;
import java.io.File;
import java.io.IOException;

public class MainActivity extends BridgeActivity {
    private long startedAt;
    private long leftAt;
    private volatile boolean visible = true;
    private GameUpdate update;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Пока ребёнок смотрит на игру, экран не гаснет, и докачка не прерывается.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        startedAt = SystemClock.elapsedRealtime();
        // Осталось от прежней проверочной сборки, которая докачивала игру при первом запуске.
        File[] old = new File(getFilesDir(), "game").listFiles();
        if (old != null) for (File f : old) f.delete();
        startUpdates();
        // Крупный шрифт в настройках телефона не должен ломать кнопки игры.
        bridge.getWebView().getSettings().setTextZoom(100);
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Телефону не хватило памяти: открываем игру заново, а не закрываем приложение.
                // Если это случилось сразу после запуска, не зацикливаемся.
                if (SystemClock.elapsedRealtime() - startedAt < 60000) return false;
                restart();
                return true;
            }
        });
    }

    private void restart() {
        startActivity(Intent.makeRestartActivityTask(getComponentName()));
        finish();
    }

    /** Обновления «по воздуху»: по Wi-Fi, только изменившиеся файлы, включаются при следующем запуске. */
    private void startUpdates() {
        // На очень старом WebView мостик к телефону вставляется в страницы иначе: там игра остаётся как в приложении.
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        try {
            String build = Long.toString(PackageInfoCompat.getLongVersionCode(getPackageManager().getPackageInfo(getPackageName(), 0)));
            String repo = "voxaburylo/Game-for-Emilya";
            update = new GameUpdate(getAssets().open("public/base.txt"), new File(getFilesDir(), "update"), build,
                "https://api.github.com/repos/" + repo, "https://raw.githubusercontent.com/" + repo, "https://" + bridge.getHost());
            bridge.setWebViewClient(new GameWebViewClient(bridge, update));
            ConnectivityManager net = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            update.watch(() -> visible && net.getActiveNetwork() != null && !net.isActiveNetworkMetered());
        } catch (IOException | PackageManager.NameNotFoundException | RuntimeException e) {
            Logger.error("Обновления выключены", e);
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        visible = true;
        // Игру не закрывали, а только свернули. Вернулись через полчаса — самое время включить новую версию.
        if (update != null && update.ready() && leftAt > 0 && SystemClock.elapsedRealtime() - leftAt > 30 * 60000) restart();
    }

    @Override
    public void onStop() {
        visible = false;
        leftAt = SystemClock.elapsedRealtime();
        super.onStop();
    }

    @Override
    public void onDestroy() {
        if (update != null) update.stop();
        super.onDestroy();
    }
}
