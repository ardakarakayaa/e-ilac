// e-İlaç VTYS: çok boyutlu SSAS küpü (5 boyut, 8 ölçü) kurar ve işler.
using System;
using System.Data;
using System.Data.OleDb;
using Microsoft.AnalysisServices;

internal static class SsasKupKur
{
    private static int Main(string[] args)
    {
        var ssas = args.Length > 0 ? args[0] : "localhost";
        var sql = args.Length > 1 ? args[1] : @"localhost\MSSQLSERVER01";
        var dbAd = "EIlacOLAP";

        var sunucu = new Server();
        sunucu.Connect(ssas);
        Console.WriteLine("SSAS ServerMode=" + sunucu.ServerMode + " Edition=" + sunucu.Edition);
        if (sunucu.ServerMode != ServerMode.Multidimensional)
        {
            Console.Error.WriteLine("SSAS çok boyutlu kipte değil (şu an " + sunucu.ServerMode + "). DeploymentMode=0 gerekir.");
            sunucu.Disconnect();
            return 2;
        }

        if (sunucu.Databases.ContainsName(dbAd))
            sunucu.Databases[dbAd].Drop();

        var db = sunucu.Databases.Add(dbAd);
        db.Update();

        var ds = db.DataSources.Add("EIlacDW", "EIlacDW");
        ds.ConnectionString = "Provider=MSOLEDBSQL;Data Source=" + sql + ";Initial Catalog=EIlacDB;Integrated Security=SSPI;TrustServerCertificate=True;";
        ds.ImpersonationInfo = new ImpersonationInfo(ImpersonationMode.ImpersonateServiceAccount);
        ds.Update();

        var dsv = db.DataSourceViews.Add("EIlacDSV", "EIlacDSV");
        dsv.DataSourceID = ds.ID;
        dsv.Schema = SemaYukle(sql);
        dsv.Update();

        Boyut(db, dsv, "DimTarih", "TarihKey", new[] { "Tarih", "Yil", "Ceyrek", "Ay", "AyAdi", "Gun" });
        Boyut(db, dsv, "DimHasta", "HastaKey", new[] { "YasGrubu", "Cinsiyet", "OnayModu" });
        Boyut(db, dsv, "DimIlac", "IlacKey", new[] { "IlacAd", "EtkenMadde", "Form", "ReceteTuru" });
        Boyut(db, dsv, "DimBolge", "BolgeKey", new[] { "Il", "Ilce" });
        Boyut(db, dsv, "DimVital", "VitalKey", new[] { "Kod", "Ad", "Birim" });

        var cube = db.Cubes.Add("EIlac", "EIlac");
        cube.Source = new DataSourceViewBinding(dsv.ID);
        cube.StorageMode = StorageMode.Molap;
        foreach (Dimension d in db.Dimensions)
        {
            var cd = cube.Dimensions.Add(d.ID);
            cd.Name = d.Name;
        }

        Olgu(cube, dsv, "DozUyum", "FactDozUyum",
            new[] { "PlanlananDoz", "ZamanindaAlinan", "GecAlinan", "Kacirilan", "ToplamGecikmeDk" },
            new[] { "DimTarih", "DimHasta", "DimIlac" },
            new[] { "TarihKey", "HastaKey", "IlacKey" });
        Olgu(cube, dsv, "IlacTalep", "FactIlacTalep",
            new[] { "TalepSayisi", "KarsilanmayanSayisi" },
            new[] { "DimTarih", "DimIlac", "DimBolge" },
            new[] { "TarihKey", "IlacKey", "BolgeKey" });
        Olgu(cube, dsv, "VitalOlcum", "FactVitalOlcum",
            new[] { "OlcumSayisi", "KritikSayisi" },
            new[] { "DimTarih", "DimHasta", "DimVital" },
            new[] { "TarihKey", "HastaKey", "VitalKey" });

        cube.Update(UpdateOptions.ExpandFull);
        Console.WriteLine("Küp işleniyor (MOLAP)...");
        db.Process(ProcessType.ProcessFull);
        Console.WriteLine("Ölçü sayısı=" + cube.MeasureGroups.Count + " grup, boyut=" + cube.Dimensions.Count);
        int olcu = 0;
        foreach (MeasureGroup mg in cube.MeasureGroups) olcu += mg.Measures.Count;
        Console.WriteLine("Toplam ölçü=" + olcu);
        sunucu.Disconnect();
        return olcu >= 5 && db.Dimensions.Count >= 5 ? 0 : 3;
    }

