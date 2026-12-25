package com.eilac.gateway.saglik;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.eilac.gateway.config.EilacOzellikleri;
import com.eilac.gateway.config.EilacOzellikleri.Servis;

@RestController
public class HealthController {

    private final String uygulamaAdi;
    private final boolean detay;
    private final DataSource dataSource;
    private final EilacOzellikleri ozellikler;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(800)).build();

    public HealthController(
            @Value("${spring.application.name:eilac-gateway}") String uygulamaAdi,
            @Value("${eilac.saglik.detay:true}") boolean detay,
            DataSource dataSource,
            EilacOzellikleri ozellikler) {
        this.uygulamaAdi = uygulamaAdi;
        this.detay = detay;
        this.dataSource = dataSource;
        this.ozellikler = ozellikler;
    }

    @GetMapping("/api/health")
    public Map<String, Object> health() {
        Map<String, Object> cevap = new LinkedHashMap<>();
        cevap.put("servis", "api-gateway");
        cevap.put("uygulama", uygulamaAdi);
        cevap.put("zaman", OffsetDateTime.now().toString());
        if (!detay) {
            cevap.put("durum", "UP");
            return cevap;
        }
        Map<String, String> bagimliliklar = new LinkedHashMap<>();
        boolean hepsi = true;
        try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
            s.execute("SELECT 1");
            bagimliliklar.put("veritabani", "UP");
        } catch (Exception e) {
            bagimliliklar.put("veritabani", "DOWN");
            hepsi = false;
        }
        for (Map.Entry<String, Servis> kayit : ozellikler.servisler().entrySet()) {
            if ("openfda".equals(kayit.getKey()) || "raporlar".equals(kayit.getKey())) continue;
            Servis servis = kayit.getValue();
            String ad = kayit.getKey();
            boolean ok = servis.grpcMi() ? grpcAyakta(servis.adres()) : httpAyakta(servis.uri());
            bagimliliklar.put(ad, ok ? "UP" : "DOWN");
            if (!ok) hepsi = false;
        }
        cevap.put("bagimliliklar", bagimliliklar);
        cevap.put("durum", hepsi ? "UP" : "DEGRADED");
        return cevap;
    }

    private boolean httpAyakta(String uri) {
        if (uri == null || uri.isBlank()) return false;
        try {
            HttpRequest istek = HttpRequest.newBuilder(URI.create(uri.replaceAll("/$", "") + "/saglik"))
                    .timeout(Duration.ofMillis(1500))
                    .GET()
                    .build();
            HttpResponse<Void> yanit = http.send(istek, HttpResponse.BodyHandlers.discarding());
            return yanit.statusCode() >= 200 && yanit.statusCode() < 500 && yanit.statusCode() != 503;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean grpcAyakta(String adres) {
        if (adres == null || !adres.contains(":")) return false;
        String[] parca = adres.split(":");
        try (java.net.Socket soket = new java.net.Socket()) {
            soket.connect(new java.net.InetSocketAddress(parca[0], Integer.parseInt(parca[1])), 800);
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
