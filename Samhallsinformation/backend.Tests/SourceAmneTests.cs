namespace Samhallsinformation.Tests;

using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using Samhallsinformation.Application.Aktivitetslogg;
using Samhallsinformation.Controllers;
using Samhallsinformation.Ingestors;
using Samhallsinformation.Models;
using Xunit;

/// <summary>
/// Ämne på källor: ett fast ämne per källa, valt i Källhantering. Utan val
/// gäller ett förval efter kortnamn (källorna som fanns när ämnen infördes),
/// annars Myndighetsnyheter.
/// </summary>
public class SourceAmneTests
{
    private static SourcesController NewController(Data.AppDbContext db)
    {
        var log = new AktivitetsloggService(db, Substitute.For<IHttpContextAccessor>());
        return new SourcesController(db, Array.Empty<IIngestor>(), Substitute.For<IHttpClientFactory>(), log);
    }

    private static Source AddSource(Data.AppDbContext db, string kortnamn, string? amne = null)
    {
        var s = new Source
        {
            Name = kortnamn,
            ShortName = kortnamn,
            BaseUrl = "https://rss.test",
            Type = SourceType.RSS,
            IsActive = true,
            IsPublished = true,
            Amne = amne,
        };
        db.Sources.Add(s);
        db.SaveChanges();
        return s;
    }

    private static List<JsonElement> Lista(IActionResult resultat)
    {
        var ok = Assert.IsType<OkObjectResult>(resultat);
        return JsonSerializer.Deserialize<List<JsonElement>>(JsonSerializer.Serialize(ok.Value))!;
    }

    [Theory]
    [InlineData("Kommun och region", "Polisen", "Kommun och region")]
    [InlineData(null, "Polisen", "Polis och rätt")]
    [InlineData(null, "smhi", "Väder och natur")]
    [InlineData("  ", "Krisinformation", "Kris och beredskap")]
    [InlineData(null, "Okänd källa", "Myndighetsnyheter")]
    [InlineData(null, null, "Myndighetsnyheter")]
    public void Effektivt_ValtAmneVinner_AnnarsForvalEllerStandard(string? amne, string? kortnamn, string forvantat)
    {
        Assert.Equal(forvantat, Amnen.Effektivt(amne, kortnamn));
    }

    [Fact]
    public void Effektivt_Forval_PekarBaraPaFastaAmnen()
    {
        foreach (var kortnamn in new[] { "Polisen", "Krisinformation", "SMHI", "Trafikverket",
                     "Folkhälsomyndigheten", "Läkemedelsverket", "Livsmedelsverket", "Kemikalieinspektionen", "KEMI" })
            Assert.Contains(Amnen.Effektivt(null, kortnamn), Amnen.Alla);
        Assert.Contains(Amnen.Standard, Amnen.Alla);
        Assert.Equal(8, Amnen.Alla.Count);
    }

    [Fact]
    public async Task GetSources_MedOchUtanValtAmne_GerEffektivtAmne()
    {
        using var db = TestDb.Create();
        AddSource(db, "Polisen");
        AddSource(db, "Ny källa");
        AddSource(db, "SMHI", "Kris och beredskap");

        var lista = Lista(await NewController(db).GetSources());

        var amnen = lista.ToDictionary(e => e.GetProperty("ShortName").GetString()!, e => e.GetProperty("Amne").GetString());
        Assert.Equal("Polis och rätt", amnen["Polisen"]);
        Assert.Equal("Myndighetsnyheter", amnen["Ny källa"]);
        Assert.Equal("Kris och beredskap", amnen["SMHI"]);
    }

    [Fact]
    public void GetAmnen_Anrop_GerDenFastaListanIOrdning()
    {
        var ok = Assert.IsType<OkObjectResult>(NewController(TestDb.Create()).GetAmnen());
        Assert.Equal(Amnen.Alla, Assert.IsAssignableFrom<IReadOnlyList<string>>(ok.Value));
    }

