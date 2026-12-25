namespace Samhallsinformation.Application.Events;

using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Application.Geografi;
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

    // Varje ord blir ett eget villkor i frågan, och adressen är öppen för alla. Därför tak.
    private const int MaxOrd = 6;
    private const int MaxTecken = 100;

    /// <summary>
    /// Sökrutan för besökare. Alla ord ska finnas, men inte på samma ställe: "Polisen Kungälv"
    /// hittar Polisens händelser i Kungälv. Ett ord kan stå i rubriken, texten, orten eller
    /// källans namn. "Skåne län" hittar även trafiken, där länet bara heter "Skåne".
    /// </summary>
    /// <param name="källor">Källorna som får ingå i svaret.</param>
    public static IQueryable<CanonicalEvent> MedFritext(
        this IQueryable<CanonicalEvent> query, AppDbContext db, string fritext, IReadOnlyCollection<Source> källor)
    {
        var postgres = db.Database.IsNpgsql();
        var allaOrd = DelaIOrd(fritext);
        var trafikensLän = TrafikensLän(allaOrd);

        for (var i = 0; i < allaOrd.Count; i++)
        {
            var ord = allaOrd[i];
            var iLänsnamn = trafikensLän[i] is not null;
            var län = trafikensLän[i] ?? "";
            var länOchVäg = län + " ";
            // % och _ betyder "vad som helst" i LIKE. Här ska de sökas som vanliga tecken.
            var mönster = $"%{ord.Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_")}%";
            var ordetsKällor = källor
                .Where(k => k.ShortName.Contains(ord, StringComparison.OrdinalIgnoreCase)
                    || k.Name.Contains(ord, StringComparison.OrdinalIgnoreCase))
                .Select(k => k.Id)
                .ToList();

            query = postgres
                ? query.Where(e => EF.Functions.ILike(e.Title, mönster, @"\")
                    || EF.Functions.ILike(e.Content, mönster, @"\")
                    || (e.Geography != null && EF.Functions.ILike(e.Geography, mönster, @"\"))
                    || ordetsKällor.Contains(e.SourceId)
                    || (iLänsnamn && e.SourceId == PlatsMatchare.TrafikverketSourceId && e.Geography != null
                        && (e.Geography == län || e.Geography.StartsWith(länOchVäg))))
                : query.Where(e => EF.Functions.Like(e.Title, mönster, @"\")
                    || EF.Functions.Like(e.Content, mönster, @"\")
                    || (e.Geography != null && EF.Functions.Like(e.Geography, mönster, @"\"))
                    || ordetsKällor.Contains(e.SourceId)
                    || (iLänsnamn && e.SourceId == PlatsMatchare.TrafikverketSourceId && e.Geography != null
                        && (e.Geography == län || e.Geography.StartsWith(länOchVäg))));
        }
        return query;
    }

    private static List<string> DelaIOrd(string fritext)
    {
        // PostgreSQL tar inte emot tecknet NUL, och inte heller en halv emoji.
        var text = string.Concat(fritext.Select(c => char.IsControl(c) ? ' ' : c)).Trim();
        if (text.Length > MaxTecken)
            text = text[..(char.IsHighSurrogate(text[MaxTecken - 1]) ? MaxTecken - 1 : MaxTecken)];
        return [.. text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Take(MaxOrd)];
    }

    /// <summary>Trafikverkets namn på länet, för varje ord som ingår i ett länsnamn. Annars null.</summary>
    private static string?[] TrafikensLän(List<string> allaOrd)
    {
        var svar = new string?[allaOrd.Count];
        foreach (var (kort, län) in PlatsMatchare.TrafikensLänsnamn)
        {
            var länetsOrd = län.Split(' ');
            for (var i = 0; i + länetsOrd.Length <= allaOrd.Count; i++)
                if (allaOrd.Skip(i).Take(länetsOrd.Length).SequenceEqual(länetsOrd, StringComparer.OrdinalIgnoreCase))
                    Array.Fill(svar, kort, i, länetsOrd.Length);
        }
        return svar;
    }
}
