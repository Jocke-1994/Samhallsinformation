namespace Samhallsinformation.Tests;

using System.Reflection;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Samhallsinformation.Data;
using Xunit;

/// <summary>
/// Migrationsspärren, del 1: ingen migration får radera, döpa om eller skriva över data som redan
/// finns i databasen, om den inte står i <see cref="Godkanda"/> med en motivering.
///
/// Varför: koden driftsätts automatiskt och databasen på Railway har riktig data. En migration som
/// bara lägger till (nya tabeller, kolumner, index) går att leva med även om koden backas. En som
/// raderar går inte att ångra.
///
/// Testet läser inte C#-texten. Det låter EF bygga varje migrations Up() och granskar de färdiga
/// operationerna, så det spelar ingen roll om ett anrop ligger i en hjälpmetod, i Designer-filen
/// eller byggs ihop av strängar. Up() körs för både Postgres och SQLite, eftersom en del migrationer
/// gör olika saker beroende på databas (<c>migrationBuilder.ActiveProvider</c>).
///
/// Del 2 är <c>.github/scripts/migration_guard.py</c>, som kräver att en människa sätter etiketten
/// <c>migration-ok</c> på PR:en när den här filen ändras. En ny rad i <see cref="Godkanda"/> kan
/// alltså aldrig gå igenom utan att någon har läst migrationen.
/// </summary>
public class MigrationDataSafetyTests
{
    private const string Postgres = "Npgsql.EntityFrameworkCore.PostgreSQL";
    private const string Sqlite = "Microsoft.EntityFrameworkCore.Sqlite";

    /// <summary>
    /// Migrationer som gör något som annars stoppas, med motivering. Nyckeln är migrationsklassens
    /// namn. Listan ska stämma exakt med vad testet hittar (<see cref="Godkanda_VarjePost_FinnsArFarligOchMotiverad"/>),
    /// så att den aldrig tyst växer eller ligger kvar efter att en migration tagits bort.
    /// </summary>
    private static readonly Dictionary<string, string> Godkanda = new()
    {
        // De tre nedan fanns innan spärren infördes 2026-12-05 och har redan körts i drift.
        ["AddUserSystem"] = "Postgres-SQL som byter Users.Id från text till uuid, så att " +
            "främmande nycklar kan skapas. Körd i drift 2026-06-30.",
        ["AddPushSupport"] = "Tar bort UserDevices.Token när push-prenumerationerna fick egna " +
            "kolumner. Körd i drift 2026-08-03.",
        ["AddPolisenBevakningar"] = "Tar bort UserPolisenFilters, som ersattes av bevakningar. " +
            "Körd i drift 2026-08-19.",
        ["AddBortvaltFlode"] = "UPDATE som sätter den NYA kolumnen BortvaltFlode = true på rader som " +
            "redan är inaktiva. Ingen befintlig kolumn skrivs över, och IsActive rörs inte.",
    };

    /// <summary>
    /// Alla migrationer för AppDbContext, oavsett mapp och namnrymd. Det är samma urval som EF själv
    /// gör: klassen har [Migration] och [DbContext(typeof(AppDbContext))].
    /// </summary>
    private static IEnumerable<Type> MigrationTypes() =>
        typeof(AppDbContext).Assembly.GetTypes()
            .Where(t => typeof(Migration).IsAssignableFrom(t) && !t.IsAbstract
                && t.GetCustomAttribute<MigrationAttribute>() is not null
                && t.GetCustomAttribute<DbContextAttribute>()?.ContextType == typeof(AppDbContext));

    /// <summary>Operationerna som Up() ger för en viss databas.</summary>
    private static IReadOnlyList<MigrationOperation> UpOperations(Type migrationType, string provider)
    {
        var migration = (Migration)Activator.CreateInstance(migrationType)!;
        var builder = new MigrationBuilder(provider);
        var up = typeof(Migration).GetMethod("Up", BindingFlags.Instance | BindingFlags.NonPublic)!;
        up.Invoke(migration, [builder]);
        return builder.Operations;
    }

    /// <summary>Varför en operation stoppas, eller null om den bara lägger till.</summary>
    internal static string? Farlig(MigrationOperation op) => op switch
    {
        DropTableOperation o => $"DropTable {o.Name}",
        DropColumnOperation o => $"DropColumn {o.Table}.{o.Name}",
        DropSchemaOperation o => $"DropSchema {o.Name}",
        DropSequenceOperation o => $"DropSequence {o.Name}",
        RenameTableOperation o => $"RenameTable {o.Name}",
        RenameColumnOperation o => $"RenameColumn {o.Table}.{o.Name}",
        RenameIndexOperation o => $"RenameIndex {o.Name}",
        RenameSequenceOperation o => $"RenameSequence {o.Name}",
        AlterColumnOperation o => $"AlterColumn {o.Table}.{o.Name}",
        AlterSequenceOperation o => $"AlterSequence {o.Name}",
        RestartSequenceOperation o => $"RestartSequence {o.Name}",
        DeleteDataOperation o => $"DeleteData {o.Table}",
        UpdateDataOperation o => $"UpdateData {o.Table}",
        // Rå SQL kan göra vad som helst. Projektets mönster är att Postgres-specifik SQL ligger i
        // DatabaseBootstrapper.cs (som migration_guard.py granskar), inte i migrationerna.
        SqlOperation o => $"Sql: {Kort(o.Sql)}",
        _ => null,
    };

    private static string Kort(string sql)
    {
        var rad = string.Join(' ', sql.Split((char[])['\r', '\n', '\t'], StringSplitOptions.RemoveEmptyEntries)).Trim();
        return rad.Length <= 80 ? rad : rad[..80] + "…";
    }

