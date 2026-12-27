package com.eilac.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

final class HatirlatmaYoneticisi {
    static final String KANAL = "eilac_hatirlatma";
    static final String PREF = "eilac_hatirlatma";
    static final String EYLEM_DOZ = "com.eilac.app.DOZ_ALARM";
    static final String EYLEM_YENILE = "com.eilac.app.DOZ_YENILE";
    private static final int YENILE_KOD = 71001;
    private static final long YENILE_MS = 15 * 60 * 1000L;

    private HatirlatmaYoneticisi() {}

    static SharedPreferences pref(Context c) {
        return c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
    }

    static void kanalKur(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel kanal = new NotificationChannel(KANAL, "e-İlaç ilaç saatleri", NotificationManager.IMPORTANCE_HIGH);
        kanal.setDescription("İlaç saati gelince sesli hatırlatma");
        kanal.enableVibration(true);
        Uri ses = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        kanal.setSound(ses, new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build());
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.createNotificationChannel(kanal);
    }

    static void oturumYaz(Context c, String token, String apiTaban, String hastalarJson) {
        pref(c).edit()
            .putString("token", token == null ? "" : token)
            .putString("api", apiTaban == null ? "" : apiTaban)
            .putString("hastalar", hastalarJson == null ? "[]" : hastalarJson)
            .apply();
        yenilemeyiKur(c);
        widgetleriGuncelle(c);
        new Thread(() -> {
            try { sunucudanYenile(c); } catch (Exception ignored) { /* ağ yoksa eldeki liste kalır */ }
        }).start();
    }

