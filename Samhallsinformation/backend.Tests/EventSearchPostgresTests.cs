namespace Samhallsinformation.Tests;

using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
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
