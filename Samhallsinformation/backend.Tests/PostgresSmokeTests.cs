namespace Samhallsinformation.Tests;

using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Samhallsinformation.Application.Events;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Xunit;

/// <summary>
/// PG-rökprov (V4-6b, enhet-8 "3–5 PG-bevis"): tre riktade bevis mot en RIKTIG, fullt migrerad
/// Npgsql-anslutning (efter <see cref="Samhallsinformation.Infrastructure.DatabaseBootstrapper.RunAsync"/>
/// — samma uppstart som produktionen kör), som resten av sviten (SQLite) inte kan ge:
///
/// 1. <see cref="Utc_DateTime_RoundTrips_Through_RealNpgsql"/> — <see cref="UtcDateTimeConverter"/>
///    (V3-6) fungerar mot en riktig <c>timestamptz</c>-kolumn, inte bara SQLites lösare typning.
/// 2. <see cref="Source_IsPublished_BoolColumn_ReadableAfterMigrateAndRawSqlBlocks"/> — en
///    bool-kolumn som fick sitt PostgreSQL-typ genom ett <c>pendingMigrations.Contains(...)</c>
///    raw-SQL-block (inte migrationens egen, SQLite-genererade <c>Up()</c>) går att läsa efter en
///    riktig <c>MigrateAsync()</c> + blockkörning, utan 42804.
/// 3. <see cref="DuplicateSourceIdExternalId_ThrowsRealPostgresUniqueViolation"/> — det unika
///    indexet <c>Events(SourceId, ExternalId)</c> (V3-2) ger en RIKTIG Postgres
///    unique-violation-exception (<c>23505</c>), inte bara SQLites motsvarighet.
///
/// Varje test bootstrapar sin egen tomma databas i samma delade container (se
/// <see cref="PostgresFixture"/>) — enklare och säkrare isolering än att dela bootstrap-tillstånd
/// mellan tester, till priset av några extra sekunders migrering per test.
/// </summary>
[Collection("Postgres")]
[Trait("Category", "Postgres")]
public class PostgresSmokeTests
{
    private readonly PostgresFixture _fixture;

    public PostgresSmokeTests(PostgresFixture fixture)
    {
        _fixture = fixture;
    }

    [Fact]
    public async Task Utc_DateTime_RoundTrips_Through_RealNpgsql()
    {
        var connectionString = await _fixture.CreateFreshDatabaseAsync();
        await using var app = await PostgresTestApp.BuildAndBootstrapAsync(connectionString);

        var utcNow = DateTime.SpecifyKind(new DateTime(2026, 9, 27, 13, 37, 42, DateTimeKind.Utc), DateTimeKind.Utc);

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var source = await db.Sources.OrderBy(s => s.Id).FirstAsync(); // seedad av IngestorSourceSeeder
            source.LastFetchedAt = utcNow;
            await db.SaveChangesAsync();
        }

