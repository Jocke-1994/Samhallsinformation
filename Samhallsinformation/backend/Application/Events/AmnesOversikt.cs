namespace Samhallsinformation.Application.Events;

using Samhallsinformation.Application.Geografi;
using Samhallsinformation.Models;

/// <param name="Antal">Antal händelser i perioden. Med valda platser räknas inte det som gäller hela landet, utom larm.</param>
/// <param name="Senaste">De nyaste av de räknade händelserna, och alla från samma källa och ort som den allra nyaste.</param>
/// <param name="HelaLandet">Den nyaste händelsen som gäller hela landet och inte är räknad. Bara när platser är valda.</param>
public sealed record AmnesRad(string Amne, int Antal, IReadOnlyList<EventDto> Senaste, EventDto? HelaLandet);

/// <summary>
/// Antal händelser per ämne, för sidan Ämnen och siffrorna i menyn. Räknas på servern
/// eftersom flödet bara hämtar de senaste händelserna, och de kan alla vara från samma ämne.
/// </summary>
public static class AmnesOversikt
{
    internal const int MaxSenaste = 10;

    /// <param name="händelser">Periodens händelser, nyast först.</param>
    /// <param name="ämneFörKälla">Ämne per källa. Händelser från andra källor hoppas över.</param>
    /// <param name="platser">Valda platser. null = hela landet.</param>
    public static List<AmnesRad> Bygg(
        IEnumerable<CanonicalEvent> händelser,
        IReadOnlyDictionary<int, string> ämneFörKälla,
        IReadOnlyCollection<string>? platser)
    {
        // Samma ort förekommer i många händelser, så varje ort prövas bara en gång.
        var gällerPlats = new Dictionary<(string?, bool, int, string?), bool>();

        var perÄmne = händelser
            .Where(e => ämneFörKälla.ContainsKey(e.SourceId))
            .ToLookup(e => ämneFörKälla[e.SourceId]);

        return Amnen.Alla.Select(ämne =>
        {
            var räknade = perÄmne[ämne].Where(e => Räknas(e, ämne)).ToList();
            // En olycka utan angiven plats är märkt som nationell men gäller inte hela landet.
            var helaLandet = platser is null || ämne == Amnen.Trafik
                ? null
                : perÄmne[ämne].FirstOrDefault(e => e.IsNational && !ÄrLarm(e, ämne));

            return new AmnesRad(
                ämne,
                räknade.Count,
                Senaste(räknade).Select(EventDto.From).ToList(),
                helaLandet is null ? null : EventDto.From(helaLandet));
        }).ToList();

        bool Räknas(CanonicalEvent e, string ämne)
        {
            if (platser is null || ÄrLarm(e, ämne)) return true;
            var nyckel = (e.Geography, e.IsNational, e.SourceId, e.Lan);
            if (!gällerPlats.TryGetValue(nyckel, out var gäller))
                gällerPlats[nyckel] = gäller = platser.Any(p =>
                    PlatsHändelseFiltrerare.GällerPlats(p, e.Geography, e.IsNational, e.SourceId, e.Lan));
            return gäller;
        }
    }

    // Klienten slår ihop småhändelser från samma källa och ort till en rad. För att antalet
    // på den översta raden ska stämma behövs alla sådana, inte bara de tio nyaste.
    private static IEnumerable<CanonicalEvent> Senaste(List<CanonicalEvent> räknade) =>
        räknade.Where((e, i) => i < MaxSenaste
            || (e.SourceId == räknade[0].SourceId && e.Geography == räknade[0].Geography));

    /// <summary>
    /// Larm visas för alla, oavsett plats. Trafikverket märker flera tiotal händelser om
    /// dagen som Kritisk, så trafiken följer platsen i stället. Samma regel som ärLarm i
    /// frontend/src/lib/laget.ts.
    /// </summary>
    private static bool ÄrLarm(CanonicalEvent e, string ämne) => e.Severity == "Kritisk" && ämne != Amnen.Trafik;
}
