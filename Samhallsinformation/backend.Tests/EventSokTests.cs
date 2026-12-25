namespace Samhallsinformation.Tests;

using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using Samhallsinformation.Application.Events;
using Samhallsinformation.Application.Geografi;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Xunit;

// Sökrutan för besökare, GET /api/events?sokord=. Stora och små bokstäver prövas i
// EventSearchPostgresTests, eftersom SQLite inte beter sig som produktionen där.
public sealed class EventSokTests : IDisposable
{
    private readonly SqliteConnection _anslutning = new("DataSource=:memory:");
    private readonly AppDbContext _db;
    private int _nr;

    public EventSokTests()
    {
        _anslutning.Open();
        _db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_anslutning).Options);
        _db.Database.EnsureCreated();
        _db.Events.RemoveRange(_db.Events);
        _db.Sources.RemoveRange(_db.Sources);
        _db.SaveChanges();
        _db.Sources.AddRange(
            Källa(1, "Polisen"),
            Källa(PlatsMatchare.TrafikverketSourceId, "Trafikverket"),
            Källa(20, "Hemlig", publicerad: false));
        _db.SaveChanges();
    }

    public void Dispose()
    {
        _db.Dispose();
        _anslutning.Dispose();
    }

    [Theory]
    [InlineData("brand", 2)] // rubriken i en, texten i en
    [InlineData("Lund", 2)] // orten
    [InlineData("Polisen", 3)] // källan
    [InlineData("  polisen   lund ", 2)]
    [InlineData("polisen lund brand", 1)]
    [InlineData("brand snö", 0)]
    [InlineData("Hemlig", 0)]
    [InlineData("_", 0)]
    [InlineData("%", 1)]
    [InlineData(" ", 5)] // tomt är ingen sökning
    public async Task GetEvents_WithSearchWords_FindsEventsWithAllWords(string sokord, int antal)
    {
        Lägg(1, "Brand i lägenhet", "Släckt.", "Lund");
        Lägg(1, "Stöld", "En cykel.", "Lund");
        Lägg(1, "Larm", "En mindre brand.", "Malmö");
        Lägg(PlatsMatchare.TrafikverketSourceId, "Vägarbete", "Hela veckan.", "Skåne");
        Lägg(PlatsMatchare.TrafikverketSourceId, "Kö", "Framkomligheten är 50%.", "Skåne");
        Lägg(20, "Brand", "Hemlig källa", "Lund");

        Assert.Equal(antal, await Total(sokord));
    }

    [Fact]
    public async Task GetEvents_WithSearchWordsAndPlaces_LeavesOutTrafficWithoutPlace()
    {
        Lägg(1, "Brand", "x", "Lund");
        Lägg(1, "Brand", "x", "Umeå");
        Lägg(1, "Brand", "x", null);
        Lägg(PlatsMatchare.TrafikverketSourceId, "Brand i fordon", "x", null);

        Assert.Equal(2, await Total("brand", "Lund", medHelaLandet: true));
        Assert.Equal(1, await Total("brand", "Lund"));
        Assert.Equal(4, await Total("brand"));
    }

    // Den som själv har valt Nationellt ser trafiken där i flödet, och ska hitta den här också.
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task GetEvents_WithNationelltChosen_IncludesTrafficWithoutPlace(bool medHelaLandet)
    {
        Lägg(PlatsMatchare.TrafikverketSourceId, "Olycka", "x", null);

        Assert.Equal(1, await Total("olycka", "Nationellt", medHelaLandet));
    }

    [Theory]
    [InlineData("Skåne län", 2)]
    [InlineData("skåne LÄN olycka", 1)]
    [InlineData("Västra Götalands län", 1)]
    [InlineData("olycka Västra Götalands län", 1)]
    [InlineData("Hallands län", 0)]
    [InlineData("län", 1)] // bara ordet, inget länsnamn
    public async Task GetEvents_WithCountyName_FindsTrafficInTheCounty(string sokord, int antal)
    {
        Lägg(1, "Rån", "x", "Skåne län");
        Lägg(PlatsMatchare.TrafikverketSourceId, "Olycka", "x", "Skåne E6");
        Lägg(PlatsMatchare.TrafikverketSourceId, "Olycka", "x", "Västra Götaland");

        Assert.Equal(antal, await Total(sokord));
    }

    // PostgreSQL svarar med ett fel på NUL och på en halv emoji.
    [Theory]
    [InlineData("\0")]
    [InlineData("brand\0")]
    [InlineData("🔥")]
    public async Task GetEvents_WithTextPostgresRejects_SendsOnlyValidText(string slut)
    {
        Lägg(1, "Brand", "x", "Lund");
        var sokord = slut == "🔥" ? new string('å', 99) + slut : slut;
        var källor = await _db.Sources.ToListAsync();

        var sql = _db.Events.MedFritext(_db, sokord, källor).ToQueryString();

        Assert.DoesNotContain('\0', sql);
        Assert.DoesNotContain(sql, char.IsSurrogate);
    }

    // Ett ord som bara finns efter taket ska inte påverka svaret.
    [Fact]
    public async Task GetEvents_WithVeryLongSearch_UsesOnlyTheFirstWords()
    {
        Lägg(1, "a b c d e f", "x", "Lund");

        Assert.Equal(1, await Total("a b c d e f finns inte"));
        Assert.Equal(0, await Total(new string('å', 5000)));
    }

    [Fact]
    public void EventSokRateLimit_CountsOnlySearches()
    {
        Assert.Equal(50 + 100, Tillåtna("?sokord=brand", 50) + Tillåtna("?page=2", 100));
        Assert.Equal(EventSokRateLimit.PermitLimit, Tillåtna("?sokord=brand", 100));
    }

    private static int Tillåtna(string query, int anrop)
    {
        var ctx = new DefaultHttpContext();
        ctx.Connection.RemoteIpAddress = IPAddress.Parse("203.0.113.5");
        ctx.Request.QueryString = new QueryString(query);
        var partition = EventSokRateLimit.GetPartition(ctx);
        using var limiter = partition.Factory(partition.PartitionKey);
        return Enumerable.Range(0, anrop).Count(_ => limiter.AttemptAcquire().IsAcquired);
    }

    private async Task<int> Total(string sokord, string? platser = null, bool medHelaLandet = false)
    {
        var controller = new EventsController(_db, Substitute.For<IHttpClientFactory>());
        var svar = Assert.IsType<OkObjectResult>(await controller.GetEvents(
            null, null, null, null, null, null, platser: platser, sokord: sokord, medHelaLandet: medHelaLandet));
        return JsonSerializer.SerializeToElement(svar.Value).GetProperty("total").GetInt32();
    }

    private void Lägg(int källa, string titel, string text, string? ort)
    {
        _db.Events.Add(new CanonicalEvent
        {
            SourceId = källa,
            ExternalId = $"e{++_nr}",
            Title = titel,
            Content = text,
            Geography = ort,
            IsNational = ort is null,
            PublishedAt = DateTime.UtcNow,
            Url = "https://example.test",
        });
        _db.SaveChanges();
    }

    private static Source Källa(int id, string namn, bool publicerad = true) =>
        new() { Id = id, Name = namn, ShortName = namn, IsPublished = publicerad };
}
