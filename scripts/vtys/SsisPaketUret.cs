// e-İlaç VTYS: 5 farklı türde SSIS paketi üretir.
// 01 Execute SQL, 02 OLE DB Data Flow, 03 Sequence + Data Flow, 04 Data Flow, 05 Execute Package.
using System;
using System.IO;
using Microsoft.SqlServer.Dts.Runtime;
using Microsoft.SqlServer.Dts.Pipeline.Wrapper;

internal static class SsisPaketUret
{
    private static string ConnStr;

    private static int Main(string[] args)
    {
        var kok = args.Length > 0 ? args[0] : Directory.GetCurrentDirectory();
        var sunucu = args.Length > 1 ? args[1] : @"localhost\MSSQLSERVER01";
        var hedef = Path.Combine(kok, "ssis");
        Directory.CreateDirectory(hedef);
        ConnStr = "Data Source=" + sunucu + ";Initial Catalog=EIlacDB;Provider=MSOLEDBSQL;Integrated Security=SSPI;TrustServerCertificate=True;";

        Kaydet(Paket01(), Path.Combine(hedef, "01_ExecuteSQL_DimTarih.dtsx"));
        Kaydet(Paket02(), Path.Combine(hedef, "02_DataFlow_DimIlac.dtsx"));
        Kaydet(Paket03(), Path.Combine(hedef, "03_Sequence_FactTalep.dtsx"));
        Kaydet(Paket04(), Path.Combine(hedef, "04_DataFlow_FactDoz.dtsx"));
        Kaydet(Paket05(hedef), Path.Combine(hedef, "05_Master_Sequence.dtsx"));
        Console.WriteLine("SSIS paketleri yazıldı: " + hedef);
        return 0;
    }

    private static Package YeniPaket(string ad)
    {
        var pkg = new Package { Name = ad, CreatorName = "e-ilac", CreatorComputerName = Environment.MachineName };
        var conn = pkg.Connections.Add("OLEDB");
        conn.Name = "EIlacDB";
        conn.ConnectionString = ConnStr;
        return pkg;
    }

    private static void Kaydet(Package pkg, string yol)
    {
        new Application().SaveToXml(yol, pkg, null);
        Console.WriteLine("  " + Path.GetFileName(yol));
    }

    private static void SqlGorev(Package pkg, string ad, string sql)
    {
        SqlGorevInto(pkg.Executables, pkg, ad, sql);
    }

    private static TaskHost SqlGorevInto(Executables hedef, Package pkg, string ad, string sql)
    {
        var exec = hedef.Add("STOCK:SQLTask");
        var th = (TaskHost)exec;
        th.Name = ad;
        th.Properties["Connection"].SetValue(th, "EIlacDB");
        th.Properties["SqlStatementSource"].SetValue(th, sql);
        return th;
    }

    private static string TarihAraligiSql(string execSatiri)
    {
        return "DECLARE @B DATE = CAST(SYSDATETIME() AS DATE); DECLARE @A DATE = DATEADD(DAY, -90, @B); " + execSatiri;
    }

    private static Package Paket01()
    {
        var pkg = YeniPaket("01_ExecuteSQL_DimTarih");
        SqlGorev(pkg, "DimTarihDoldur", TarihAraligiSql("EXEC dw.sp_DimTarihDoldur @A, @B;"));
        return pkg;
    }

    private static Package Paket02()
    {
        var pkg = YeniPaket("02_DataFlow_DimIlac");
        SqlGorev(pkg, "StagingTemizle", "TRUNCATE TABLE stg.DimIlac;");
        DataFlow(pkg, "IlacBoyutuAkis",
            "SELECT i.IlacId, i.Ad AS IlacAd, e.Ad AS EtkenMadde, i.Form, i.ReceteTuru FROM dbo.Ilac i JOIN dbo.EtkenMadde e ON e.EtkenMaddeId = i.EtkenMaddeId",
            "[stg].[DimIlac]", null, null);
        SqlGorev(pkg, "DimIlacMerge", "EXEC dw.sp_SsisSonrasiYukle;");
        Precedence(pkg, "StagingTemizle", "IlacBoyutuAkis");
        Precedence(pkg, "IlacBoyutuAkis", "DimIlacMerge");
        return pkg;
    }

