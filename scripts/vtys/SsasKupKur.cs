// e-İlaç VTYS: çok boyutlu SSAS küpü (5 boyut, 9 ölçü + hesaplanan ölçüler) kurar ve işler.
using System;
using System.Data;
using System.Data.OleDb;
using System.IO;
using System.Text;
using System.Xml;
using System.Reflection;
using Microsoft.AnalysisServices;

internal static class SsasKupKur
{
    private static int Main(string[] args)
    {
        var ssas = args.Length > 0 ? args[0] : "localhost";
        var sql = args.Length > 1 ? args[1] : @"localhost\MSSQLSERVER01";
        var kok = args.Length > 2 ? args[2] : Directory.GetCurrentDirectory();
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

        HesaplananOlculer(cube);
        cube.Update(UpdateOptions.ExpandFull);
        Console.WriteLine("Küp işleniyor (MOLAP)...");
        db.Process(ProcessType.ProcessFull);
        Console.WriteLine("Ölçü sayısı=" + cube.MeasureGroups.Count + " grup, boyut=" + cube.Dimensions.Count);
        int olcu = 0;
        foreach (MeasureGroup mg in cube.MeasureGroups) olcu += mg.Measures.Count;
        Console.WriteLine("Toplam ölçü=" + olcu);
        var hesap = HesaplananSayisi(cube);
        Console.WriteLine("Hesaplanan ölçü=" + hesap);
        ProjeYaz(db, Path.Combine(kok, "ssas", "EIlacOLAP"));
        sunucu.Disconnect();
        return olcu >= 5 && db.Dimensions.Count >= 5 && hesap >= 3 ? 0 : 3;
    }

    private static void HesaplananOlculer(Cube cube)
    {
        var script = cube.MdxScripts.Count > 0 ? cube.MdxScripts[0] : cube.MdxScripts.Add("MdxScript", "MdxScript");
        var cmd = new Microsoft.AnalysisServices.Command();
        cmd.Text = @"
CALCULATE;
CREATE MEMBER CURRENTCUBE.[Measures].[UyumOrani] AS
 IIF([Measures].[PlanlananDoz] = 0, NULL, [Measures].[ZamanindaAlinan] / [Measures].[PlanlananDoz]),
 FORMAT_STRING = 'Percent', VISIBLE = 1, ASSOCIATED_MEASURE_GROUP = 'DozUyum';
CREATE MEMBER CURRENTCUBE.[Measures].[GecikmeOrtalamasi] AS
 IIF([Measures].[PlanlananDoz] = 0, NULL, [Measures].[ToplamGecikmeDk] / [Measures].[PlanlananDoz]),
 FORMAT_STRING = '#,##0.00', VISIBLE = 1, ASSOCIATED_MEASURE_GROUP = 'DozUyum';
CREATE MEMBER CURRENTCUBE.[Measures].[KritikOlcumOrani] AS
 IIF([Measures].[OlcumSayisi] = 0, NULL, [Measures].[KritikSayisi] / [Measures].[OlcumSayisi]),
 FORMAT_STRING = 'Percent', VISIBLE = 1, ASSOCIATED_MEASURE_GROUP = 'VitalOlcum';
CREATE MEMBER CURRENTCUBE.[Measures].[KarsilanmamaOrani] AS
 IIF([Measures].[TalepSayisi] = 0, NULL, [Measures].[KarsilanmayanSayisi] / [Measures].[TalepSayisi]),
 FORMAT_STRING = 'Percent', VISIBLE = 1, ASSOCIATED_MEASURE_GROUP = 'IlacTalep';
";
        script.Commands.Add(cmd);
    }

    private static int HesaplananSayisi(Cube cube)
    {
        int n = 0;
        foreach (MdxScript script in cube.MdxScripts)
            foreach (Microsoft.AnalysisServices.Command cmd in script.Commands)
            {
                var t = cmd.Text ?? "";
                if (t.Contains("[Measures].[UyumOrani]")) n++;
                if (t.Contains("[Measures].[GecikmeOrtalamasi]")) n++;
                if (t.Contains("[Measures].[KritikOlcumOrani]")) n++;
                if (t.Contains("[Measures].[KarsilanmamaOrani]")) n++;
            }
        return n;
    }

