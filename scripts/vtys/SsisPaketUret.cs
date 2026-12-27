// e-İlaç VTYS: 5 farklı türde SSIS paketi üretir.
// 01 Execute SQL, 02 OLE DB Data Flow, 03 Sequence + Data Flow,
// 04 Foreach Loop + CSV, 05 Execute Package (göreli yol + PaketKlasor değişkeni).
using System;
using System.IO;
using System.Text;
using Microsoft.SqlServer.Dts.Runtime;
using Microsoft.SqlServer.Dts.Pipeline.Wrapper;
using Microsoft.SqlServer.Dts.Runtime.Wrapper;
using DtsPackage = Microsoft.SqlServer.Dts.Runtime.Package;
using DtsApplication = Microsoft.SqlServer.Dts.Runtime.Application;
using DtsLoop = Microsoft.SqlServer.Dts.Runtime.ForEachLoop;
using DtsTaskHost = Microsoft.SqlServer.Dts.Runtime.TaskHost;
using DtsSequence = Microsoft.SqlServer.Dts.Runtime.Sequence;
using DtsExecutable = Microsoft.SqlServer.Dts.Runtime.Executable;
using DtsExecResult = Microsoft.SqlServer.Dts.Runtime.DTSExecResult;
using FlatType = Microsoft.SqlServer.Dts.Runtime.Wrapper.DataType;

internal static class SsisPaketUret
{
    private static string ConnStr;

    private static int Main(string[] args)
    {
        var kok = args.Length > 0 ? args[0] : Directory.GetCurrentDirectory();
        var sunucu = args.Length > 1 ? args[1] : @"localhost\MSSQLSERVER01";
        var hedef = Path.Combine(kok, "ssis");
        Directory.CreateDirectory(hedef);
        var veri = Path.Combine(hedef, "veri");
        Directory.CreateDirectory(veri);
        var csv = Path.Combine(veri, "doz-kaynak.csv");
        if (!File.Exists(csv))
            File.WriteAllText(csv, "TarihKey,HastaKey,IlacKey,Durum,GecikmeDk\r\n", new UTF8Encoding(false));
        ConnStr = "Data Source=" + sunucu + ";Initial Catalog=EIlacDB;Provider=MSOLEDBSQL;Integrated Security=SSPI;TrustServerCertificate=True;";

        Kaydet(Paket01(), Path.Combine(hedef, "01_ExecuteSQL_DimTarih.dtsx"));
        Kaydet(Paket02(), Path.Combine(hedef, "02_DataFlow_DimIlac.dtsx"));
        Kaydet(Paket03(), Path.Combine(hedef, "03_Sequence_FactTalep.dtsx"));
        Kaydet(Paket04(Path.Combine(hedef, "veri")), Path.Combine(hedef, "04_ForeachLoop_CsvDoz.dtsx"));
        var eski04 = Path.Combine(hedef, "04_DataFlow_FactDoz.dtsx");
        if (File.Exists(eski04)) File.Delete(eski04);
        Kaydet(Paket05(), Path.Combine(hedef, "05_Master_Sequence.dtsx"));
        ProjeYaz(hedef);
        Console.WriteLine("SSIS paketleri yazıldı: " + hedef);
        return 0;
    }

    private static DtsPackage YeniPaket(string ad)
    {
        var pkg = new DtsPackage { Name = ad, CreatorName = "e-ilac", CreatorComputerName = Environment.MachineName };
        var conn = pkg.Connections.Add("OLEDB");
        conn.Name = "EIlacDB";
        conn.ConnectionString = ConnStr;
        return pkg;
    }

    private static void Kaydet(DtsPackage pkg, string yol)
    {
        new DtsApplication().SaveToXml(yol, pkg, null);
        Console.WriteLine("  " + Path.GetFileName(yol));
    }

    private static void SqlGorev(DtsPackage pkg, string ad, string sql)
    {
        SqlGorevInto(pkg.Executables, pkg, ad, sql);
    }

    private static DtsTaskHost SqlGorevInto(Executables hedef, DtsPackage pkg, string ad, string sql)
    {
        var exec = hedef.Add("STOCK:SQLTask");
        var th = (DtsTaskHost)exec;
        th.Name = ad;
        th.Properties["Connection"].SetValue(th, "EIlacDB");
        th.Properties["SqlStatementSource"].SetValue(th, sql);
        return th;
    }

