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
    public void Forval_PekarBaraPaFastaAmnen()
    {
        foreach (var kortnamn in new[] { "Polisen", "Krisinformation", "SMHI", "Trafikverket",
                     "Folkhälsomyndigheten", "Läkemedelsverket", "Livsmedelsverket", "Kemikalieinspektionen" })
            Assert.Contains(Amnen.Effektivt(null, kortnamn), Amnen.Alla);
        Assert.Contains(Amnen.Standard, Amnen.Alla);
        Assert.Equal(8, Amnen.Alla.Length);
    }

    [Fact]
    public async Task GetSources_GerEffektivtAmne()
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
    public void GetAmnen_GerDenFastaListanIOrdning()
    {
        var ok = Assert.IsType<OkObjectResult>(NewController(TestDb.Create()).GetAmnen());
        Assert.Equal(Amnen.Alla, Assert.IsType<string[]>(ok.Value));
    }

    [Fact]
    public async Task Patch_GiltigtAmne_SparasOchLoggas()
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
    public async Task Patch_OgiltigtAmne_NekasOchAndrarInget()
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
    public async Task Patch_UtanAmne_LamnarAmnetOrort()
    {
        using var db = TestDb.Create();
        var src = AddSource(db, "Polisen", "Kommun och region");

        await NewController(db).UpdateSource(src.Id, new UpdateSourceRequest("Nytt", null, null, null, null, null));

        Assert.Equal("Kommun och region", (await db.Sources.AsNoTracking().SingleAsync()).Amne);
    }

    [Fact]
    public async Task Create_OgiltigtAmne_Nekas()
    {
        using var db = TestDb.Create();

        var resultat = await NewController(db).CreateSource(
            new CreateSourceRequest("X", "X", "https://x.se", null, null, SourceType.RSS, "Fel"));

        Assert.IsType<BadRequestObjectResult>(resultat);
        Assert.Empty(db.Sources);
    }
}