    [Fact]
    public async Task UpdateSource_GiltigtAmne_SparasOchLoggas()
    {
        using var db = TestDb.Create();
        var src = AddSource(db, "Polisen");

        var resultat = await NewController(db).UpdateSource(src.Id,
            new UpdateSourceRequest(null, null, null, null, null, null, "Kommun och region"));

        Assert.IsType<OkObjectResult>(resultat);
        Assert.Equal("Kommun och region", (await db.Sources.AsNoTracking().SingleAsync()).Amne);
        var logg = await db.AdminActivityLogs.SingleAsync();
        Assert.Contains("Ämne: Polis och rätt → Kommun och region", logg.Detalj);
    }

    [Fact]
    public async Task UpdateSource_Amne_GallerAllaKallorMedSammaKortnamn()
    {
        using var db = TestDb.Create();
        var polisen = AddSource(db, "Polisen");
        var efterlysningar = AddSource(db, "Polisen");
        var smhi = AddSource(db, "SMHI");

        await NewController(db).UpdateSource(polisen.Id,
            new UpdateSourceRequest(null, null, null, null, null, null, "Kommun och region"));

        var rader = await db.Sources.AsNoTracking().ToDictionaryAsync(s => s.Id, s => s.Amne);
        Assert.Equal("Kommun och region", rader[polisen.Id]);
        Assert.Equal("Kommun och region", rader[efterlysningar.Id]);
        Assert.Null(rader[smhi.Id]);
    }

    [Fact]
    public async Task UpdateSource_SammaSomForval_SparasMenLoggasInte()
    {
        using var db = TestDb.Create();
        var src = AddSource(db, "Polisen");

        await NewController(db).UpdateSource(src.Id,
            new UpdateSourceRequest(null, null, null, null, null, null, "Polis och rätt"));

        Assert.Equal("Polis och rätt", (await db.Sources.AsNoTracking().SingleAsync()).Amne);
        Assert.Empty(db.AdminActivityLogs);
    }

    [Fact]
    public async Task UpdateSource_NyttKortnamnOchAmne_LoggarAmnetSomVisadesFore()
    {
        using var db = TestDb.Create();
        var src = AddSource(db, "Polisen");

        await NewController(db).UpdateSource(src.Id,
            new UpdateSourceRequest(null, "Polis", null, null, null, null, "Kommun och region"));

        var logg = await db.AdminActivityLogs.SingleAsync();
        Assert.Contains("Ämne: Polis och rätt → Kommun och region", logg.Detalj);
    }

    [Fact]
    public async Task UpdateSource_NyttKortnamnUtanAmne_BehallerAmnetSomVisades()
    {
        using var db = TestDb.Create();
        var src = AddSource(db, "Krisinformation");

        await NewController(db).UpdateSource(src.Id,
            new UpdateSourceRequest(null, "Krisinfo", null, null, null, null));

        var sparad = await db.Sources.AsNoTracking().SingleAsync();
        Assert.Equal("Krisinfo", sparad.ShortName);
        Assert.Equal("Kris och beredskap", Amnen.Effektivt(sparad.Amne, sparad.ShortName));
    }

    [Fact]
    public async Task CreateSource_SammaKortnamnUtanAmne_ArverGruppensAmne()
    {
        using var db = TestDb.Create();
        AddSource(db, "Polisen", "Kris och beredskap");

        var c = NewController(db);
        await c.CreateSource(
            new CreateSourceRequest("Polisen Nattflöde", "Polisen", "https://x.se", null, null, SourceType.RSS));
        foreach (var s in db.Sources) s.IsPublished = true;
        await db.SaveChangesAsync();

        var lista = Lista(await c.GetSources());
        Assert.Equal(2, lista.Count);
        Assert.All(lista, e => Assert.Equal("Kris och beredskap", e.GetProperty("Amne").GetString()));
    }

    [Fact]
    public async Task CreateSource_SammaKortnamnMedAmne_GruppenFoljerMedOchLoggas()
    {
        using var db = TestDb.Create();
        AddSource(db, "Polisen");

        await NewController(db).CreateSource(
            new CreateSourceRequest("Polisen Nattflöde", "Polisen", "https://x.se", null, null, SourceType.RSS, "Kommun och region"));

        Assert.All(await db.Sources.AsNoTracking().ToListAsync(), s => Assert.Equal("Kommun och region", s.Amne));
        Assert.Contains("(även Polisen)", (await db.AdminActivityLogs.SingleAsync()).Detalj);
    }