    private static DataSet SemaYukle(string sql)
    {
        var ds = new DataSet("EIlacDSV");
        var cs = "Provider=MSOLEDBSQL;Data Source=" + sql + ";Initial Catalog=EIlacDB;Integrated Security=SSPI;TrustServerCertificate=True;";
        using (var cn = new OleDbConnection(cs))
        {
            cn.Open();
            foreach (var tablo in new[] {
                "DimTarih", "DimHasta", "DimIlac", "DimBolge", "DimVital",
                "FactDozUyum", "FactIlacTalep", "FactVitalOlcum" })
            {
                var da = new OleDbDataAdapter("SELECT *, CAST(" + Anahtar(tablo) + " AS NVARCHAR(30)) AS AnahtarAd FROM dw." + tablo, cn);
                da.FillSchema(ds, SchemaType.Mapped, tablo);
                da.Fill(ds, tablo);
                ds.Tables[tablo].ExtendedProperties["TableType"] = "View";
                ds.Tables[tablo].ExtendedProperties["QueryDefinition"] = Sorgu(tablo);
                if (tablo == "DimTarih")
                {
                    foreach (var kol in new[] { "AnahtarAd", "TarihAd", "YilAd", "CeyrekAd", "AyAd", "GunAd" })
                        if (!ds.Tables[tablo].Columns.Contains(kol))
                            ds.Tables[tablo].Columns.Add(kol, typeof(string));
                }
                else if (!ds.Tables[tablo].Columns.Contains("AnahtarAd"))
                    ds.Tables[tablo].Columns.Add("AnahtarAd", typeof(string));
            }
        }
        return ds;
    }

    private static void Boyut(Database db, DataSourceView dsv, string tablo, string anahtar, string[] oznitelikler)
    {
        var dim = db.Dimensions.Add(tablo, tablo);
        dim.Source = new DataSourceViewBinding(dsv.ID);
        dim.StorageMode = DimensionStorageMode.Molap;

        var key = dim.Attributes.Add(anahtar);
        key.Usage = AttributeUsage.Key;
        key.KeyColumns.Add(Kolon(tablo, anahtar, OleDbType.Integer));
        key.NameColumn = Kolon(tablo, "AnahtarAd", OleDbType.WChar);

        foreach (var a in oznitelikler)
        {
            var attr = dim.Attributes.Add(a);
            var tip = (a == "Yil" || a == "Ceyrek" || a == "Ay" || a == "Gun") ? OleDbType.Integer
                     : (a == "Tarih") ? OleDbType.Date
                     : OleDbType.WChar;
            attr.KeyColumns.Add(Kolon(tablo, a, tip));
            if (tip == OleDbType.WChar) attr.NameColumn = Kolon(tablo, a, tip);
            else attr.NameColumn = Kolon(tablo, a + "Ad", OleDbType.WChar);
            key.AttributeRelationships.Add(attr.ID);
        }
        dim.Update();
    }

    private static void Olgu(Cube cube, DataSourceView dsv, string grupAd, string tablo, string[] olculer, string[] boyutlar, string[] anahtarlar)
    {
        var mg = cube.MeasureGroups.Add(grupAd);
        mg.StorageMode = StorageMode.Molap;
        foreach (var o in olculer)
        {
            var m = mg.Measures.Add(o);
            m.AggregateFunction = AggregationFunction.Sum;
            m.Source = new DataItem(tablo, o, OleDbType.Integer);
        }
        for (int i = 0; i < boyutlar.Length; i++)
        {
            var cd = cube.Dimensions.GetByName(boyutlar[i]);
            var r = new RegularMeasureGroupDimension(cd.ID);
            var ga = r.Attributes.Add(cd.Dimension.KeyAttribute.ID);
            ga.Type = MeasureGroupAttributeType.Granularity;
            ga.KeyColumns.Add(Kolon(tablo, anahtarlar[i], OleDbType.Integer));
            mg.Dimensions.Add(r);
        }
        var part = mg.Partitions.Add(grupAd);
        part.StorageMode = StorageMode.Molap;
        part.Source = new DsvTableBinding(dsv.ID, tablo);
    }

    private static DataItem Kolon(string tablo, string kolon, OleDbType tip)
    {
        var item = new DataItem(tablo, kolon, tip);
        if (tip == OleDbType.WChar) item.DataSize = 255;
        return item;
    }

    private static string Sorgu(string tablo)
    {
        if (tablo == "DimTarih")
            return "SELECT *, CAST(TarihKey AS NVARCHAR(30)) AS AnahtarAd, CONVERT(NVARCHAR(10), Tarih, 23) AS TarihAd, CAST(Yil AS NVARCHAR(10)) AS YilAd, CAST(Ceyrek AS NVARCHAR(10)) AS CeyrekAd, CAST(Ay AS NVARCHAR(10)) AS AyAd, CAST(Gun AS NVARCHAR(10)) AS GunAd FROM dw.DimTarih";
        return "SELECT *, CAST(" + Anahtar(tablo) + " AS NVARCHAR(30)) AS AnahtarAd FROM dw." + tablo;
    }

    private static string Anahtar(string tablo)
    {
        if (tablo == "DimTarih") return "TarihKey";
        if (tablo == "DimHasta") return "HastaKey";
        if (tablo == "DimIlac") return "IlacKey";
        if (tablo == "DimBolge") return "BolgeKey";
        if (tablo == "DimVital") return "VitalKey";
        if (tablo == "FactDozUyum") return "TarihKey";
        if (tablo == "FactIlacTalep") return "TarihKey";
        return "TarihKey";
    }
}
