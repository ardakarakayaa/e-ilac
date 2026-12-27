package com.eilac.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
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
import android.speech.tts.UtteranceProgressListener;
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
    private volatile boolean ttsDuraklatildi = false;
    private String ttsMetin = "";
    private int ttsKonum = 0;
    private int ttsParcaBas = 0;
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
        HatirlatmaYoneticisi.baslat(this);
        izinIste();
        tamSaatIzniIste();
        tts = new TextToSpeech(this, durum -> {
            if (durum == TextToSpeech.SUCCESS && tts != null) {
                tts.setLanguage(new Locale("tr", "TR"));
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String utteranceId) { /* okuma başladı */ }
                    @Override public void onDone(String utteranceId) {
                        if (!ttsDuraklatildi) ttsKonum = 0;
                    }
                    @Override public void onError(String utteranceId) { ttsDuraklatildi = false; }
                    @Override
                    public void onRangeStart(String utteranceId, int start, int end, int frame) {
                        ttsKonum = Math.min(ttsMetin.length(), ttsParcaBas + start);
                    }
                });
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
        HatirlatmaYoneticisi.kanalKur(this);
        NotificationChannel kanal = new NotificationChannel(KANAL, "e-İlaç bildirimleri", NotificationManager.IMPORTANCE_HIGH);
        kanal.setDescription("Doz, randevu ve takip bildirimleri");
        kanal.enableVibration(true);
        kanal.setSound(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION),
            new android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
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

    private String dozIdCikar(String etiket) {
        if (etiket == null || !etiket.startsWith("doz-")) return "";
        String kalan = etiket.substring(4);
        int tire = kalan.indexOf('-');
        return tire < 0 ? kalan : kalan.substring(0, tire);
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
                if (!ttsHazir) return;
                ttsMetin = metin;
                ttsKonum = 0;
                ttsParcaBas = 0;
                ttsDuraklatildi = false;
                tts.speak(metin, TextToSpeech.QUEUE_FLUSH, null, "eilac-ses");
            });
        }

        @JavascriptInterface
        public void sesDurdur() {
            runOnUiThread(() -> {
                ttsDuraklatildi = false;
                ttsKonum = 0;
                ttsParcaBas = 0;
                if (tts != null) tts.stop();
            });
        }

        @JavascriptInterface
        public void sesDuraklat() {
            runOnUiThread(() -> {
                ttsDuraklatildi = true;
                if (tts != null) tts.stop();
            });
        }

        @JavascriptInterface
        public void sesDevam() {
            runOnUiThread(() -> {
                if (!ttsHazir || tts == null || ttsMetin.isEmpty()) return;
                ttsDuraklatildi = false;
                int bas = Math.max(0, Math.min(ttsKonum, ttsMetin.length()));
                ttsParcaBas = bas;
                String kalan = ttsMetin.substring(bas);
                if (kalan.isEmpty()) kalan = ttsMetin;
                tts.speak(kalan, TextToSpeech.QUEUE_FLUSH, null, "eilac-ses");
            });
        }

        @JavascriptInterface
        public boolean sesCalisiyor() {
            return tts != null && tts.isSpeaking();
        }

        @JavascriptInterface
        public boolean sesDuraklatildi() {
            return ttsDuraklatildi;
        }

        @JavascriptInterface
        public void konumIzniIste() {
            runOnUiThread(() -> {
                if (!MainActivity.this.konumIzniVar()) MainActivity.this.konumIzniIste();
            });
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
                String dozId = dozIdCikar(etiket);
                String rota = dozId.isEmpty() ? "/" : "/?aldim=" + dozId;
                Intent ac = new Intent(MainActivity.this, MainActivity.class);
                ac.putExtra("rota", rota);
                ac.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                int id = etiket == null ? (int) (System.currentTimeMillis() & 0xffff) : etiket.hashCode();
                PendingIntent pi = PendingIntent.getActivity(
                    MainActivity.this, id, ac, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                NotificationCompat.Builder b = new NotificationCompat.Builder(MainActivity.this, HatirlatmaYoneticisi.KANAL)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(baslik == null ? "e-İlaç" : baslik)
                    .setContentText(mesaj == null ? "" : mesaj)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(mesaj == null ? "" : mesaj))
                    .setAutoCancel(true)
                    .setContentIntent(pi)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setDefaults(NotificationCompat.DEFAULT_ALL)
                    .setSound(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION))
                    .setVibrate(new long[] { 0, 250, 150, 250 });
                if (!dozId.isEmpty()) {
                    b.addAction(0, "Aldım", pi);
                }
                NotificationManager nm = getSystemService(NotificationManager.class);
                if (nm != null) nm.notify(id, b.build());
            });
        }

        @JavascriptInterface
        public String kisayolRota() {
            return kisayolRota == null ? "" : kisayolRota;
        }

        @JavascriptInterface
        public void oturumYaz(String token, String apiTaban, String hastalarJson) {
            HatirlatmaYoneticisi.oturumYaz(MainActivity.this, token, apiTaban, hastalarJson);
        }

        @JavascriptInterface
        public void oturumSil() {
            HatirlatmaYoneticisi.oturumSil(MainActivity.this);
        }

        @JavascriptInterface
        public void dozlariYaz(String json) {
            HatirlatmaYoneticisi.dozlariYaz(MainActivity.this, json);
        }

        @JavascriptInterface
        public void widgetYaz(String json) {
            HatirlatmaYoneticisi.widgetYaz(MainActivity.this, json);
        }
    }

    private void tamSaatIzniIste() {
        if (Build.VERSION.SDK_INT < 31) return;
        android.app.AlarmManager am = getSystemService(android.app.AlarmManager.class);
        if (am == null || am.canScheduleExactAlarms()) return;
        try {
            Intent i = new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
            i.setData(android.net.Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (Exception ignored) { /* ayar ekranı yok */ }
    }
}