    [Fact]
    public async Task UpdateSource_KortnamnTillBefintligGrupp_TarGruppensAmne()
    {
        using var db = TestDb.Create();
        AddSource(db, "Krisinformation");
        var msb = AddSource(db, "MSB", "Myndighetsnyheter");

        await NewController(db).UpdateSource(msb.Id,
            new UpdateSourceRequest(null, "Krisinformation", null, null, null, null));

        var sparad = await db.Sources.AsNoTracking().SingleAsync(s => s.Id == msb.Id);
        Assert.Equal("Kris och beredskap", Amnen.Effektivt(sparad.Amne, sparad.ShortName));
        Assert.Contains("Ämne: Myndighetsnyheter → Kris och beredskap", (await db.AdminActivityLogs.SingleAsync()).Detalj);
    }

    [Fact]
    public async Task UpdateSource_SyskonMedAnnatAmne_RattasOchLoggas()
    {
        using var db = TestDb.Create();
        var polisen = AddSource(db, "Polisen");
        var syskon = AddSource(db, "Polisen", "Kris och beredskap");
        syskon.Name = "Polisen Efterlysningar";
        db.SaveChanges();

        await NewController(db).UpdateSource(polisen.Id,
            new UpdateSourceRequest(null, null, null, null, null, null, "Polis och rätt"));

        Assert.Equal("Polis och rätt", (await db.Sources.AsNoTracking().SingleAsync(s => s.Id == syskon.Id)).Amne);
        Assert.Contains("(även Polisen Efterlysningar, som visade ", (await db.AdminActivityLogs.SingleAsync()).Detalj);
    }

    [Fact]
    public async Task GetSources_GruppDarSenareKallaBarAmnet_AllaVisarGruppensAmne()
    {
        using var db = TestDb.Create();
        // Som när bootstrappern döper om KEMI: gruppen har ett valt ämne på en
        // källa och inget på den andra.
        AddSource(db, "Kemikalieinspektionen");
        AddSource(db, "Kemikalieinspektionen", "Kris och beredskap");

        var lista = Lista(await NewController(db).GetSources());

        Assert.All(lista, e => Assert.Equal("Kris och beredskap", e.GetProperty("Amne").GetString()));
    }

    [Fact]
    public async Task UpdateSource_KallaLamnarGruppen_KvarvarandeBehallerAmnet()
    {
        using var db = TestDb.Create();
        var a = AddSource(db, "Foo", "Kris och beredskap");
        var b = AddSource(db, "Foo");

        await NewController(db).UpdateSource(a.Id, new UpdateSourceRequest(null, "Foo2", null, null, null, null));

        Assert.Equal("Kris och beredskap", (await db.Sources.AsNoTracking().SingleAsync(s => s.Id == b.Id)).Amne);
        Assert.Equal("Kris och beredskap", (await db.Sources.AsNoTracking().SingleAsync(s => s.Id == a.Id)).Amne);
    }

    [Fact]
    public async Task DeleteSource_KallanSomBarAmnet_KvarvarandeBehallerDet()
    {
        using var db = TestDb.Create();
        var a = AddSource(db, "Foo", "Kris och beredskap");
        var b = AddSource(db, "Foo");

        Assert.IsType<NoContentResult>(await NewController(db).DeleteSource(a.Id));

        Assert.Equal("Kris och beredskap", (await db.Sources.AsNoTracking().SingleAsync(s => s.Id == b.Id)).Amne);
    }

    [Fact]
    public async Task UpdateSource_NyttKortnamnOchAmne_LoggarNyaGruppensKallor()
    {
        using var db = TestDb.Create();
        var s = AddSource(db, "SMHI");
        var b = AddSource(db, "Polisen");
        b.Name = "Polisen B";
        db.SaveChanges();

        await NewController(db).UpdateSource(s.Id,
            new UpdateSourceRequest(null, "Polisen", null, null, null, null, "Väder och natur"));

        Assert.Equal("Väder och natur", (await db.Sources.AsNoTracking().SingleAsync(x => x.Id == b.Id)).Amne);
        Assert.Contains("(även Polisen B, som visade Polis och rätt)", (await db.AdminActivityLogs.SingleAsync()).Detalj);
    }