    private static string TarihAraligiSql(string execSatiri)
    {
        return "DECLARE @B DATE = CAST(SYSDATETIME() AS DATE); DECLARE @A DATE = DATEADD(DAY, -90, @B); " + execSatiri;
    }

    private static DtsPackage Paket01()
    {
        var pkg = YeniPaket("01_ExecuteSQL_DimTarih");
        SqlGorev(pkg, "DimTarihDoldur", TarihAraligiSql("EXEC dw.sp_DimTarihDoldur @A, @B;"));
        return pkg;
    }

    private static DtsPackage Paket02()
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

    private static DtsPackage Paket03()
    {
        // Bu makinedeki SSIS çalışma zamanı Lookup dönüşümünü Standard sürüm istediği için
        // boyut anahtarları kaynak SQL'de çözülür; paket Sequence Container ile ayrışır.
        var pkg = YeniPaket("03_Sequence_FactTalep");
        var seq = (DtsSequence)pkg.Executables.Add("STOCK:SEQUENCE");
        seq.Name = "TalepSirasi";
        var trunc = SqlGorevInto(seq.Executables, pkg, "StagingTemizle", "TRUNCATE TABLE stg.IlacTalep;");
        var exec = seq.Executables.Add("STOCK:PipelineTask");
        var th = (DtsTaskHost)exec;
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
        seq.PrecedenceConstraints.Add(trunc, th).Value = DtsExecResult.Success;
        seq.PrecedenceConstraints.Add(th, yukle).Value = DtsExecResult.Success;
        return pkg;
    }

    private static DtsPackage Paket04(string veriKlasor)
    {
        var pkg = YeniPaket("04_ForeachLoop_CsvDoz");
        var csvYol = Path.Combine(veriKlasor, "doz-kaynak.csv");
        pkg.Variables.Add("CsvKlasor", false, "User", veriKlasor);
        CsvBaglanti(pkg, csvYol);
        SqlGorev(pkg, "StagingTemizle", "TRUNCATE TABLE stg.DozKaynak;");
        DataFlowCsvYaz(pkg, "DozCsvYaz");
        ForeachCsvOku(pkg, "CsvDongusu");
        SqlGorev(pkg, "FactDozYukle", "EXEC dw.sp_SsisSonrasiYukle;");
        Precedence(pkg, "StagingTemizle", "DozCsvYaz");
        Precedence(pkg, "DozCsvYaz", "CsvDongusu");
        Precedence(pkg, "CsvDongusu", "FactDozYukle");
        return pkg;
    }

    private static DtsPackage Paket05()
    {
        var pkg = new DtsPackage { Name = "05_Master_Sequence", CreatorName = "e-ilac", CreatorComputerName = Environment.MachineName };
        var ole = pkg.Connections.Add("OLEDB");
        ole.Name = "EIlacDB";
        ole.ConnectionString = ConnStr;
        pkg.Variables.Add("PaketKlasor", false, "User", ".");

        var seq = (DtsSequence)pkg.Executables.Add("STOCK:SEQUENCE");
        seq.Name = "EtlSirasi";

        DtsTaskHost onceki = null;
        foreach (var ad in new[] {
            "01_ExecuteSQL_DimTarih.dtsx",
            "02_DataFlow_DimIlac.dtsx",
            "03_Sequence_FactTalep.dtsx",
            "04_ForeachLoop_CsvDoz.dtsx" })
        {
            var file = pkg.Connections.Add("FILE");
            file.Name = "Dosya_" + Path.GetFileNameWithoutExtension(ad);
            file.ConnectionString = ad;
            file.SetExpression("ConnectionString", "@[User::PaketKlasor] + \"\\\\\" + \"" + ad + "\"");

            var th = (DtsTaskHost)seq.Executables.Add("STOCK:ExecutePackageTask");
            th.Name = "Calistir_" + Path.GetFileNameWithoutExtension(ad);
            th.Properties["ExecuteOutOfProcess"].SetValue(th, true);
            th.Properties["Connection"].SetValue(th, file.Name);
            if (onceki != null)
            {
                var p = seq.PrecedenceConstraints.Add(onceki, th);
                p.Value = DtsExecResult.Success;
            }
            onceki = th;
        }

        var sqlHost = SqlGorevInto(seq.Executables, pkg, "AmbarTamamla",
            TarihAraligiSql("EXEC dw.sp_EtlCalistir @A, @B;"));
        var pc = seq.PrecedenceConstraints.Add(onceki, sqlHost);
        pc.Value = DtsExecResult.Success;
        return pkg;
    }

