namespace Samhallsinformation.Application.Events;

using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Data;
using Samhallsinformation.Models;

/// <summary>
/// Fritext- och platsfiltret för händelsesökningen, delat av den publika sökningen och adminsökningen.
/// Stora och små bokstäver ska inte spela någon roll: "brand" hittar även "Brand".
///
/// LIKE är skiftlägesokänsligt i SQLite (lokalt) men skiftlägeskänsligt i PostgreSQL (produktion),
/// som i stället har ILIKE. ILIKE finns inte i SQLite, så valet görs efter vilken databas som används.
/// </summary>
public static class EventSearchFilter
{
    public static IQueryable<CanonicalEvent> MedPlats(this IQueryable<CanonicalEvent> query, AppDbContext db, string plats)
    {
        var mönster = $"%{plats}%";

        return db.Database.IsNpgsql()
            ? query.Where(e => e.Geography != null && EF.Functions.ILike(e.Geography, mönster))
            : query.Where(e => e.Geography != null && EF.Functions.Like(e.Geography, mönster));
    }

    public static IQueryable<CanonicalEvent> MedSokord(this IQueryable<CanonicalEvent> query, AppDbContext db, string sokord)
    {
        var mönster = $"%{sokord}%";

        return db.Database.IsNpgsql()
            ? query.Where(e => EF.Functions.ILike(e.Title, mönster) || EF.Functions.ILike(e.Content, mönster))
            : query.Where(e => EF.Functions.Like(e.Title, mönster) || EF.Functions.Like(e.Content, mönster));
    }
}
