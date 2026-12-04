package com.eilac.gateway.doz;

import org.springframework.web.server.ResponseStatusException;

import io.grpc.Status;

public final class DozControllerErisim {

    private DozControllerErisim() {
    }

    public static ResponseStatusException cevir(Status status) {
        return DozController.httpHatasi(status.asRuntimeException());
    }
}