        // Ny DbContext (samma anslutning, tom change tracker) — bevisar vad som faktiskt SKREVS
        // till Postgres, inte vad den första kontexten råkar ha kvar i minnet.
        using (var scope2 = app.Services.CreateScope())
        {
            var db2 = scope2.ServiceProvider.GetRequiredService<AppDbContext>();
            var reread = await db2.Sources.OrderBy(s => s.Id).FirstAsync();

            Assert.Equal(DateTimeKind.Utc, reread.LastFetchedAt!.Value.Kind);
            Assert.Equal(utcNow, reread.LastFetchedAt!.Value);
        }
    }

    // Produktionen får kolumnen av startblocket, inte av migrationen: den hade skapat den som text.
    [Fact]
    public async Task GallerTill_AddedToAnExistingDatabase_IsATimestampAndCanBeQueried()
    {
        var connectionString = await _fixture.CreateFreshDatabaseAsync();
        await using (var före = await PostgresTestApp.BuildAndBootstrapAsync(connectionString))
        {
            using var s = före.Services.CreateScope();
            await s.ServiceProvider.GetRequiredService<AppDbContext>().Database.ExecuteSqlRawAsync(@"
                ALTER TABLE ""Events"" DROP COLUMN ""GallerTill"";
                DELETE FROM ""__EFMigrationsHistory"" WHERE ""MigrationId"" LIKE '%_AddEventGallerTill';");
        }

        await using var app = await PostgresTestApp.BuildAndBootstrapAsync(connectionString);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var nu = DateTime.UtcNow;
        CanonicalEvent Händelse(string id, DateTime? till) => new()
        {
            SourceId = 10,
            ExternalId = id,
            Title = id,
            PublishedAt = nu.AddDays(-3),
            GallerTill = till,
        };
        db.Events.AddRange(Händelse("gäller", nu.AddHours(1)), Händelse("slut", nu.AddHours(-1)), Händelse("gammal", null));
        await db.SaveChangesAsync();

        Assert.Equal(["gäller"], await db.Events.Aktuella(nu.AddDays(-1), nu)
            .OrderByDescending(e => e.GallerTill != null).Select(e => e.Title).ToListAsync());
        Assert.Empty(await db.Database.GetPendingMigrationsAsync());
    }

    [Fact]
    public async Task Source_IsPublished_BoolColumn_ReadableAfterMigrateAndRawSqlBlocks()
    {
        var connectionString = await _fixture.CreateFreshDatabaseAsync();
        await using var app = await PostgresTestApp.BuildAndBootstrapAsync(connectionString);

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        // Sources.IsPublished är precis den kolumn vars raw-SQL-efterhandsfix nämns explicit i
        // MigrationRawSqlGuardTests (Undantag["AddFetchStatusToSource"]/klassdokumentationen) —
        // om blocket i DatabaseBootstrapper någonsin slutade köra, eller körde i fel ordning
        // relativt MigrateAsync, skulle EF kasta 42804 här (kolumnen skulle vara integer, inte
        // boolean) i stället för att bara returnera ett bool-värde.
        var toggled = await db.Sources.OrderBy(s => s.Id).Select(s => new { s.Id, s.IsPublished }).ToListAsync();
        Assert.NotEmpty(toggled); // seedade källor finns

        var first = await db.Sources.OrderBy(s => s.Id).FirstAsync();
        first.IsPublished = !first.IsPublished;
        await db.SaveChangesAsync();

        using var scope2 = app.Services.CreateScope();
        var db2 = scope2.ServiceProvider.GetRequiredService<AppDbContext>();
        var reread = await db2.Sources.OrderBy(s => s.Id).FirstAsync();
        Assert.Equal(first.IsPublished, reread.IsPublished);
    }

    [Fact]
    public async Task DuplicateSourceIdExternalId_ThrowsRealPostgresUniqueViolation()
    {
        var connectionString = await _fixture.CreateFreshDatabaseAsync();
        await using var app = await PostgresTestApp.BuildAndBootstrapAsync(connectionString);

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var source = await db.Sources.OrderBy(s => s.Id).FirstAsync();

        db.Events.Add(new CanonicalEvent
        {
            SourceId = source.Id,
            ExternalId = "v4-6b-dubblett-test",
            Title = "Test",
            Content = "Test",
            PublishedAt = DateTime.UtcNow,
            Url = "https://example.test/1",
        });
        await db.SaveChangesAsync();

        using var scope2 = app.Services.CreateScope();
        var db2 = scope2.ServiceProvider.GetRequiredService<AppDbContext>();
        db2.Events.Add(new CanonicalEvent
        {
            SourceId = source.Id,
            ExternalId = "v4-6b-dubblett-test", // samma (SourceId, ExternalId) — ska krocka mot V3-2:s unika index
            Title = "Test (dubblett)",
            Content = "Test",
            PublishedAt = DateTime.UtcNow,
            Url = "https://example.test/2",
        });

        var ex = await Assert.ThrowsAsync<DbUpdateException>(() => db2.SaveChangesAsync());

        var pgEx = Assert.IsType<PostgresException>(ex.InnerException);
        Assert.Equal("23505", pgEx.SqlState); // unique_violation — Postgres egen felkod, inte SQLites
    }
}
