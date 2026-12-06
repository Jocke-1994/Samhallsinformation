namespace Samhallsinformation.Tests;

using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Xunit;

public class HealthControllerTests
{
    private static HealthController NewController(AppDbContext db, string? version)
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [HealthController.VersionVariabel] = version })
            .Build();
        return new HealthController(db, config, NullLogger<HealthController>.Instance)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
        };
    }

    private static AppDbContext InMemoryDb() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .Options);

    // En SQLite-fil i en mapp som inte finns, öppnad skrivskyddat: frågan kastar ett undantag.
    private static AppDbContext TrasigDb() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseSqlite($"Data Source={Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString(), "saknas.db")};Mode=ReadOnly")
        .Options);

    [Fact]
    public async Task GetHealth_DatabasenSvarar_Ger200MedVersion()
    {
        using var db = InMemoryDb();
        var controller = NewController(db, "abc123");

        var resultat = Assert.IsType<OkObjectResult>(await controller.GetHealth(CancellationToken.None));

        var svar = Assert.IsType<HealthResponse>(resultat.Value);
        Assert.Equal("ok", svar.Status);
        Assert.Equal("abc123", svar.Version);
        Assert.Equal("no-store", controller.Response.Headers.CacheControl.ToString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("  ")]
    public async Task GetHealth_VersionSaknasEllerTom_GerOkand(string? version)
    {
        using var db = InMemoryDb();

        var resultat = Assert.IsType<OkObjectResult>(await NewController(db, version).GetHealth(CancellationToken.None));

        Assert.Equal(HealthController.OkandVersion, Assert.IsType<HealthResponse>(resultat.Value).Version);
    }

    // Ett undantag från databasen (här: en kontext som redan stängts) ska ge 503, inte 500.
    [Fact]
    public async Task GetHealth_DatabasenKastarUndantag_Ger503()
    {
        var db = InMemoryDb();
        var controller = NewController(db, "abc123");
        db.Dispose();

        var resultat = Assert.IsType<ObjectResult>(await controller.GetHealth(CancellationToken.None));

        Assert.Equal(StatusCodes.Status503ServiceUnavailable, resultat.StatusCode);
        Assert.Equal("databasen-svarar-inte", Assert.IsType<HealthResponse>(resultat.Value).Status);
    }

    [Fact]
    public async Task GetHealth_AvbrytsAvKlienten_KastarVidare()
    {
        using var db = InMemoryDb();
        using var avbryt = new CancellationTokenSource();
        avbryt.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => NewController(db, "abc123").GetHealth(avbryt.Token));
    }

    [Fact]
    public async Task GetHealth_DatabasenGarInteAttOppna_Ger503()
    {
        using var db = TrasigDb();

        var resultat = Assert.IsType<ObjectResult>(await NewController(db, "abc123").GetHealth(CancellationToken.None));

        Assert.Equal(StatusCodes.Status503ServiceUnavailable, resultat.StatusCode);
        var svar = Assert.IsType<HealthResponse>(resultat.Value);
        Assert.Equal("databasen-svarar-inte", svar.Status);
        Assert.Equal("abc123", svar.Version);
    }
}
