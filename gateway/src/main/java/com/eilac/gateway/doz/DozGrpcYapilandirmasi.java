package com.eilac.gateway.doz;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.eilac.gateway.config.EilacOzellikleri;

import eilac.DozServiceGrpc;
import io.grpc.ManagedChannel;
import io.grpc.ManagedChannelBuilder;

@Configuration
public class DozGrpcYapilandirmasi {

    @Bean(destroyMethod = "shutdownNow")
    ManagedChannel dozKanali(EilacOzellikleri ozellikler) {
        EilacOzellikleri.Servis doz = ozellikler.servisler().get("doz");
        if (doz == null || doz.adres() == null) {
            throw new IllegalStateException("eilac.servisler.doz.adres tanımlı olmalı (DOZ_GRPC_ADRES).");
        }
        return ManagedChannelBuilder.forTarget(doz.adres()).usePlaintext().build();
    }

    @Bean
    DozServiceGrpc.DozServiceBlockingStub dozStub(ManagedChannel dozKanali) {
        return DozServiceGrpc.newBlockingStub(dozKanali);
    }
}
