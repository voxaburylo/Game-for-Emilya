package ua.pribrezhnyrayon.game;

import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    private long startedAt;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        startedAt = SystemClock.elapsedRealtime();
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
}