    private static Package Paket03()
    {
        // Bu makinedeki SSIS çalışma zamanı Lookup dönüşümünü Standard sürüm istediği için
        // boyut anahtarları kaynak SQL'de çözülür; paket Sequence Container ile ayrışır.
        var pkg = YeniPaket("03_Sequence_FactTalep");
        var seq = (Sequence)pkg.Executables.Add("STOCK:SEQUENCE");
        seq.Name = "TalepSirasi";
        var trunc = SqlGorevInto(seq.Executables, pkg, "StagingTemizle", "TRUNCATE TABLE stg.IlacTalep;");
        var exec = seq.Executables.Add("STOCK:PipelineTask");
        var th = (TaskHost)exec;
        th.Name = "TalepAkis";
        var pipe = (MainPipe)th.InnerObject;
        var src = Kaynak(pkg, pipe,
            @"SELECT CONVERT(INT, FORMAT(CAST(t.TalepZamani AS DATE),'yyyyMMdd')) AS TarihKey,
                     di.IlacKey, b.BolgeKey,
                     COUNT(*) AS TalepSayisi,
                     SUM(CASE WHEN t.Durum = 'KARSILANAMADI' THEN 1 ELSE 0 END) AS KarsilanmayanSayisi
              FROM dbo.IlacTalep t
              JOIN dw.DimIlac di ON di.IlacId = t.IlacId
              JOIN dw.DimBolge b ON b.Il = t.Il AND b.Ilce = t.Ilce
              GROUP BY CAST(t.TalepZamani AS DATE), di.IlacKey, b.BolgeKey");
        var dst = Hedef(pkg, pipe, "[stg].[IlacTalep]");
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(src.OutputCollection[0], dst.InputCollection[0]);
        HedefiEsle(dst);
        var yukle = SqlGorevInto(seq.Executables, pkg, "FactTalepYukle", "EXEC dw.sp_SsisSonrasiYukle;");
        seq.PrecedenceConstraints.Add(trunc, th).Value = DTSExecResult.Success;
        seq.PrecedenceConstraints.Add(th, yukle).Value = DTSExecResult.Success;
        return pkg;
    }

    private static Package Paket04()
    {
        var pkg = YeniPaket("04_DataFlow_FactDoz");
        SqlGorev(pkg, "StagingTemizle", "TRUNCATE TABLE stg.DozKaynak;");
        DataFlow(pkg, "DozAkis",
            @"SELECT CONVERT(INT, FORMAT(CAST(d.OrijinalZaman AS DATE),'yyyyMMdd')) AS TarihKey,
                     dh.HastaKey, di.IlacKey, d.Durum,
                     CASE WHEN d.GerceklesenZaman > d.OrijinalZaman THEN DATEDIFF(MINUTE, d.OrijinalZaman, d.GerceklesenZaman) ELSE 0 END AS GecikmeDk
              FROM dbo.DozPlani d
              JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
              JOIN dbo.Recete r ON r.ReceteId = k.ReceteId
              JOIN dw.DimHasta dh ON dh.HastaId = r.HastaId
              JOIN dw.DimIlac di ON di.IlacId = k.IlacId
              WHERE d.Durum <> 'IPTAL' AND d.OrijinalZaman <= SYSDATETIME()",
            "[stg].[DozKaynak]", null, null);
        SqlGorev(pkg, "FactDozYukle", "EXEC dw.sp_SsisSonrasiYukle;");
        Precedence(pkg, "StagingTemizle", "DozAkis");
        Precedence(pkg, "DozAkis", "FactDozYukle");
        return pkg;
    }

    private static Package Paket05(string klasor)
    {
        var pkg = new Package { Name = "05_Master_Sequence", CreatorName = "e-ilac", CreatorComputerName = Environment.MachineName };
        var ole = pkg.Connections.Add("OLEDB");
        ole.Name = "EIlacDB";
        ole.ConnectionString = ConnStr;

        var seq = (Sequence)pkg.Executables.Add("STOCK:SEQUENCE");
        seq.Name = "EtlSirasi";

        TaskHost onceki = null;
        foreach (var ad in new[] {
            "01_ExecuteSQL_DimTarih.dtsx",
            "02_DataFlow_DimIlac.dtsx",
            "03_Sequence_FactTalep.dtsx",
            "04_DataFlow_FactDoz.dtsx" })
        {
            var yol = Path.Combine(klasor, ad);
            var file = pkg.Connections.Add("FILE");
            file.Name = "Dosya_" + Path.GetFileNameWithoutExtension(ad);
            file.ConnectionString = yol;

            var th = (TaskHost)seq.Executables.Add("STOCK:ExecutePackageTask");
            th.Name = "Calistir_" + Path.GetFileNameWithoutExtension(ad);
            th.Properties["ExecuteOutOfProcess"].SetValue(th, true);
            th.Properties["Connection"].SetValue(th, file.Name);
            if (onceki != null)
            {
                var p = seq.PrecedenceConstraints.Add(onceki, th);
                p.Value = DTSExecResult.Success;
            }
            onceki = th;
        }

        var sqlHost = SqlGorevInto(seq.Executables, pkg, "AmbarTamamla",
            TarihAraligiSql("EXEC dw.sp_EtlCalistir @A, @B;"));
        var pc = seq.PrecedenceConstraints.Add(onceki, sqlHost);
        pc.Value = DTSExecResult.Success;
        return pkg;
    }

    private static void Precedence(Package pkg, string from, string to)
    {
        Executable a = null, b = null;
        foreach (Executable e in pkg.Executables)
        {
            var th = e as TaskHost;
            if (th == null) continue;
            if (th.Name == from) a = e;
            if (th.Name == to) b = e;
        }
        var p = pkg.PrecedenceConstraints.Add(a, b);
        p.Value = DTSExecResult.Success;
    }

    private static void Bagla(Package pkg, IDTSComponentMetaData100 meta)
    {
        meta.RuntimeConnectionCollection[0].ConnectionManager =
            DtsConvert.GetExtendedInterface(pkg.Connections["EIlacDB"]);
        meta.RuntimeConnectionCollection[0].ConnectionManagerID = pkg.Connections["EIlacDB"].ID;
    }

    private static MainPipe Boru(Package pkg, string ad)
    {
        var exec = pkg.Executables.Add("STOCK:PipelineTask");
        var th = (TaskHost)exec;
        th.Name = ad;
        return (MainPipe)th.InnerObject;
    }

    private static IDTSComponentMetaData100 Kaynak(Package pkg, MainPipe pipe, string sql)
    {
        var src = pipe.ComponentMetaDataCollection.New();
        src.ComponentClassID = "Microsoft.OLEDBSource";
        src.Name = "Kaynak";
        var inst = src.Instantiate();
        inst.ProvideComponentProperties();
        src.Name = "Kaynak";
        Bagla(pkg, src);
        inst.SetComponentProperty("AccessMode", 2);
        inst.SetComponentProperty("SqlCommand", sql);
        inst.AcquireConnections(null);
        inst.ReinitializeMetaData();
        inst.ReleaseConnections();
        return src;
    }

    private static IDTSComponentMetaData100 Hedef(Package pkg, MainPipe pipe, string tablo)
    {
        var dst = pipe.ComponentMetaDataCollection.New();
        dst.ComponentClassID = "Microsoft.OLEDBDestination";
        dst.Name = "Hedef";
        var inst = dst.Instantiate();
        inst.ProvideComponentProperties();
        dst.Name = "Hedef";
        Bagla(pkg, dst);
        inst.SetComponentProperty("AccessMode", 0);
        inst.SetComponentProperty("OpenRowset", tablo);
        return dst;
    }

    private static void HedefiEsle(IDTSComponentMetaData100 dst)
    {
        var inst = dst.Instantiate();
        inst.AcquireConnections(null);
        inst.ReinitializeMetaData();
        var input = dst.InputCollection[0];
        var vi = input.GetVirtualInput();
        foreach (IDTSVirtualInputColumn100 v in vi.VirtualInputColumnCollection)
        {
            IDTSExternalMetadataColumn100 ext = null;
            foreach (IDTSExternalMetadataColumn100 e in input.ExternalMetadataColumnCollection)
                if (string.Equals(e.Name, v.Name, StringComparison.OrdinalIgnoreCase)) { ext = e; break; }
            if (ext == null) continue;
            var ic = inst.SetUsageType(input.ID, vi, v.LineageID, DTSUsageType.UT_READONLY);
            inst.MapInputColumn(input.ID, ic.ID, ext.ID);
        }
        inst.ReleaseConnections();
    }

    private static void DataFlow(Package pkg, string ad, string kaynakSql, string hedefTablo, string lookupIlac, string lookupBolge)
    {
        var pipe = Boru(pkg, ad);
        var src = Kaynak(pkg, pipe, kaynakSql);
        IDTSOutput100 cikis = src.OutputCollection[0];

        if (lookupIlac != null)
        {
            var lk = LookupHazirla(pkg, pipe, "IlacLookup", lookupIlac);
            pipe.PathCollection.New().AttachPathAndPropagateNotifications(cikis, lk.InputCollection[0]);
            LookupEsle(lk, new[] { "IlacId" }, new[] { "IlacKey" });
            cikis = lk.OutputCollection[0];
        }
        if (lookupBolge != null)
        {
            var lk = LookupHazirla(pkg, pipe, "BolgeLookup", lookupBolge);
            pipe.PathCollection.New().AttachPathAndPropagateNotifications(cikis, lk.InputCollection[0]);
            LookupEsle(lk, new[] { "Il", "Ilce" }, new[] { "BolgeKey" });
            cikis = lk.OutputCollection[0];
        }

        var dst = Hedef(pkg, pipe, hedefTablo);
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(cikis, dst.InputCollection[0]);
        var dstInst = dst.Instantiate();
        dstInst.AcquireConnections(null);
        dstInst.ReinitializeMetaData();
        dstInst.ReleaseConnections();
        HedefiEsle(dst);
    }

    private static IDTSComponentMetaData100 LookupHazirla(Package pkg, MainPipe pipe, string ad, string sql)
    {
        var meta = pipe.ComponentMetaDataCollection.New();
        meta.ComponentClassID = "Microsoft.Lookup";
        var inst = meta.Instantiate();
        inst.ProvideComponentProperties();
        meta.Name = ad;
        Bagla(pkg, meta);
        inst.SetComponentProperty("SqlCommand", sql);
        inst.AcquireConnections(null);
        inst.ReinitializeMetaData();
        inst.ReleaseConnections();
        return meta;
    }

    private static void LookupEsle(IDTSComponentMetaData100 meta, string[] anahtarlar, string[] kopyalar)
    {
        var inst = meta.Instantiate();
        inst.AcquireConnections(null);
        inst.ReinitializeMetaData();
        var input = meta.InputCollection[0];
        var vi = input.GetVirtualInput();
        foreach (IDTSVirtualInputColumn100 v in vi.VirtualInputColumnCollection)
        {
            var anahtarMi = false;
            foreach (var a in anahtarlar)
                if (string.Equals(v.Name, a, StringComparison.OrdinalIgnoreCase)) { anahtarMi = true; break; }
            if (!anahtarMi) continue;
            var col = inst.SetUsageType(input.ID, vi, v.LineageID, DTSUsageType.UT_READONLY);
            inst.SetInputColumnProperty(input.ID, col.ID, "JoinToReferenceColumn", v.Name);
        }
        var output = meta.OutputCollection[0];
        foreach (var k in kopyalar)
        {
            bool varMi = false;
            foreach (IDTSOutputColumn100 mevcut in output.OutputColumnCollection)
                if (string.Equals(mevcut.Name, k, StringComparison.OrdinalIgnoreCase)) { varMi = true; break; }
            if (varMi) continue;
            var oc = inst.InsertOutputColumnAt(output.ID, output.OutputColumnCollection.Count, k, "");
            inst.SetOutputColumnProperty(output.ID, oc.ID, "CopyFromReferenceColumn", k);
        }
        inst.ReleaseConnections();
    }

    private static void DataFlowKosulluBol(Package pkg, string ad)
    {
        var pipe = Boru(pkg, ad);
        var src = Kaynak(pkg, pipe,
            @"SELECT CONVERT(INT, FORMAT(CAST(d.OrijinalZaman AS DATE),'yyyyMMdd')) AS TarihKey,
                     dh.HastaKey, di.IlacKey, d.Durum,
                     CASE WHEN d.GerceklesenZaman > d.OrijinalZaman THEN DATEDIFF(MINUTE, d.OrijinalZaman, d.GerceklesenZaman) ELSE 0 END AS GecikmeDk
              FROM dbo.DozPlani d
              JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
              JOIN dbo.Recete r ON r.ReceteId = k.ReceteId
              JOIN dw.DimHasta dh ON dh.HastaId = r.HastaId
              JOIN dw.DimIlac di ON di.IlacId = k.IlacId
              WHERE d.Durum <> 'IPTAL' AND d.OrijinalZaman <= SYSDATETIME()");

        var bol = pipe.ComponentMetaDataCollection.New();
        bol.ComponentClassID = "Microsoft.ConditionalSplit";
        var bi = bol.Instantiate();
        bi.ProvideComponentProperties();
        bol.Name = "DurumBol";
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(src.OutputCollection[0], bol.InputCollection[0]);
        var bInput = bol.InputCollection[0];
        var bVi = bInput.GetVirtualInput();
        foreach (IDTSVirtualInputColumn100 v in bVi.VirtualInputColumnCollection)
            bi.SetUsageType(bInput.ID, bVi, v.LineageID, DTSUsageType.UT_READONLY);

        IDTSOutput100 alindi = null, diger = bol.OutputCollection[0];
        foreach (IDTSOutput100 o in bol.OutputCollection)
            if (!o.IsErrorOut && o.Name != "Conditional Split Default Output") alindi = o;
        if (alindi == null)
        {
            alindi = bi.InsertOutput(DTSInsertPlacement.IP_AFTER, bol.OutputCollection[0].ID);
        }
        alindi.Name = "Zamaninda";
        alindi.SynchronousInputID = bInput.ID;
        bi.SetOutputProperty(alindi.ID, "EvaluationOrder", 0);
        bi.SetOutputProperty(alindi.ID, "FriendlyExpression", "Durum == \"ALINDI\"");
        diger.Name = "DigerDurumlar";

        var birles = pipe.ComponentMetaDataCollection.New();
        birles.ComponentClassID = "Microsoft.UnionAll";
        var ui = birles.Instantiate();
        ui.ProvideComponentProperties();
        birles.Name = "YenidenBirlestir";
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(alindi, birles.InputCollection[0]);
        IDTSInput100 ikinci;
        if (birles.InputCollection.Count > 1) ikinci = birles.InputCollection[1];
        else ikinci = ui.InsertInput(DTSInsertPlacement.IP_AFTER, birles.InputCollection[0].ID);
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(diger, ikinci);

        foreach (IDTSInput100 inp in birles.InputCollection)
        {
            var vi = inp.GetVirtualInput();
            foreach (IDTSVirtualInputColumn100 v in vi.VirtualInputColumnCollection)
                ui.SetUsageType(inp.ID, vi, v.LineageID, DTSUsageType.UT_READONLY);
        }
        ui.ReinitializeMetaData();

        var dst = Hedef(pkg, pipe, "[stg].[DozKaynak]");
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(birles.OutputCollection[0], dst.InputCollection[0]);
        HedefiEsle(dst);
    }
}