    static void oturumSil(Context c) {
        alarmlariIptal(c);
        pref(c).edit().clear().apply();
        widgetleriGuncelle(c);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am != null) am.cancel(yenileIntent(c));
    }

    static void dozlariYaz(Context c, String json) {
        pref(c).edit().putString("dozlar", json == null ? "[]" : json).apply();
        alarmlariKur(c);
        widgetleriGuncelle(c);
    }

    static void widgetYaz(Context c, String json) {
        pref(c).edit().putString("widget", json == null ? "{}" : json).apply();
        widgetleriGuncelle(c);
    }

    static void baslat(Context c) {
        kanalKur(c);
        alarmlariKur(c);
        yenilemeyiKur(c);
        widgetleriGuncelle(c);
    }

    static void yenilemeyiKur(Context c) {
        if (pref(c).getString("token", "").isEmpty()) return;
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        long tetik = System.currentTimeMillis() + YENILE_MS;
        PendingIntent pi = yenileIntent(c);
        if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, tetik, pi);
        else am.set(AlarmManager.RTC_WAKEUP, tetik, pi);
    }

    static void alarmlariKur(Context c) {
        alarmlariIptal(c);
        JSONArray liste = dizi(pref(c).getString("dozlar", "[]"));
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        long simdi = System.currentTimeMillis();
        JSONArray kurulan = new JSONArray();
        for (int i = 0; i < liste.length(); i++) {
            JSONObject d = liste.optJSONObject(i);
            if (d == null) continue;
            if (!"BEKLIYOR".equals(d.optString("durum", "BEKLIYOR"))) continue;
            long zaman = zamanMs(d.optString("zaman"));
            if (zaman <= 0) continue;
            if (zaman < simdi - 2 * 60 * 1000L) continue;
            String dozId = d.optString("dozId");
            if (dozId.isEmpty()) continue;
            int kod = dozId.hashCode();
            Intent niyet = new Intent(c, DozAlarmAlici.class).setAction(EYLEM_DOZ);
            niyet.putExtra("dozId", dozId);
            niyet.putExtra("ilacAd", d.optString("ilacAd", "İlaç"));
            niyet.putExtra("kisi", d.optString("kisi"));
            niyet.putExtra("saat", saatYaz(zaman));
            PendingIntent pi = PendingIntent.getBroadcast(c, kod, niyet, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            long tetik = Math.max(zaman, simdi + 1000);
            try {
                if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, tetik, pi);
                } else if (Build.VERSION.SDK_INT >= 23) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, tetik, pi);
                } else {
                    am.setExact(AlarmManager.RTC_WAKEUP, tetik, pi);
                }
                kurulan.put(kod);
            } catch (SecurityException ignored) {
                am.set(AlarmManager.RTC_WAKEUP, tetik, pi);
                kurulan.put(kod);
            }
        }
        pref(c).edit().putString("alarmKodlari", kurulan.toString()).apply();
    }

    static void alarmlariIptal(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        JSONArray kodlar = dizi(pref(c).getString("alarmKodlari", "[]"));
        for (int i = 0; i < kodlar.length(); i++) {
            int kod = kodlar.optInt(i);
            Intent niyet = new Intent(c, DozAlarmAlici.class).setAction(EYLEM_DOZ);
            PendingIntent pi = PendingIntent.getBroadcast(c, kod, niyet, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            am.cancel(pi);
        }
    }

    static void bildirimGoster(Context c, String baslik, String mesaj, String etiket) {
        kanalKur(c);
        String dozId = "";
        if (etiket != null && etiket.startsWith("doz-")) {
            String kalan = etiket.substring(4);
            int tire = kalan.indexOf('-');
            dozId = tire < 0 ? kalan : kalan.substring(0, tire);
        }
        String rota = dozId.isEmpty() ? "/" : "/?aldim=" + dozId;
        Intent ac = new Intent(c, MainActivity.class);
        ac.putExtra("rota", rota);
        ac.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        int id = etiket == null ? (int) (System.currentTimeMillis() & 0xffff) : etiket.hashCode();
        PendingIntent pi = PendingIntent.getActivity(c, id, ac, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Uri ses = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, KANAL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(baslik == null ? "e-İlaç" : baslik)
            .setContentText(mesaj == null ? "" : mesaj)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(mesaj == null ? "" : mesaj))
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setSound(ses)
            .setVibrate(new long[] { 0, 250, 150, 250 });
        if (!dozId.isEmpty()) b.addAction(0, "Aldım", pi);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(id, b.build());
    }

    static void sunucudanYenile(Context c) throws Exception {
        String token = pref(c).getString("token", "");
        String api = pref(c).getString("api", "");
        if (token.isEmpty() || api.isEmpty()) return;
        JSONArray hastalar = dizi(pref(c).getString("hastalar", "[]"));
        JSONArray dozlar = new JSONArray();
        for (int i = 0; i < hastalar.length(); i++) {
            JSONObject h = hastalar.optJSONObject(i);
            if (h == null) continue;
            String id = h.optString("id");
            if (id.isEmpty()) continue;
            String govde = getir(api + "/api/doz/hasta/" + id + "/bugun", token);
            JSONArray liste = govde.trim().startsWith("[") ? new JSONArray(govde) : new JSONObject(govde).optJSONArray("liste");
            if (liste == null) continue;
            String kisi = h.optString("ad");
            for (int j = 0; j < liste.length(); j++) {
                JSONObject d = liste.optJSONObject(j);
                if (d == null) continue;
                JSONObject s = new JSONObject();
                s.put("dozId", String.valueOf(d.opt("dozId")));
                s.put("zaman", d.optString("planlananZaman"));
                s.put("ilacAd", d.optString("ilacAd", "İlaç"));
                s.put("kisi", kisi);
                s.put("durum", d.optString("durum", "BEKLIYOR"));
                dozlar.put(s);
            }
        }
        pref(c).edit().putString("dozlar", dozlar.toString()).apply();
        alarmlariKur(c);
        widgetleriGuncelle(c);
    }

    static void widgetleriGuncelle(Context c) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(c);
        ComponentName ad = new ComponentName(c, OzetWidgetSaglayici.class);
        int[] ids = mgr.getAppWidgetIds(ad);
        if (ids.length == 0) return;
        Intent i = new Intent(c, OzetWidgetSaglayici.class).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        c.sendBroadcast(i);
    }

    static String widgetMetni(Context c) {
        String hazir = pref(c).getString("widget", "");
        if (hazir != null && !hazir.isEmpty() && !hazir.equals("{}")) return hazir;
        JSONArray liste = dizi(pref(c).getString("dozlar", "[]"));
        JSONObject enYakin = null;
        long en = Long.MAX_VALUE;
        int bekleyen = 0;
        long simdi = System.currentTimeMillis();
        for (int i = 0; i < liste.length(); i++) {
            JSONObject d = liste.optJSONObject(i);
            if (d == null || !"BEKLIYOR".equals(d.optString("durum"))) continue;
            bekleyen++;
            long z = zamanMs(d.optString("zaman"));
            if (z >= simdi - 30 * 60 * 1000L && z < en) {
                en = z;
                enYakin = d;
            }
        }
        try {
            JSONObject j = new JSONObject();
            j.put("baslik", "e-İlaç");
            if (enYakin != null) {
                String kisi = enYakin.optString("kisi");
                j.put("satir", (kisi.isEmpty() ? "" : kisi + " · ") + enYakin.optString("ilacAd"));
                j.put("alt", saatYaz(en) + (bekleyen > 1 ? " · " + bekleyen + " bekleyen doz" : ""));
            } else {
                j.put("satir", pref(c).getString("token", "").isEmpty() ? "Giriş yapınca sıradaki ilaç görünür" : "Bekleyen doz yok");
                j.put("alt", "Uygulamayı aç");
            }
            return j.toString();
        } catch (Exception e) {
            return "{\"baslik\":\"e-İlaç\",\"satir\":\"Sıradaki ilaç\",\"alt\":\"\"}";
        }
    }

    private static PendingIntent yenileIntent(Context c) {
        Intent i = new Intent(c, YenilemeAlici.class).setAction(EYLEM_YENILE);
        return PendingIntent.getBroadcast(c, YENILE_KOD, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String getir(String adres, String token) throws Exception {
        HttpURLConnection bag = (HttpURLConnection) new URL(adres).openConnection();
        bag.setConnectTimeout(8000);
        bag.setReadTimeout(8000);
        bag.setRequestProperty("Authorization", "Bearer " + token);
        bag.setRequestProperty("Accept", "application/json");
        int kod = bag.getResponseCode();
        BufferedReader okuyucu = new BufferedReader(new InputStreamReader(
            kod >= 400 ? bag.getErrorStream() : bag.getInputStream(), StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        String satir;
        while ((satir = okuyucu.readLine()) != null) sb.append(satir);
        okuyucu.close();
        bag.disconnect();
        if (kod >= 400) throw new IllegalStateException("HTTP " + kod);
        return sb.toString();
    }

    private static JSONArray dizi(String ham) {
        try { return new JSONArray(ham == null || ham.isEmpty() ? "[]" : ham); }
        catch (Exception e) { return new JSONArray(); }
    }

    static long zamanMs(String ham) {
        if (ham == null || ham.isEmpty()) return -1;
        String t = ham.replace(' ', 'T');
        String[] kaliplar = { "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd'T'HH:mm" };
        for (String k : kaliplar) {
            try {
                SimpleDateFormat f = new SimpleDateFormat(k, Locale.US);
                f.setLenient(false);
                Date d = f.parse(t.length() > 19 ? t.substring(0, 19) : t);
                if (d != null) return d.getTime();
            } catch (Exception ignored) { /* sonraki kalıp */ }
        }
        return -1;
    }

    static String saatYaz(long ms) {
        return new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(ms));
    }
}
