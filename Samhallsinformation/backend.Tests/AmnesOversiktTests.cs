namespace Samhallsinformation.Tests;

using System.Text.Json;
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

// Ämnena räknas på servern: flödets 50 senaste kan alla vara trafik, och då skulle
// övriga ämnen felaktigt se tomma ut. SQLite i stället för InMemory, så att frågorna
// verkligen översätts till SQL.
public sealed class AmnesOversiktTests : IDisposable
{
    private const string Polis = "Polis och rätt";
    private const string Livsmedel = "Livsmedel och produkter";

    private readonly SqliteConnection _anslutning = new("DataSource=:memory:");
    private readonly AppDbContext _db;
    private int _nr;

    public AmnesOversiktTests()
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
            Källa(7, "Livsmedelsverket"),
            Källa(20, "Hemlig", publicerad: false));
        _db.SaveChanges();
    }

    public void Dispose()
    {
        _db.Dispose();
        _anslutning.Dispose();
    }

    [Fact]
    public async Task GetPerÄmne_MoreTrafficThanTheFeedFetches_StillCountsOtherTopics()
    {
        for (var i = 0; i < 60; i++) Lägg(PlatsMatchare.TrafikverketSourceId, "Skåne E6", minuter: i);
        Lägg(1, "Lund", minuter: 200);
        Lägg(1, "Lund", minuter: 60 * 30);
        Lägg(20, null, minuter: 5);
        Lägg(1, "Lund", minuter: -120); // daterad framåt

        var ämnen = await PerÄmne();

        Assert.Equal(Amnen.Alla, ämnen.Select(a => a.Amne));
        Assert.Equal(60, Rad(ämnen, Amnen.Trafik).Antal);
        Assert.Equal(1, Rad(ämnen, Polis).Antal);
        Assert.Equal(61, ämnen.Sum(a => a.Antal));
    }

    [Fact]
    public async Task GetPerÄmne_WithPlaces_CountsOnlyThemAndReportsNationalSeparately()
    {
        Lägg(1, "Lund", minuter: 10);
        Lägg(1, "Skåne län", minuter: 20);
        Lägg(1, "Malmö", minuter: 30);
        var riket = Lägg(7, null, minuter: 40);

        var ämnen = await PerÄmne("Lund, Kungälv");

        Assert.Equal(2, Rad(ämnen, Polis).Antal);
        Assert.Null(Rad(ämnen, Polis).HelaLandet);
        Assert.Equal(0, Rad(ämnen, Livsmedel).Antal);
        Assert.Equal(riket, Rad(ämnen, Livsmedel).HelaLandet!.Id);
        Assert.Equal(1, Rad(await PerÄmne("Nationellt"), Livsmedel).Antal);
    }

    [Fact]
    public async Task GetPerÄmne_CriticalElsewhere_CountsAsAlarmExceptTraffic()
    {
        Lägg(1, "Malmö", minuter: 10, nivå: "Kritisk");
        Lägg(PlatsMatchare.TrafikverketSourceId, "Skåne E6", minuter: 10, nivå: "Kritisk");
        Lägg(PlatsMatchare.TrafikverketSourceId, null, minuter: 20);

        var ämnen = await PerÄmne("Kungälv");

        Assert.Equal(1, Rad(ämnen, Polis).Antal);
        Assert.Equal(0, Rad(ämnen, Amnen.Trafik).Antal);
        Assert.Null(Rad(ämnen, Amnen.Trafik).HelaLandet);
    }

    [Fact]
    public async Task GetPerÄmne_FromLongAgo_ReadsAtMostTwoDays()
    {
        Lägg(1, "Lund", minuter: 60 * 47);
        Lägg(1, "Lund", minuter: 60 * 49);

        Assert.Equal(1, Rad(await PerÄmne(from: DateTime.UtcNow.AddYears(-1)), Polis).Antal);
    }

    [Fact]
    public async Task GetPerÄmne_ManyFromSamePlaceAsLatest_ReturnsAllOfThemButOnlyTenOthers()
    {
        for (var i = 0; i < 15; i++) Lägg(1, "Lund", minuter: 10 + i);
        for (var i = 0; i < 15; i++) Lägg(1, "Malmö", minuter: 40 + i);

        var polis = Rad(await PerÄmne(), Polis);

        Assert.Equal(30, polis.Antal);
        Assert.Equal(15, polis.Senaste.Count);
        Assert.All(polis.Senaste, e => Assert.Equal("Lund", e.Geography));
    }

    [Fact]
    public async Task UnknownPlaces_GiveNoHits_InsteadOfTheWholeCountry()
    {
        Lägg(1, "Lund", minuter: 10);

        Assert.Equal(0, Rad(await PerÄmne("Finns inte"), Polis).Antal);
        Assert.Equal(0, await Total(platser: "Finns inte"));
        Assert.Equal(1, await Total(platser: " "));
    }

    [Fact]
    public async Task GetEvents_WithTopic_ReturnsOnlyThatTopic()
    {
        Lägg(1, "Lund", minuter: 10);
        Lägg(PlatsMatchare.TrafikverketSourceId, "Skåne E6", minuter: 10);

        Assert.Equal(1, await Total(amne: Polis));
        Assert.Equal(0, await Total(amne: "Finns inte"));
        Assert.Equal(2, await Total());
    }

    [Theory]
    [InlineData("Lund", 2)]                 // orten och länsvarningen
    [InlineData("lund,Nationellt", 3)]
    [InlineData("Skåne län", 2)]            // länsvarningen och trafiken i länet
    [InlineData("Uppsala", 1)]              // kommunen, inte Trafikverkets län med samma namn
    [InlineData("Kungälv", 0)]
    public async Task GetEvents_WithPlaces_FollowsPlaceFilterRules(string platser, int väntat)
    {
        Lägg(1, "Lund", minuter: 10);
        Lägg(1, "Skåne län", minuter: 20);
        Lägg(1, "Uppsala", minuter: 25);
        Lägg(PlatsMatchare.TrafikverketSourceId, "Skåne E6", minuter: 30);
        Lägg(PlatsMatchare.TrafikverketSourceId, "Uppsala", minuter: 35);
        Lägg(7, null, minuter: 40);

        Assert.Equal(väntat, await Total(platser: platser));
    }

    // SMHI:s områden. Länen avgör, inte områdets namn, och havet hör inte till någon plats.
    [Theory]
    [InlineData("Gävle", 1)]
    [InlineData("Gävleborgs län", 1)]
    [InlineData("Gävle,Sundsvall", 1)]      // samma varning, en gång
    [InlineData("Umeå", 0)]
    [InlineData("Nationellt", 0)]
    [InlineData(null, 2)]
    public async Task WarningWithCounties_IsFoundInThoseCounties(string? platser, int väntat)
    {
        _db.Sources.Add(Källa(10, "SMHI"));
        Lägg(10, "Stora delar av södra Norrland", minuter: 10, lan: "Gävleborgs län,Västernorrlands län");
        Lägg(10, "Södra Bottenhavet", minuter: 20);

        Assert.Equal(väntat, await Total(platser: platser));
        Assert.Equal(väntat, Rad(await PerÄmne(platser), "Väder och natur").Antal);
    }

    // En varning syns tills den slutar gälla, hur gammal den än är. Utan sluttid gäller dygnet.
    [Fact]
    public async Task Warning_IsShownUntilItEnds()
    {
        const int dygn = 60 * 24;
        _db.Sources.Add(Källa(10, "SMHI"));
        var gäller = Lägg(10, "Skåne län", minuter: 3 * dygn, nivå: "Viktigt", gällerTill: 60);
        Lägg(10, "Skåne län", minuter: 30, nivå: "Viktigt", gällerTill: -5);
        Lägg(10, "Skåne län", minuter: 2 * dygn, nivå: "Viktigt");
        // Fler nyare händelser än vad en plats visar.
        for (var i = 0; i < PlatserController.MaxPerSektion; i++) Lägg(1, "Lund", minuter: i + 1);

        var platser = new PlatserController(_db);
        var sektion = EventFaltVitlista.TillJson(
            Assert.IsType<OkObjectResult>(await platser.GetHändelserForPlatser("Lund")).Value!)[0];
        var visade = sektion.GetProperty("handelser").EnumerateArray().ToList();
        Assert.Equal(PlatserController.MaxPerSektion, visade.Count);
        Assert.Equal(gäller, visade[0].GetProperty("id").GetGuid());
        Assert.DoesNotContain(visade.Skip(1), e => e.GetProperty("sourceId").GetInt32() == 10);

        var skåne = EventFaltVitlista.TillJson(Assert.IsType<OkObjectResult>(await platser.GetKatalog()).Value!)
            .EnumerateArray().Single(p => p.GetProperty("namn").GetString() == "Skåne län");
        Assert.Equal(1, skåne.GetProperty("antalHandelser").GetInt32());

        var väder = Rad(await PerÄmne("Lund"), "Väder och natur");
        Assert.Equal(1, väder.Antal);
        Assert.Equal(gäller, väder.Senaste.Single().Id);

        Lägg(1, "Lund", minuter: 1, nivå: "Viktigt");
        var viktiga = EventFaltVitlista.TillJson(Assert.IsType<OkObjectResult>(await Controller().GetEvents(
            null, null, null, DateTime.UtcNow.AddDays(-1), null, null, severity: ["Viktigt"], aktuella: true)).Value!);
        Assert.Equal(gäller, viktiga.GetProperty("events").EnumerateArray().First().GetProperty("id").GetGuid());
        Assert.Equal(2, viktiga.GetProperty("total").GetInt32());
    }

    private EventsController Controller() => new(_db, Substitute.For<IHttpClientFactory>());

    private async Task<List<AmnesRad>> PerÄmne(string? platser = null, DateTime? from = null) =>
        Assert.IsType<List<AmnesRad>>(Assert.IsType<OkObjectResult>(
            await Controller().GetPerÄmne(from ?? DateTime.UtcNow.AddDays(-1), DateTime.UtcNow.AddMinutes(1), platser)).Value);

    private static AmnesRad Rad(IEnumerable<AmnesRad> ämnen, string ämne) => ämnen.Single(a => a.Amne == ämne);

    private async Task<int> Total(string? amne = null, string? platser = null) =>
        JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(
            await Controller().GetEvents(null, null, null, null, null, null, amne: amne, platser: platser)).Value)
            .GetProperty("total").GetInt32();

    private Guid Lägg(int källa, string? plats, int minuter, string nivå = "Bra att veta", string? lan = null, int? gällerTill = null)
    {
        var nr = ++_nr;
        var händelse = new CanonicalEvent
        {
            SourceId = källa,
            ExternalId = $"h{nr}",
            Title = $"Händelse {nr}",
            Content = "x",
            Url = $"https://example.test/{nr}",
            Geography = plats,
            Lan = lan,
            IsNational = plats is null,
            Severity = nivå,
            PublishedAt = DateTime.UtcNow.AddMinutes(-minuter),
            GallerTill = gällerTill is { } till ? DateTime.UtcNow.AddMinutes(till) : null,
        };
        _db.Events.Add(händelse);
        _db.SaveChanges();
        return händelse.Id;
    }

    private static Source Källa(int id, string namn, bool publicerad = true) =>
        new() { Id = id, Name = namn, ShortName = namn, IsActive = true, IsPublished = publicerad };
}
