# PROJE BAGLAMI: e-Ilac

## 1) Proje Ozeti

e-Ilac, 6 katmanli SOA mimarisi ile tasarlanan dijital ilac takip ve saglik platformudur. Hedef; API Gateway, servis kontratlari, MSSQL veri katmani ve dis servis entegrasyonlarini contract-first yaklasimla birlikte yurutmektir.

## 2) Mimari ve Teknoloji

- API Gateway: Java Spring Boot
- Servisler arasi iletisim: gRPC ve SOAP
- Istemci-gateway iletisimi: REST/JSON
- Veritabani: MS SQL Server
- Veri ambari ve analitik: `dw` semasi, ETL ve OLAP view'lari

## 3) Monorepo Yapisı

- `/gateway` -> Spring Boot API Gateway
- `/services` -> Is servisleri ve dis servis adaptorleri
- `/services/ilac-radar` -> SOAP servis kaynaklari
- `/frontend` -> Istemci uygulamasi
- `/database` -> MSSQL scriptleri
- `/docs` -> Mimari ve kontrat dokumantasyonu

## 4) Ders Isterleri Odagi

- 6 katmanli SOA tasarimi
- REST + gRPC + SOAP birlikte calisma
- Kontrat merkezli gelistirme sureci
- MSSQL tarafinda normalize sema, constraint, indeks, view, SP, UDF, guvenlik, maskeleme ve ETL/OLAP

## 5) Gelistirme Kurali

- Once kontrat, sonra uygulama kodu.
- API yolu ve klasor adlandirmalari tek kaynakla uyumlu tutulur.
- Planned rotalar (ör. `/api/takip/hasta/{id}/vitaller`) aktif route gibi sunulmaz; dokumanda planned olarak etiketlenir.
- Asi ve yakin uclari ayri servislerde aktiftir: `/api/asi/**` (AsiServisi), `/api/yakin/**` (YakinServisi); ilac tanima ve AI prospektus ozeti `/api/ilac-tanima/**`.
