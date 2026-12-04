package com.eilac.gateway.kayit;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.eilac.gateway.config.EilacOzellikleri;

/** Gateway'in bildiği servisler (UDDI benzeri kayıt görünümü). Frontend ve QA için. */
@RestController
public class ServisKaydiController {

    private final EilacOzellikleri ozellikler;

    public ServisKaydiController(EilacOzellikleri ozellikler) {
        this.ozellikler = ozellikler;
    }

    @GetMapping("/api/servisler")
    public List<Map<String, Object>> servisler() {
        return ozellikler.servisler().entrySet().stream()
                .map(e -> Map.<String, Object>of(
                        "ad", e.getKey(),
                        "sahip", String.valueOf(e.getValue().sahip()),
                        "protokol", e.getValue().protokol(),
                        "gatewayYolu", e.getValue().grpcMi() ? "/api/" + e.getKey() + "/**" : e.getValue().yol()))
                .toList();
    }
}
