namespace Samhallsinformation.Infrastructure;

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Samhallsinformation.Data;

/// <summary>
/// Bygger schemat i en helt tom PostgreSQL-databas (ny miljö eller återställning).
///
/// Migreringarna är skapade för SQLite och ger fel kolumntyper i PostgreSQL. Blocken i
/// <see cref="DatabaseBootstrapper"/> rättar det, men bara i en databas som redan har tabeller.
/// I en tom databas skapas därför allt direkt från modellen, och alla migreringar markeras som
/// körda. Senare migreringar går sedan den vanliga vägen.
/// </summary>
public static class EmptyPostgresSchema
{
    /// <returns>true om schemat skapades, false om databasen redan har någon tabell.</returns>
    public static async Task<bool> CreateIfEmptyAsync(AppDbContext db, CancellationToken ct = default)
    {
        // Bara en databas utan en enda tabell räknas som tom. Allt annat är StartupSchemaGuards beslut.
        var hasTables = (await db.Database
            .SqlQueryRaw<bool>(@"
                SELECT EXISTS (
                  SELECT 1 FROM information_schema.tables
                  WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
                ) AS ""Value""")
            .ToListAsync(ct)).Single();
        if (hasTables) return false;

        var history = db.GetService<IHistoryRepository>();

        // En transaktion: avbryts starten halvvägs är databasen fortfarande tom vid nästa start.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);

        await db.Database.ExecuteSqlRawAsync(db.Database.GenerateCreateScript(), ct);

        // Raden finns inte i modellen utan lades in av blocket för AddSiteSettings.
        await db.Database.ExecuteSqlRawAsync(@"
            INSERT INTO ""SiteSettings"" (""Id"", ""ShowLoginButton"", ""ShowRegisterButton"")
            VALUES (1, true, true)
            ON CONFLICT (""Id"") DO NOTHING;", ct);

        await db.Database.ExecuteSqlRawAsync(history.GetCreateScript(), ct);
        foreach (var migration in db.Database.GetMigrations())
        {
            await db.Database.ExecuteSqlRawAsync(
                history.GetInsertScript(new HistoryRow(migration, ProductInfo.GetVersion())), ct);
        }

        await transaction.CommitAsync(ct);
        return true;
    }
}