    private static void ProjeYaz(Database db, string klasor)
    {
        Directory.CreateDirectory(klasor);
        XmlYaz(db, Path.Combine(klasor, "EIlacOLAP.database"));
        foreach (DataSource ds in db.DataSources)
            XmlYaz(ds, Path.Combine(klasor, ds.ID + ".ds"));
        foreach (DataSourceView dsv in db.DataSourceViews)
            XmlYaz(dsv, Path.Combine(klasor, dsv.ID + ".dsv"));
        foreach (Dimension dim in db.Dimensions)
            XmlYaz(dim, Path.Combine(klasor, dim.ID + ".dim"));
        foreach (Cube cube in db.Cubes)
            XmlYaz(cube, Path.Combine(klasor, cube.ID + ".cube"));

        var items = new StringBuilder();
        items.AppendLine("    <ProjectItem Include=\"EIlacOLAP.database\"><Name>EIlacOLAP</Name></ProjectItem>");
        foreach (DataSource ds in db.DataSources)
            items.AppendLine("    <ProjectItem Include=\"" + ds.ID + ".ds\"><Name>" + ds.Name + "</Name></ProjectItem>");
        foreach (DataSourceView dsv in db.DataSourceViews)
            items.AppendLine("    <ProjectItem Include=\"" + dsv.ID + ".dsv\"><Name>" + dsv.Name + "</Name></ProjectItem>");
        foreach (Dimension dim in db.Dimensions)
            items.AppendLine("    <ProjectItem Include=\"" + dim.ID + ".dim\"><Name>" + dim.Name + "</Name></ProjectItem>");
        foreach (Cube cube in db.Cubes)
            items.AppendLine("    <ProjectItem Include=\"" + cube.ID + ".cube\"><Name>" + cube.Name + "</Name></ProjectItem>");

        var dwproj = @"<?xml version=""1.0"" encoding=""utf-8""?>
<Project xmlns=""http://schemas.microsoft.com/developer/msbuild/2003"" DefaultTargets=""Build"">
  <PropertyGroup>
    <Configuration Condition="" '$(Configuration)' == '' "">Development</Configuration>
    <Platform Condition="" '$(Platform)' == '' "">AnyCPU</Platform>
    <SchemaVersion>2.0</SchemaVersion>
    <ProjectGuid>{9F2B1D3C-5E88-4B22-8D4F-E11AC5515002}</ProjectGuid>
    <OutputType>Exe</OutputType>
    <RootNamespace>EIlacOLAP</RootNamespace>
    <AssemblyName>EIlacOLAP</AssemblyName>
    <EnableUnmanagedDebugging>false</EnableUnmanagedDebugging>
    <OutputPath>bin\</OutputPath>
  </PropertyGroup>
  <PropertyGroup Condition="" '$(Configuration)|$(Platform)' == 'Development|AnyCPU' "">
    <OutputPath>bin\</OutputPath>
    <DeploymentServer>localhost</DeploymentServer>
    <DeploymentDatabase>EIlacOLAP</DeploymentDatabase>
  </PropertyGroup>
  <ItemGroup>
" + items + @"  </ItemGroup>
</Project>
";
        File.WriteAllText(Path.Combine(klasor, "EIlacOLAP.dwproj"), dwproj, new UTF8Encoding(false));

        var sln = @"Microsoft Visual Studio Solution File, Format Version 12.00
# Visual Studio Version 17
Project(""{F089135E-8BFE-4C43-9C14-A476BDB9CBCB}"") = ""EIlacOLAP"", ""EIlacOLAP\EIlacOLAP.dwproj"", ""{9F2B1D3C-5E88-4B22-8D4F-E11AC5515002}""
EndProject
Global
	GlobalSection(SolutionConfigurationPlatforms) = preSolution
		Development|AnyCPU = Development|AnyCPU
	EndGlobalSection
	GlobalSection(ProjectConfigurationPlatforms) = postSolution
		{9F2B1D3C-5E88-4B22-8D4F-E11AC5515002}.Development|AnyCPU.ActiveCfg = Development|AnyCPU
		{9F2B1D3C-5E88-4B22-8D4F-E11AC5515002}.Development|AnyCPU.Build.0 = Development|AnyCPU
	EndGlobalSection
EndGlobal
";
        File.WriteAllText(Path.Combine(Directory.GetParent(klasor).FullName, "EIlacOLAP.sln"), sln, new UTF8Encoding(false));
        Console.WriteLine("SSAS Visual Studio projesi yazıldı: " + klasor);
    }

    private static void XmlYaz(MajorObject obj, string yol)
    {
        var ayar = new XmlWriterSettings { Indent = true, Encoding = new UTF8Encoding(false), OmitXmlDeclaration = false };
        var sw = new StringWriter();
        var ok = false;
        using (var xw = XmlWriter.Create(sw, ayar))
            ok = DesignXmlYaz(obj, xw);
        if (ok && sw.ToString().Length > 0)
        {
            File.WriteAllText(yol, sw.ToString(), new UTF8Encoding(false));
            return;
        }
        sw = new StringWriter();
        using (var xw = XmlWriter.Create(sw, new XmlWriterSettings { Indent = true, ConformanceLevel = ConformanceLevel.Fragment }))
        {
            var scripter = new Scripter();
            scripter.ScriptCreate(new MajorObject[] { obj }, xw, false);
        }
        File.WriteAllText(yol, sw.ToString(), new UTF8Encoding(false));
    }

    private static bool DesignXmlYaz(MajorObject obj, XmlWriter xw)
    {
        try
        {
            var asm = typeof(Server).Assembly;
            var tip = asm.GetType("Microsoft.AnalysisServices.DesignXmlWriter", false)
                ?? typeof(Database).Assembly.GetType("Microsoft.AnalysisServices.DesignXmlWriter", false);
            if (tip == null) return false;
            var optTip = tip.Assembly.GetType("Microsoft.AnalysisServices.DesignXmlSerializerOptions", false);
            object opt = optTip != null ? Enum.ToObject(optTip, 0) : 0;
            var ctor = tip.GetConstructors(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic)[0];
            var writer = ctor.Invoke(new object[] { null, opt, null });
            var yaz = tip.GetMethod("SerializeComponent", BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic);
            yaz.Invoke(writer, new object[] { xw, obj.GetType(), obj });
            return true;
        }
        catch
        {
            return false;
        }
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