    [Fact]
    public async Task CreateSource_SammaKortnamnUtanAmne_SparasPaAllaIGruppen()
    {
        using var db = TestDb.Create();
        AddSource(db, "Polisen");

        await NewController(db).CreateSource(
            new CreateSourceRequest("Polisen Nattflöde", "Polisen", "https://x.se", null, null, SourceType.RSS));

        Assert.All(await db.Sources.AsNoTracking().ToListAsync(), s => Assert.Equal("Polis och rätt", s.Amne));
    }

    [Fact]
    public async Task DeleteSource_GruppMedOlikaSparadeAmnen_KvarvarandeVisarSammaSomFore()
    {
        using var db = TestDb.Create();
        // Som efter KEMI-bytet vid start: två sparade ämnen i samma grupp.
        var a = AddSource(db, "Kemikalieinspektionen", "Livsmedel och produkter");
        var b = AddSource(db, "Kemikalieinspektionen", "Kris och beredskap");

        await NewController(db).DeleteSource(a.Id);

        Assert.Equal("Livsmedel och produkter", (await db.Sources.AsNoTracking().SingleAsync(s => s.Id == b.Id)).Amne);
    }

    [Fact]
    public async Task UpdateSource_KallaLamnarGruppMedOlikaAmnen_KvarvarandeVisarSammaSomFore()
    {
        using var db = TestDb.Create();
        var a = AddSource(db, "Kemikalieinspektionen", "Livsmedel och produkter");
        var b = AddSource(db, "Kemikalieinspektionen", "Kris och beredskap");

        await NewController(db).UpdateSource(a.Id, new UpdateSourceRequest(null, "KEMI2", null, null, null, null));

        Assert.Equal("Livsmedel och produkter", (await db.Sources.AsNoTracking().SingleAsync(s => s.Id == b.Id)).Amne);
    }

    [Fact]
    public async Task GetAdminAmnen_AllaKallor_GerAmnePerId()
    {
        using var db = TestDb.Create();
        var a = AddSource(db, "Polisen");
        var b = AddSource(db, "Okänd");
        b.IsPublished = false;
        db.SaveChanges();

        var ok = Assert.IsType<OkObjectResult>(await NewController(db).GetAdminAmnen());
        var karta = Assert.IsType<Dictionary<int, string>>(ok.Value);
        Assert.Equal("Polis och rätt", karta[a.Id]);
        Assert.Equal("Myndighetsnyheter", karta[b.Id]);
    }

    [Fact]
    public async Task UpdateSource_OgiltigtAmne_NekasOchAndrarInget()
    {
        using var db = TestDb.Create();
        var src = AddSource(db, "Polisen");

        var resultat = await NewController(db).UpdateSource(src.Id,
            new UpdateSourceRequest("Nytt namn", null, null, null, null, null, "Påhittat ämne"));

        Assert.IsType<BadRequestObjectResult>(resultat);
        var sparad = await db.Sources.AsNoTracking().SingleAsync();
        Assert.Null(sparad.Amne);
        Assert.Equal("Polisen", sparad.Name);
    }

    [Fact]
    public async Task UpdateSource_UtanAmne_LamnarAmnetOrort()
    {
        using var db = TestDb.Create();
        var src = AddSource(db, "Polisen", "Kommun och region");

        await NewController(db).UpdateSource(src.Id, new UpdateSourceRequest("Nytt", null, null, null, null, null));

        Assert.Equal("Kommun och region", (await db.Sources.AsNoTracking().SingleAsync()).Amne);
    }

    [Fact]
    public async Task CreateSource_OgiltigtAmne_Nekas()
    {
        using var db = TestDb.Create();

        var resultat = await NewController(db).CreateSource(
            new CreateSourceRequest("X", "X", "https://x.se", null, null, SourceType.RSS, "Fel"));

        Assert.IsType<BadRequestObjectResult>(resultat);
        Assert.Empty(db.Sources);
    }
}
