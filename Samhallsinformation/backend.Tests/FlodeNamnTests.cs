namespace Samhallsinformation.Tests;

using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using NSubstitute;
using Samhallsinformation.Application.Aktivitetslogg;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Samhallsinformation.Ingestors;
using Samhallsinformation.Models;
using Xunit;

/// <summary>
/// Flödesnamn och exempeltext per källa (beslut 2026-12-09, Scenarier.md 3c):
/// fasta texter som admin skriver i Källhantering och som visas när en grupp
/// delas upp i flöden.
/// </summary>
public class FlodeNamnTests
{
    private static SourcesController NewController(AppDbContext db) =>
        new(db, Array.Empty<IIngestor>(), Substitute.For<IHttpClientFactory>(),
            new AktivitetsloggService(db, Substitute.For<IHttpContextAccessor>()));

    private static async Task<Source> NewSource(AppDbContext db, string name, string shortName = "Polisen")
    {
        var source = new Source { Name = name, ShortName = shortName, BaseUrl = "https://example.se", IsActive = true, IsPublished = true };
        db.Sources.Add(source);
        await db.SaveChangesAsync();
        return source;
    }

    private static async Task<List<PublicSourceDto>> PublicSources(AppDbContext db)
    {
        var ok = Assert.IsType<OkObjectResult>(await NewController(db).GetSources());
        return Assert.IsAssignableFrom<IEnumerable<PublicSourceDto>>(ok.Value).ToList();
    }

    [Theory]
    [InlineData("Polisen", "Polisen", "Händelser")]
    [InlineData("Polisen Nyheter", "Polisen", "Nyheter")]
    [InlineData("polisen efterlysningar", "Polisen", "efterlysningar")]
    [InlineData("Krisinformation", "Krisinformation", "Händelser")]
    [InlineData("Vägverket", "Trafikverket", "Händelser")]
    public void Namn_UtanValtNamn_HarledsFranKallansNamn(string namn, string kortnamn, string forvantat)
    {
        Assert.Equal(forvantat, Floden.Namn(new Source { Name = namn, ShortName = kortnamn }));
    }

    [Fact]
    public void Namn_ValtNamn_Vinner()
    {
        Assert.Equal("Brott och olyckor",
            Floden.Namn(new Source { Name = "Polisen", ShortName = "Polisen", FlodeNamn = "Brott och olyckor" }));
    }

    [Fact]
    public async Task GetSources_VisarFlodesnamnOchExempeltext()
    {
        using var db = TestDb.Create();
        var h = await NewSource(db, "Polisen");
        h.FlodeExempel = "Inbrott, Stockholm";
        await db.SaveChangesAsync();
        var n = await NewSource(db, "Polisen Nyheter");

        var lista = await PublicSources(db);

        var hDto = lista.Single(s => s.Id == h.Id);
        Assert.Equal("Händelser", hDto.FlodeNamn);
        Assert.Equal("Inbrott, Stockholm", hDto.FlodeExempel);
        var nDto = lista.Single(s => s.Id == n.Id);
        Assert.Equal("Nyheter", nDto.FlodeNamn);
        Assert.Null(nDto.FlodeExempel);
    }

    [Fact]
    public async Task UpdateSource_SattNamnOchExempel_SparasTrimmat()
    {
        using var db = TestDb.Create();
        var n = await NewSource(db, "Polisen Nyheter");

        var svar = await NewController(db).UpdateSource(n.Id,
            new UpdateSourceRequest(null, null, null, null, null, null,
                FlodeNamn: "  Nyheter från Polisen ", FlodeExempel: " Fler nykterhetskontroller i trafiken "));

        Assert.IsType<OkObjectResult>(svar);
        Assert.Equal("Nyheter från Polisen", n.FlodeNamn);
        Assert.Equal("Fler nykterhetskontroller i trafiken", n.FlodeExempel);
    }

    [Fact]
    public async Task UpdateSource_TomSträng_TarBortValtNamnOchExempel()
    {
        using var db = TestDb.Create();
        var n = await NewSource(db, "Polisen Nyheter");
        n.FlodeNamn = "Nyheter från Polisen";
        n.FlodeExempel = "Exempel";
        await db.SaveChangesAsync();

        await NewController(db).UpdateSource(n.Id,
            new UpdateSourceRequest(null, null, null, null, null, null, FlodeNamn: "", FlodeExempel: " "));

        Assert.Null(n.FlodeNamn);
        Assert.Null(n.FlodeExempel);
        Assert.Equal("Nyheter", Floden.Namn(n));
    }

    [Fact]
    public async Task UpdateSource_FaltenUtelamnade_RorInteNamnEllerExempel()
    {
        using var db = TestDb.Create();
        var n = await NewSource(db, "Polisen Nyheter");
        n.FlodeNamn = "Nyheter från Polisen";
        n.FlodeExempel = "Exempel";
        await db.SaveChangesAsync();

        await NewController(db).UpdateSource(n.Id,
            new UpdateSourceRequest("Polisen Nyheter", null, null, null, null, null));

        Assert.Equal("Nyheter från Polisen", n.FlodeNamn);
        Assert.Equal("Exempel", n.FlodeExempel);
    }

    [Fact]
    public async Task UpdateSource_ForLangtExempel_Ger400OchSparasInte()
    {
        using var db = TestDb.Create();
        var n = await NewSource(db, "Polisen Nyheter");

        var svar = await NewController(db).UpdateSource(n.Id,
            new UpdateSourceRequest(null, null, null, null, null, null,
                FlodeExempel: new string('x', Floden.MaxExempel + 1)));

        Assert.IsType<BadRequestObjectResult>(svar);
        Assert.Null(n.FlodeExempel);
    }

    [Fact]
    public async Task UpdateSource_ForLangtNamn_Ger400()
    {
        using var db = TestDb.Create();
        var n = await NewSource(db, "Polisen Nyheter");

        var svar = await NewController(db).UpdateSource(n.Id,
            new UpdateSourceRequest(null, null, null, null, null, null,
                FlodeNamn: new string('x', Floden.MaxNamn + 1)));

        Assert.IsType<BadRequestObjectResult>(svar);
    }
}