    private static List<string> FarligaOperationer(Type migrationType) =>
        new[] { Postgres, Sqlite }
            .SelectMany(p => FarligaIMigration(UpOperations(migrationType, p)))
            .Distinct()
            .ToList();

    /// <summary>
    /// Som <see cref="Farlig"/>, plus det som beror på resten av migrationen: en främmande nyckel
    /// med kaskad (eller SET NULL/DEFAULT) på en tabell som redan finns raderar eller ändrar gamla
    /// rader när föräldern raderas. På en tabell som skapas i samma migration gäller det bara ny data.
    /// </summary>
    internal static IEnumerable<string> FarligaIMigration(IReadOnlyList<MigrationOperation> operationer)
    {
        var nyaTabeller = operationer.OfType<CreateTableOperation>().Select(o => (o.Schema, o.Name)).ToHashSet();
        foreach (var op in operationer)
        {
            if (Farlig(op) is { } varfor) yield return varfor;
            if (op is AddForeignKeyOperation fk && !nyaTabeller.Contains((fk.Schema, fk.Table))
                && (ArKaskad(fk.OnDelete) || ArKaskad(fk.OnUpdate)))
                yield return $"AddForeignKey {fk.Table}.{fk.Name} med {fk.OnDelete}/{fk.OnUpdate}";
        }
    }

    private static bool ArKaskad(ReferentialAction a) =>
        a is ReferentialAction.Cascade or ReferentialAction.SetNull or ReferentialAction.SetDefault;

    public static IEnumerable<object[]> Migrations() =>
        MigrationTypes().OrderBy(t => t.Name).Select(t => new object[] { t });

    [Theory]
    [MemberData(nameof(Migrations))]
    public void Up_MigrationUtanUndantag_RaderarInteBefintligData(Type migrationType)
    {
        if (Godkanda.ContainsKey(migrationType.Name)) return;

        var farliga = FarligaOperationer(migrationType);
        Assert.True(farliga.Count == 0,
            $"Migrationen {migrationType.Name} kan radera, döpa om eller skriva över befintlig data:\n  " +
            string.Join("\n  ", farliga) + "\n" +
            "Gör om den så att den bara lägger till (ny tabell, ny kolumn, nytt index). Om ändringen " +
            $"verkligen behövs: lägg till migrationen i {nameof(Godkanda)} med en motivering. Då " +
            "kräver CI att en människa läser den och sätter etiketten migration-ok på PR:en.");
    }

    [Fact]
    public void Godkanda_VarjePost_FinnsArFarligOchMotiverad()
    {
        var namn = MigrationTypes().Select(t => t.Name).ToHashSet();
        foreach (var (migration, motivering) in Godkanda)
        {
            Assert.True(namn.Contains(migration), $"{migration} står i {nameof(Godkanda)} men finns inte som migration.");
            Assert.False(string.IsNullOrWhiteSpace(motivering), $"{migration} saknar motivering i {nameof(Godkanda)}.");
            Assert.True(FarligaOperationer(MigrationTypes().Single(t => t.Name == migration)).Count > 0,
                $"{migration} står i {nameof(Godkanda)} men gör inget farligt. Ta bort raden.");
        }
    }

    [Fact]
    public void MigrationTypes_JamfortMedEf_HittarAlla()
    {
        // Samma lista som EF använder vid `database update`. Hittar testet färre, granskas inte alla.
        var ef = typeof(AppDbContext).Assembly.GetTypes()
            .Where(t => t.GetCustomAttribute<MigrationAttribute>() is not null)
            .Select(t => t.Name).ToHashSet();
        Assert.Equal(ef.Order(), MigrationTypes().Select(t => t.Name).Order());
        Assert.True(ef.Count > 10, "Hittade nästan inga migrationer. Har urvalet slutat fungera?");
    }

    [Fact]
    public void Farlig_KandaOperationer_KlassasRatt()
    {
        // Om EF byter namn på en operationstyp ska testet inte tyst sluta fånga den.
        Assert.NotNull(Farlig(new DropTableOperation { Name = "T" }));
        Assert.NotNull(Farlig(new AlterColumnOperation { Name = "A", Table = "T" }));
        Assert.NotNull(Farlig(new SqlOperation { Sql = "UPDATE t SET a = 1" }));
        Assert.Null(Farlig(new AddColumnOperation { Name = "A", Table = "T" }));
        Assert.Null(Farlig(new CreateTableOperation { Name = "T" }));
        Assert.Null(Farlig(new CreateIndexOperation { Name = "I", Table = "T", Columns = ["A"] }));
    }

    [Fact]
    public void FarligaIMigration_KaskadPaBefintligTabell_Stoppas()
    {
        AddForeignKeyOperation Fk(ReferentialAction onDelete) => new()
        {
            Name = "FK",
            Table = "Befintlig",
            Columns = ["EventId"],
            PrincipalTable = "Events",
            OnDelete = onDelete,
        };

        Assert.NotEmpty(FarligaIMigration([Fk(ReferentialAction.Cascade)]));
        Assert.NotEmpty(FarligaIMigration([Fk(ReferentialAction.SetNull)]));
        Assert.Empty(FarligaIMigration([Fk(ReferentialAction.Restrict)]));
        // Samma nyckel på en tabell som skapas i samma migration rör bara ny data.
        Assert.Empty(FarligaIMigration([new CreateTableOperation { Name = "Befintlig" }, Fk(ReferentialAction.Cascade)]));
        // En ny tabell med samma namn i ett annat schema gör inte den befintliga ny.
        Assert.NotEmpty(FarligaIMigration(
            [new CreateTableOperation { Name = "Befintlig", Schema = "audit" }, Fk(ReferentialAction.Cascade)]));
    }
}
