package com.eilac.gateway.istemci;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.server.ServerWebExchange;

/**
 * Hasta ve randevu uçlarının hatalarında açıklamayı yanıt gövdesine ekler.
 * Spring'in varsayılan hata gövdesi açıklamayı gizlediği için istemci nedenini göremez.
 */
@RestControllerAdvice(assignableTypes = IstemciVeriController.class)
public class IstemciHataYaniti {

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> hata(ResponseStatusException e, ServerWebExchange exchange) {
        int durum = e.getStatusCode().value();
        Map<String, Object> govde = new LinkedHashMap<>();
        govde.put("timestamp", Instant.now().toString());
        govde.put("path", exchange.getRequest().getPath().value());
        govde.put("status", durum);
        govde.put("error", org.springframework.http.HttpStatus.valueOf(durum).getReasonPhrase());
        govde.put("message", e.getReason());
        return ResponseEntity.status(e.getStatusCode()).body(govde);
    }
}
