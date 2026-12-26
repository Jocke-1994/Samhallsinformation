namespace Samhallsinformation.Application.Events;

using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Application.Geografi;
using Samhallsinformation.Models;

/// <summary>
/// Samma platsregler som platsfiltret (<see cref="PlatsHändelseFiltrerare"/>), men som en
/// fråga i databasen, så att sidindelning och antal fungerar.
/// </summary>
public static class EventPlatsFilter
{
    /// <summary>
    /// Händelser som gäller någon av platserna. "Nationellt" är en egen plats.
    /// </summary>
    /// <param name="medHelaLandet">
    /// Tar även med det som gäller hela landet. En olycka utan angiven plats är märkt som
    /// nationell men gör inte det, och kommer bara med när "Nationellt" är vald.
    /// </param>
    public static async Task<IQueryable<CanonicalEvent>> MedPlatserAsync(
        this IQueryable<CanonicalEvent> query, IReadOnlyCollection<string> platser, bool medHelaLandet = false)
    {
        // Reglerna går inte att översätta till SQL. De prövas därför på de ortsnamn som
        // förekommer, som är mycket färre än händelserna.
        var orter = await query
            .Where(e => !e.IsNational && e.Lan == null && e.Geography != null)
            .Select(e => new { e.Geography, Trafik = e.SourceId == PlatsMatchare.TrafikverketSourceId })
            .Distinct()
            .ToListAsync();

        var träffar = orter
            .Where(o => platser.Any(p => PlatsHändelseFiltrerare.GällerPlats(
                p, o.Geography, isNational: false, o.Trafik ? PlatsMatchare.TrafikverketSourceId : 0)))
            .ToLookup(o => o.Trafik, o => o.Geography!);
        var trafikensOrter = träffar[true].ToList();
        var övrigasOrter = träffar[false].ToList();

        // Har källan angett länen gäller de i stället för ortsnamnet.
        var angivnaLän = await query
            .Where(e => !e.IsNational && e.Lan != null)
            .Select(e => e.Lan!)
            .Distinct()
            .ToListAsync();
        var valdaLän = angivnaLän
            .Where(l => platser.Any(p => PlatsHändelseFiltrerare.GällerPlats(p, null, isNational: false, lan: l)))
            .ToList();

        var nationellt = platser.Contains("Nationellt", StringComparer.OrdinalIgnoreCase);

        return query.Where(e =>
            (e.IsNational
                && (nationellt || (medHelaLandet && e.SourceId != PlatsMatchare.TrafikverketSourceId)))
            || (!e.IsNational && e.Lan != null && valdaLän.Contains(e.Lan))
            || (!e.IsNational && e.Lan == null && e.Geography != null
                && ((e.SourceId == PlatsMatchare.TrafikverketSourceId && trafikensOrter.Contains(e.Geography))
                    || (e.SourceId != PlatsMatchare.TrafikverketSourceId && övrigasOrter.Contains(e.Geography)))));
    }
}