    private static void Precedence(DtsPackage pkg, string from, string to)
    {
        DtsExecutable a = null, b = null;
        foreach (DtsExecutable e in pkg.Executables)
        {
            var th = e as DtsTaskHost;
            var loop = e as DtsLoop;
            var ad = th != null ? th.Name : (loop != null ? loop.Name : null);
            if (ad == from) a = e;
            if (ad == to) b = e;
        }
        var p = pkg.PrecedenceConstraints.Add(a, b);
        p.Value = DtsExecResult.Success;
    }

    private static void Bagla(DtsPackage pkg, IDTSComponentMetaData100 meta)
    {
        meta.RuntimeConnectionCollection[0].ConnectionManager =
            DtsConvert.GetExtendedInterface(pkg.Connections["EIlacDB"]);
        meta.RuntimeConnectionCollection[0].ConnectionManagerID = pkg.Connections["EIlacDB"].ID;
    }

    private static MainPipe Boru(DtsPackage pkg, string ad)
    {
        var exec = pkg.Executables.Add("STOCK:PipelineTask");
        var th = (DtsTaskHost)exec;
        th.Name = ad;
        return (MainPipe)th.InnerObject;
    }

    private static IDTSComponentMetaData100 Kaynak(DtsPackage pkg, MainPipe pipe, string sql)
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

    private static IDTSComponentMetaData100 Hedef(DtsPackage pkg, MainPipe pipe, string tablo)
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

    private static void DataFlow(DtsPackage pkg, string ad, string kaynakSql, string hedefTablo, string lookupIlac, string lookupBolge)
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

    private static IDTSComponentMetaData100 LookupHazirla(DtsPackage pkg, MainPipe pipe, string ad, string sql)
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

    private static void DataFlowKosulluBol(DtsPackage pkg, string ad)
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

    private static void DataFlowIlacBol(DtsPackage pkg, string ad)
    {
        var pipe = Boru(pkg, ad);
        var src = Kaynak(pkg, pipe,
            "SELECT i.IlacId, i.Ad AS IlacAd, e.Ad AS EtkenMadde, i.Form, i.ReceteTuru FROM dbo.Ilac i JOIN dbo.EtkenMadde e ON e.EtkenMaddeId = i.EtkenMaddeId");

        var bol = pipe.ComponentMetaDataCollection.New();
        bol.ComponentClassID = "Microsoft.ConditionalSplit";
        var bi = bol.Instantiate();
        bi.ProvideComponentProperties();
        bol.Name = "ReceteBol";
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(src.OutputCollection[0], bol.InputCollection[0]);
        var bInput = bol.InputCollection[0];
        var bVi = bInput.GetVirtualInput();
        foreach (IDTSVirtualInputColumn100 v in bVi.VirtualInputColumnCollection)
            bi.SetUsageType(bInput.ID, bVi, v.LineageID, DTSUsageType.UT_READONLY);

        IDTSOutput100 recetesiz = null, diger = bol.OutputCollection[0];
        foreach (IDTSOutput100 o in bol.OutputCollection)
            if (!o.IsErrorOut && o.Name != "Conditional Split Default Output") recetesiz = o;
        if (recetesiz == null)
            recetesiz = bi.InsertOutput(DTSInsertPlacement.IP_AFTER, bol.OutputCollection[0].ID);
        recetesiz.Name = "Recetesiz";
        recetesiz.SynchronousInputID = bInput.ID;
        bi.SetOutputProperty(recetesiz.ID, "EvaluationOrder", 0);
        bi.SetOutputProperty(recetesiz.ID, "FriendlyExpression", "ReceteTuru == \"RECETESIZ\"");
        diger.Name = "Receteli";

        var birles = pipe.ComponentMetaDataCollection.New();
        birles.ComponentClassID = "Microsoft.UnionAll";
        var ui = birles.Instantiate();
        ui.ProvideComponentProperties();
        birles.Name = "YenidenBirlestir";
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(recetesiz, birles.InputCollection[0]);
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

        var dst = Hedef(pkg, pipe, "[stg].[DimIlac]");
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(birles.OutputCollection[0], dst.InputCollection[0]);
        HedefiEsle(dst);
    }

