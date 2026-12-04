package com.eilac.gateway.guvenlik;

import java.time.Duration;
import java.time.Instant;

import javax.crypto.SecretKey;

import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.stereotype.Component;

import com.eilac.gateway.config.EilacOzellikleri;
import com.nimbusds.jose.jwk.source.ImmutableSecret;

/** Gateway'in verdiği HS256 token. sub = KullaniciId, rol = Rol.Kod (HASTA, YAKIN, DOKTOR, ECZACI, ADMIN). */
@Component
public class JwtUretici {

    public static final String ROL_CLAIM = "rol";

    private final JwtEncoder encoder;
    private final EilacOzellikleri.Jwt ayar;

    public JwtUretici(SecretKey jwtAnahtari, EilacOzellikleri ozellikler) {
        this.encoder = new NimbusJwtEncoder(new ImmutableSecret<>(jwtAnahtari));
        this.ayar = ozellikler.jwt();
    }

    public String uret(long kullaniciId, String rol, String adSoyad) {
        Instant simdi = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(ayar.issuer())
                .subject(Long.toString(kullaniciId))
                .issuedAt(simdi)
                .expiresAt(simdi.plus(Duration.ofMinutes(ayar.sureDakika())))
                .claim(ROL_CLAIM, rol)
                .claim("ad", adSoyad)
                .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }

    public long sureSaniye() {
        return ayar.sureDakika() * 60;
    }
}
