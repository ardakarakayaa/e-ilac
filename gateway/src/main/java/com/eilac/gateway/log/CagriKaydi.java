package com.eilac.gateway.log;

/** dbo.ServisCagriLog satırının gateway tarafındaki eşlemesi. Tablo şeması değişmez. */
public record CagriKaydi(
        String korelasyonId,
        String servis,
        String islem,
        String protokol,
        Integer httpDurum,
        Integer sureMs,
        Integer kullaniciId) {

    public static final int KORELASYON_SINIRI = 64;
    public static final int SERVIS_SINIRI = 40;
    public static final int ISLEM_SINIRI = 80;

    public static CagriKaydi olustur(
            String korelasyonId,
            String metot,
            String yol,
            String soapAction,
            Integer httpDurum,
            int sureMs,
            Integer kullaniciId) {
        String temizYol = yol == null || yol.isBlank() ? "/" : yol;
        String servis = servisAdi(temizYol);
        String protokol = protokol(temizYol, soapAction, servis);
        String islem = kisalt(((metot == null ? "GET" : metot) + " " + temizYol).trim(), ISLEM_SINIRI);
        String id = kisalt(korelasyonId == null ? "" : korelasyonId, KORELASYON_SINIRI);
        return new CagriKaydi(id, kisalt(servis, SERVIS_SINIRI), islem, protokol, httpDurum, Math.max(sureMs, 0), kullaniciId);
    }

    static String servisAdi(String yol) {
        if (yol.startsWith("/api/doz")) return "doz";
        if (yol.startsWith("/api/prospektus")) return "prospektus";
        if (yol.startsWith("/api/ilacradar")) return "ilacradar";
        if (yol.startsWith("/api/takip")) return "takip";
        if (yol.startsWith("/api/raporlar")) return "raporlar";
        if (yol.startsWith("/api/yakin")) return "yakin";
        if (yol.startsWith("/api/asi")) return "asi";
        if (yol.startsWith("/api/ilac-tanima")) return "ilac-tanima";
        if (yol.startsWith("/api/dis/openfda")) return "openfda";
        return "gateway";
    }

    static String protokol(String yol, String soapAction, String servis) {
        if ("doz".equals(servis)) return "GRPC";
        if ("ilacradar".equals(servis)
                && (yol.contains("/soap") || (soapAction != null && !soapAction.isBlank()))) {
            return "SOAP";
        }
        return "REST";
    }

    static String kisalt(String deger, int sinir) {
        if (deger == null) return "";
        return deger.length() <= sinir ? deger : deger.substring(0, sinir);
    }
}