    private static void CsvBaglanti(DtsPackage pkg, string yol)
    {
        var cm = pkg.Connections.Add("FLATFILE");
        cm.Name = "DozCsv";
        cm.ConnectionString = yol;
        cm.SetExpression("ConnectionString", "@[User::CsvKlasor] + \"\\\\doz-kaynak.csv\"");
        var ff = cm.InnerObject as IDTSConnectionManagerFlatFile100;
        ff.Format = "Delimited";
        ff.HeaderRowsToSkip = 1;
        ff.HeaderRowDelimiter = "\r\n";
        ff.RowDelimiter = "\r\n";
        ff.TextQualifier = "\"";
        ff.CodePage = 1254;
        CsvKolon(ff, "TarihKey", FlatType.DT_I4, ",", false, 0);
        CsvKolon(ff, "HastaKey", FlatType.DT_I4, ",", false, 0);
        CsvKolon(ff, "IlacKey", FlatType.DT_I4, ",", false, 0);
        CsvKolon(ff, "Durum", FlatType.DT_STR, ",", false, 12);
        CsvKolon(ff, "GecikmeDk", FlatType.DT_I4, "\r\n", true, 0);
    }

    private static void CsvKolon(IDTSConnectionManagerFlatFile100 ff, string ad, FlatType tip, string ayrac, bool son, int genislik)
    {
        var col = ff.Columns.Add();
        col.ColumnType = "Delimited";
        col.ColumnDelimiter = ayrac;
        col.DataType = tip;
        if (tip == FlatType.DT_WSTR) col.MaximumWidth = genislik;
        if (tip == FlatType.DT_STR) col.ColumnWidth = genislik;
        ((IDTSName100)col).Name = ad;
    }

    private static void CsvBagla(DtsPackage pkg, IDTSComponentMetaData100 meta)
    {
        meta.RuntimeConnectionCollection[0].ConnectionManager =
            DtsConvert.GetExtendedInterface(pkg.Connections["DozCsv"]);
        meta.RuntimeConnectionCollection[0].ConnectionManagerID = pkg.Connections["DozCsv"].ID;
    }

    private static string DozKaynakSql()
    {
        return @"SELECT CONVERT(INT, FORMAT(CAST(d.OrijinalZaman AS DATE),'yyyyMMdd')) AS TarihKey,
                     dh.HastaKey, di.IlacKey, d.Durum,
                     CASE WHEN d.GerceklesenZaman > d.OrijinalZaman THEN DATEDIFF(MINUTE, d.OrijinalZaman, d.GerceklesenZaman) ELSE 0 END AS GecikmeDk
              FROM dbo.DozPlani d
              JOIN dbo.ReceteKalem k ON k.ReceteKalemId = d.ReceteKalemId
              JOIN dbo.Recete r ON r.ReceteId = k.ReceteId
              JOIN dw.DimHasta dh ON dh.HastaId = r.HastaId
              JOIN dw.DimIlac di ON di.IlacId = k.IlacId
              WHERE d.Durum <> 'IPTAL' AND d.OrijinalZaman <= SYSDATETIME()";
    }

    private static void DataFlowCsvYaz(DtsPackage pkg, string ad)
    {
        var pipe = Boru(pkg, ad);
        var src = Kaynak(pkg, pipe, DozKaynakSql());
        var dst = pipe.ComponentMetaDataCollection.New();
        dst.ComponentClassID = "Microsoft.FlatFileDestination";
        var inst = dst.Instantiate();
        inst.ProvideComponentProperties();
        dst.Name = "CsvHedef";
        CsvBagla(pkg, dst);
        try { inst.SetComponentProperty("Overwrite", true); } catch { }
        try { inst.SetComponentProperty("Header", ""); } catch { }
        inst.AcquireConnections(null);
        inst.ReinitializeMetaData();
        inst.ReleaseConnections();
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(src.OutputCollection[0], dst.InputCollection[0]);
        HedefiEsle(dst);
    }

