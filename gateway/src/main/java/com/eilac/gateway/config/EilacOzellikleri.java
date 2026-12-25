package com.eilac.gateway.config;

import java.util.List;
import java.util.Map;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * application.yml içindeki "eilac" bloğu. Yeni bir servis eklemek için yalnızca
 * eilac.servisler altına kayıt eklemek yeterlidir; HTTP/SOAP servisleri otomatik route olur.
 */
@ConfigurationProperties(prefix = "eilac")
public record EilacOzellikleri(
        Jwt jwt,
        Cors cors,
        RateLimit rateLimit,
        CagriLog cagriLog,
        Map<String, Servis> servisler) {

    public record Jwt(String secret, @DefaultValue("120") long sureDakika, @DefaultValue("e-ilac-gateway") String issuer) {
    }

    public record Cors(
            @DefaultValue({
                    "http://localhost:5173",
                    "capacitor://localhost",
                    "https://localhost",
                    "http://localhost"
            }) List<String> izinliOriginler) {
    }

    public record RateLimit(@DefaultValue("true") boolean aktif, @DefaultValue("120") int dakikaBasina) {
    }

    /** Gateway isteklerinin dbo.ServisCagriLog kaydı. Test profilinde kapatılır. */
    public record CagriLog(@DefaultValue("true") boolean aktif) {
    }

    /**
     * @param protokol    HTTP | SOAP | GRPC
     * @param uri         HTTP/SOAP için hedef taban adres (ör. http://127.0.0.1:4002)
     * @param adres       GRPC için host:port
     * @param yol         Gateway'de karşılanan yol deseni (ör. /api/prospektus/**)
     * @param onekKirp    Hedefe iletmeden önce silinecek yol parçası sayısı (/api/prospektus -> 2)
     * @param herkeseAcik Token gerektirmeyen yollar (ör. /api/ilacradar/wsdl)
     * @param zamanAsimiMs gRPC çağrı zaman aşımı; HTTP/SOAP için bağlantı ve yanıt zaman aşımı
     */
    public record Servis(
            String sahip,
            String protokol,
            String uri,
            String adres,
            String yol,
            @DefaultValue("2") int onekKirp,
            @DefaultValue List<String> herkeseAcik,
            @DefaultValue("3000") long zamanAsimiMs,
            @DefaultValue("true") boolean kimlikIlet) {

        public boolean grpcMi() {
            return "GRPC".equalsIgnoreCase(protokol);
        }
    }
}
