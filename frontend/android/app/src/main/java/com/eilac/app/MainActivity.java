package com.eilac.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private static final int IZIN_KODU = 42;
    private static final int KONUM_IZIN_KODU = 43;
    private static final String KANAL = "eilac";
    private static final long KONUM_ZAMAN_ASIMI_MS = 14000;
    private static final long KONUM_TAZE_MS = 120000;

    private TextToSpeech tts;
    private volatile boolean ttsHazir = false;
    private String kisayolRota = "";
    private boolean kopruYenilendi = false;
    private String bekleyenKonumIstek = null;
    private LocationListener konumDinleyici = null;
    private CancellationSignal konumIptal = null;
    private final Handler anaIs = new Handler(Looper.getMainLooper());
    private Runnable konumZamanAsimi = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        kanalKur();
        izinIste();
        tts = new TextToSpeech(this, durum -> {
            if (durum == TextToSpeech.SUCCESS && tts != null) {
                tts.setLanguage(new Locale("tr", "TR"));
                ttsHazir = true;
            }
        });
        kisayolOku(getIntent());
        kopruBagla();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        kisayolOku(intent);
        rotaUygula();
    }

    @Override
    public void onDestroy() {
        konumIptalEt();
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != IZIN_KODU && requestCode != KONUM_IZIN_KODU) return;
        if (bekleyenKonumIstek == null) return;
        String istek = bekleyenKonumIstek;
        bekleyenKonumIstek = null;
        if (konumIzniVar()) konumIsteUi(istek);
        else konumSonuc(istek, hataJson("Konum izni verilmedi."));
    }

    private void kopruBagla() {
        if (getBridge() == null) return;
        WebView wv = getBridge().getWebView();
        wv.getSettings().setJavaScriptEnabled(true);
        wv.getSettings().setGeolocationEnabled(true);
        wv.addJavascriptInterface(new Kopru(), "EIlacNative");
        wv.post(() -> {
            rotaUygula();
            // addJavascriptInterface mevcut sayfaya her zaman yansımaz; bir kez yenile.
            if (!kopruYenilendi) {
                kopruYenilendi = true;
                wv.reload();
            }
        });
    }

    private void kisayolOku(Intent intent) {
        if (intent == null) return;
        String rota = intent.getStringExtra("rota");
        if (rota != null && !rota.isEmpty()) kisayolRota = rota;
    }

    private void rotaUygula() {
        if (kisayolRota == null || kisayolRota.isEmpty() || getBridge() == null) return;
        String hash = kisayolRota.startsWith("/") ? kisayolRota : "/" + kisayolRota;
        getBridge().getWebView().evaluateJavascript("location.hash='#" + hash.replace("'", "") + "'", null);
    }

    private void kanalKur() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel kanal = new NotificationChannel(KANAL, "e-İlaç bildirimleri", NotificationManager.IMPORTANCE_DEFAULT);
        kanal.setDescription("Doz, randevu ve takip bildirimleri");
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) nm.createNotificationChannel(kanal);
    }

    private boolean izinVar(String izin) {
        return ContextCompat.checkSelfPermission(this, izin) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean konumIzniVar() {
        return izinVar(Manifest.permission.ACCESS_FINE_LOCATION) || izinVar(Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    private boolean bildirimIzniVar() {
        if (Build.VERSION.SDK_INT < 33) return true;
        return izinVar(Manifest.permission.POST_NOTIFICATIONS);
    }

    private void izinIste() {
        ArrayList<String> eksik = new ArrayList<>();
        String[] izinler = new String[] {
            Manifest.permission.CAMERA,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.ACCESS_FINE_LOCATION,
        };
        for (String izin : izinler) {
            if (!izinVar(izin)) eksik.add(izin);
        }
        if (Build.VERSION.SDK_INT >= 33 && !izinVar(Manifest.permission.POST_NOTIFICATIONS)) {
            eksik.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!eksik.isEmpty()) {
            ActivityCompat.requestPermissions(this, eksik.toArray(new String[0]), IZIN_KODU);
        }
    }

    private void konumIzniIste() {
        ArrayList<String> eksik = new ArrayList<>();
        if (!izinVar(Manifest.permission.ACCESS_COARSE_LOCATION)) {
            eksik.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (!izinVar(Manifest.permission.ACCESS_FINE_LOCATION)) {
            eksik.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (eksik.isEmpty()) {
            if (bekleyenKonumIstek == null) return;
            String istek = bekleyenKonumIstek;
            bekleyenKonumIstek = null;
            if (konumIzniVar()) konumIsteUi(istek);
            else konumSonuc(istek, hataJson("Konum izni verilmedi."));
            return;
        }
        ActivityCompat.requestPermissions(this, eksik.toArray(new String[0]), KONUM_IZIN_KODU);
    }

    private void konumIsteUi(String istekId) {
        if (istekId == null || istekId.isEmpty()) return;
        if (!konumIzniVar()) {
            bekleyenKonumIstek = istekId;
            konumIzniIste();
            return;
        }
        LocationManager lm = getSystemService(LocationManager.class);
        if (lm == null) {
            konumSonuc(istekId, hataJson("Bu cihaz konum vermiyor."));
            return;
        }
        Location taze = tazeKonum(lm);
        if (taze != null) {
            konumSonuc(istekId, konumJson(taze));
            return;
        }
        String saglayici = saglayiciSec(lm);
        if (saglayici == null) {
            konumSonuc(istekId, hataJson("Konum alınamadı."));
            return;
        }
        konumIptalEt();
        konumZamanAsimi = () -> {
            konumIptalEt();
            konumSonuc(istekId, hataJson("Konum alınamadı."));
        };
        anaIs.postDelayed(konumZamanAsimi, KONUM_ZAMAN_ASIMI_MS);
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                konumIptal = new CancellationSignal();
                lm.getCurrentLocation(saglayici, konumIptal, getMainExecutor(), konum -> {
                    konumIptalEt();
                    if (konum != null) konumSonuc(istekId, konumJson(konum));
                    else konumSonuc(istekId, hataJson("Konum alınamadı."));
                });
            } else {
                konumDinleyici = new LocationListener() {
                    @Override
                    public void onLocationChanged(Location konum) {
                        konumIptalEt();
                        konumSonuc(istekId, konumJson(konum));
                    }
                };
                lm.requestLocationUpdates(saglayici, 0, 0, konumDinleyici, Looper.getMainLooper());
            }
        } catch (SecurityException e) {
            konumIptalEt();
            konumSonuc(istekId, hataJson("Konum izni verilmedi."));
        }
    }

    private Location tazeKonum(LocationManager lm) {
        Location enIyi = null;
        try {
            for (String saglayici : lm.getProviders(true)) {
                Location aday = lm.getLastKnownLocation(saglayici);
                if (aday == null) continue;
                if (enIyi == null || aday.getTime() > enIyi.getTime()) enIyi = aday;
            }
        } catch (SecurityException e) {
            return null;
        }
        if (enIyi == null) return null;
        return System.currentTimeMillis() - enIyi.getTime() <= KONUM_TAZE_MS ? enIyi : null;
    }

    private String saglayiciSec(LocationManager lm) {
        if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) return LocationManager.GPS_PROVIDER;
        if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) return LocationManager.NETWORK_PROVIDER;
        if (lm.isProviderEnabled(LocationManager.PASSIVE_PROVIDER)) return LocationManager.PASSIVE_PROVIDER;
        return null;
    }

    private void konumIptalEt() {
        if (konumZamanAsimi != null) {
            anaIs.removeCallbacks(konumZamanAsimi);
            konumZamanAsimi = null;
        }
        if (konumIptal != null) {
            konumIptal.cancel();
            konumIptal = null;
        }
        if (konumDinleyici != null) {
            LocationManager lm = getSystemService(LocationManager.class);
            if (lm != null) {
                try { lm.removeUpdates(konumDinleyici); } catch (SecurityException ignored) { /* izin yok */ }
            }
            konumDinleyici = null;
        }
    }

    private String konumJson(Location konum) {
        try {
            JSONObject j = new JSONObject();
            j.put("enlem", konum.getLatitude());
            j.put("boylam", konum.getLongitude());
            return j.toString();
        } catch (Exception e) {
            return hataJson("Konum alınamadı.");
        }
    }

    private String hataJson(String mesaj) {
        try {
            JSONObject j = new JSONObject();
            j.put("hata", mesaj);
            return j.toString();
        } catch (Exception e) {
            return "{\"hata\":\"Konum alınamadı.\"}";
        }
    }

    private void konumSonuc(String istekId, String json) {
        if (getBridge() == null) return;
        String js = "window.__eilacKonumSonuc&&window.__eilacKonumSonuc("
            + JSONObject.quote(istekId) + "," + JSONObject.quote(json) + ")";
        getBridge().getWebView().evaluateJavascript(js, null);
    }

    public class Kopru {
        @JavascriptInterface
        public boolean mobilMi() {
            return true;
        }

        @JavascriptInterface
        public void sesliOku(String metin) {
            if (tts == null || metin == null) return;
            runOnUiThread(() -> {
                if (ttsHazir) tts.speak(metin, TextToSpeech.QUEUE_FLUSH, null, "eilac-ses");
            });
        }

        @JavascriptInterface
        public void sesDurdur() {
            if (tts != null) runOnUiThread(() -> tts.stop());
        }

        @JavascriptInterface
        public void sesDuraklat() {
            if (tts != null) runOnUiThread(() -> tts.stop());
        }

        @JavascriptInterface
        public void sesDevam() {
            /* Android TTS duraklatmayı güvenilir sürdürmez; JS tarafı metni yeniden okur. */
        }

        @JavascriptInterface
        public boolean sesCalisiyor() {
            return tts != null && tts.isSpeaking();
        }

        @JavascriptInterface
        public void bildirimIzniIste() {
            runOnUiThread(() -> izinIste());
        }

        @JavascriptInterface
        public boolean bildirimIzniVar() {
            return MainActivity.this.bildirimIzniVar();
        }

        @JavascriptInterface
        public boolean konumIzniVar() {
            return MainActivity.this.konumIzniVar();
        }

        @JavascriptInterface
        public void konumIste(String istekId) {
            runOnUiThread(() -> konumIsteUi(istekId));
        }

        @JavascriptInterface
        public void bildirimGoster(String baslik, String mesaj, String etiket) {
            runOnUiThread(() -> {
                if (!bildirimIzniVar()) return;
                NotificationCompat.Builder b = new NotificationCompat.Builder(MainActivity.this, KANAL)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(baslik == null ? "e-İlaç" : baslik)
                    .setContentText(mesaj == null ? "" : mesaj)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(mesaj == null ? "" : mesaj))
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT);
                NotificationManager nm = getSystemService(NotificationManager.class);
                int id = etiket == null ? (int) (System.currentTimeMillis() & 0xffff) : etiket.hashCode();
                if (nm != null) nm.notify(id, b.build());
            });
        }

        @JavascriptInterface
        public String kisayolRota() {
            return kisayolRota == null ? "" : kisayolRota;
        }
    }
}