    private static void ForeachCsvOku(DtsPackage pkg, string ad)
    {
        var loop = (DtsLoop)pkg.Executables.Add("STOCK:FOREACHLOOP");
        loop.Name = ad;
        var app = new DtsApplication();
        ForEachEnumeratorInfo info = null;
        foreach (ForEachEnumeratorInfo i in app.ForEachEnumeratorInfos)
            if (i.Name == "Foreach File Enumerator") info = i;
        var host = info.CreateNew();
        var klasor = pkg.Variables["CsvKlasor"].Value.ToString();
        host.Properties["Directory"].SetValue(host, klasor);
        host.Properties["FileSpec"].SetValue(host, "*.csv");
        host.Properties["FileNameRetrieval"].SetValue(host, 0);
        loop.ForEachEnumerator = host;
        try { loop.SetExpression("Directory", "@[User::CsvKlasor]"); }
        catch { /* DTExec CsvKlasor değerini ayrıca yazar; ifade yoksa göreli veri klasörü kullanılır. */ }
        pkg.Variables.Add("CsvYol", false, "User", Path.Combine(klasor, "doz-kaynak.csv"));
        var map = loop.VariableMappings.Add();
        map.VariableName = "User::CsvYol";
        map.ValueIndex = 0;
        pkg.Connections["DozCsv"].SetExpression("ConnectionString", "@[User::CsvYol]");

        var exec = loop.Executables.Add("STOCK:PipelineTask");
        var th = (DtsTaskHost)exec;
        th.Name = "CsvOku";
        var pipe = (MainPipe)th.InnerObject;
        var src = pipe.ComponentMetaDataCollection.New();
        src.ComponentClassID = "Microsoft.FlatFileSource";
        var si = src.Instantiate();
        si.ProvideComponentProperties();
        src.Name = "CsvKaynak";
        CsvBagla(pkg, src);
        si.AcquireConnections(null);
        si.ReinitializeMetaData();
        si.ReleaseConnections();

        var dst = Hedef(pkg, pipe, "[stg].[DozKaynak]");
        pipe.PathCollection.New().AttachPathAndPropagateNotifications(src.OutputCollection[0], dst.InputCollection[0]);
        HedefiEsle(dst);
    }

    private static void ProjeYaz(string hedef)
    {
        var guid = "{8E1A0C2B-4F77-4A11-9C3E-E11AC5515001}";
        var dtproj = @"<?xml version=""1.0"" encoding=""utf-8""?>
<Project xmlns=""http://schemas.microsoft.com/developer/msbuild/2003"">
  <PropertyGroup>
    <Configuration Condition="" '$(Configuration)' == '' "">Development</Configuration>
    <Platform Condition="" '$(Platform)' == '' "">AnyCPU</Platform>
    <ProductVersion>16.0.1000.6</ProductVersion>
    <SchemaVersion>9.0.1.0</SchemaVersion>
    <ProjectGuid>" + guid + @"</ProjectGuid>
    <OutputPath>bin\</OutputPath>
    <Name>EIlacSSIS</Name>
  </PropertyGroup>
  <ItemGroup>
    <ProjectItem Include=""01_ExecuteSQL_DimTarih.dtsx"" />
    <ProjectItem Include=""02_DataFlow_DimIlac.dtsx"" />
    <ProjectItem Include=""03_Sequence_FactTalep.dtsx"" />
    <ProjectItem Include=""04_ForeachLoop_CsvDoz.dtsx"" />
    <ProjectItem Include=""05_Master_Sequence.dtsx"" />
  </ItemGroup>
</Project>
";
        File.WriteAllText(Path.Combine(hedef, "EIlacSSIS.dtproj"), dtproj, new UTF8Encoding(false));
        Console.WriteLine("  EIlacSSIS.dtproj");
    }
}
