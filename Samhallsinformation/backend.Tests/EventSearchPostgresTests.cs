namespace Samhallsinformation.Tests;

using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
using Samhallsinformation.Application.Events;
using Samhallsinformation.Application.Geografi;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Xunit;

/// <summary>
/// Sökningen ska inte skilja på stora och små bokstäver. Måste köras mot riktig Postgres:
/// SQLite och InMemory är skiftlägesokänsliga i LIKE och går igenom även när produktionen är fel.
/// </summary>
[Collection("Postgres")]
[Trait("Category", "Postgres")]
public class EventSearchPostgresTests
{
    private readonly PostgresFixture _fixture;

    public EventSearchPostgresTests(PostgresFixture fixture)
    {
        _fixture = fixture;
    }

    [Fact]
    public async Task Search_DifferentCase_FindsSameEvents()
    {
        var connectionString = await _fixture.CreateFreshDatabaseAsync();
        await using var app = await PostgresTestApp.BuildAndBootstrapAsync(connectionString);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var källa = new Source { Name = "Testkälla", ShortName = "Test", IsPublished = true };
        db.Sources.Add(källa);
        await db.SaveChangesAsync();
        db.Events.AddRange(
            NyHändelse(källa.Id, "1", "Brand i lägenhet", "Räddningstjänsten är på plats.", "Öckerö kommun"),
            NyHändelse(källa.Id, "2", "Larm", "En mindre brand är släckt.", "Kungälvs kommun"),
            NyHändelse(källa.Id, "3", "Åskväder", "Risk för åska.", null));
        await db.SaveChangesAsync();

        var publik = new EventsController(db, Substitute.For<IHttpClientFactory>());
        var admin = new AdminEventSearchController(db);

        foreach (var (sokord, antal) in new[] { ("brand", 2), ("Brand", 2), ("BRAND", 2), ("åskväder", 1), ("ÅSKVÄDER", 1), ("finns inte", 0) })
        {
            Assert.Equal((sokord, antal), (sokord, Total(await publik.SearchPublic(sokord: sokord))));
            Assert.Equal((sokord, antal), (sokord, Total(await admin.Search(null, null, null, sokord, null, null))));
        }

        foreach (var (plats, antal) in new[] { ("öckerö", 1), ("Öckerö", 1), ("KUNGÄLV", 1), ("Skara", 0) })
        {
            Assert.Equal((plats, antal), (plats, Total(await publik.SearchPublic(geography: plats))));
            Assert.Equal((plats, antal), (plats, Total(await admin.Search(null, plats, null, null, null, null))));
        }
    }

    // Sökrutan för besökare: alla ord ska finnas, i rubriken, texten, orten eller källans namn.
    [Fact]
    public async Task GetEvents_WithSearchWords_MatchesAllWordsInAnyField()
    {
        var connectionString = await _fixture.CreateFreshDatabaseAsync();
        await using var app = await PostgresTestApp.BuildAndBootstrapAsync(connectionString);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var källa = new Source { Name = "Åmåls testkälla", ShortName = "Åmål", IsPublished = true };
        db.Sources.Add(källa);
        await db.SaveChangesAsync();
        db.Events.AddRange(
            NyHändelse(källa.Id, "1", "Åskväder", "100% risk för åska.", "Kungälv"),
            NyHändelse(källa.Id, "2", "Brand", "Ett hus brinner.", "Umeå"),
            NyHändelse(PlatsMatchare.TrafikverketSourceId, "3", "Olycka", "x", "Skåne E6"));
        await db.SaveChangesAsync();
        var controller = new EventsController(db, Substitute.For<IHttpClientFactory>());

        foreach (var (sokord, antal) in new[] { ("åmål", 2), ("ÅMÅL kungälv", 1), ("ÅSKVÄDER", 1), ("umeå åska", 0), ("100%", 1), ("1%0", 0), ("skåne län", 1), ("umeå\0", 1), (new string('å', 99) + "🔥", 0) })
            Assert.Equal((sokord, antal), (sokord, Total(await controller.GetEvents(
                null, null, null, null, null, null, sokord: sokord))));
    }

    // Platsfiltrets listor och Distinct översätts olika i SQLite och Postgres.
    [Fact]
    public async Task GetEvents_WithTopicAndPlaces_FiltersInDatabase()
    {
        var connectionString = await _fixture.CreateFreshDatabaseAsync();
        await using var app = await PostgresTestApp.BuildAndBootstrapAsync(connectionString);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var källa = new Source { Name = "Testkälla", ShortName = "Test", IsPublished = true, Amne = "Kommun och region" };
        db.Sources.Add(källa);
        await db.SaveChangesAsync();
        var nationell = NyHändelse(källa.Id, "4", "Riket", "x", null);
        nationell.IsNational = true;
        db.Events.AddRange(
            NyHändelse(källa.Id, "1", "Ort", "x", "Kungälv"),
            NyHändelse(källa.Id, "2", "Län", "x", "Västra Götalands län"),
            NyHändelse(källa.Id, "3", "Annan ort", "x", "Umeå"),
            nationell);
        await db.SaveChangesAsync();
        var controller = new EventsController(db, Substitute.For<IHttpClientFactory>());

        foreach (var (platser, antal) in new[] { ("Kungälv", 2), ("Kungälv,Nationellt", 3), ("Skara", 1), ("Lund", 0) })
            Assert.Equal((platser, antal), (platser, Total(await controller.GetEvents(
                null, null, null, null, null, null, amne: "Kommun och region", platser: platser))));

        var ämnen = Assert.IsType<List<AmnesRad>>(Assert.IsType<OkObjectResult>(
            await controller.GetPerÄmne(DateTime.UtcNow.AddHours(-1), platser: "Kungälv")).Value);
        Assert.Equal(2, ämnen.Single(a => a.Amne == "Kommun och region").Antal);
    }

    private static CanonicalEvent NyHändelse(int sourceId, string externalId, string title, string content, string? geography) => new()
    {
        SourceId = sourceId,
        ExternalId = externalId,
        Title = title,
        Content = content,
        Geography = geography,
        PublishedAt = DateTime.UtcNow,
        Url = $"https://example.test/{externalId}",
    };

    private static int Total(IActionResult svar) =>
        JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(svar).Value).GetProperty("total").GetInt32();
}
