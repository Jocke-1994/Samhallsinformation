namespace Samhallsinformation.Application.Sources;

using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Data;
using Samhallsinformation.Models;

/// <summary>
/// Källor som delar kortnamn (t.ex. Polisen, Polisen Efterlysningar och Polisen
/// Nyheter) följs som en grupp. Den som följer gruppen ska få nya flöden i den
/// utan att göra något (beslut 2026-12-09). Därför slås varje publicerat flöde
/// på för alla som har något annat flöde i gruppen aktivt.
///
/// Undantag: ett flöde som användaren själv har bockat ur
/// (<see cref="UserSourcePreference.BortvaltFlode"/>) rörs aldrig.
///
/// Körs för alla grupper vid uppstart, och för en grupp direkt när admin
/// publicerar en källa eller flyttar den dit (nytt kortnamn), så att ingen
/// behöver vänta på nästa omstart. Idempotent: redan aktiva rader rörs inte.
/// </summary>
public static class SyskonBackfill
{
    /// <param name="baraGrupp">Bara den här gruppen (kortnamnet), annars alla.</param>
    public static async Task KorAsync(AppDbContext db, string? baraGrupp = null)
    {
        var publiceradeKallor = await db.Sources
            .Where(s => s.IsPublished && (baraGrupp == null || s.ShortName == baraGrupp))
            .Select(s => new { s.Id, s.ShortName })
            .ToListAsync();
        var kallGrupper = publiceradeKallor
            .GroupBy(s => s.ShortName)
            .Where(g => g.Count() > 1)
            .Select(g => g.Select(s => s.Id).ToList())
            .ToList();

        foreach (var gruppKallor in kallGrupper)
        {
            var aktivaAnvandarIds = await db.UserSourcePreferences
                .Where(p => gruppKallor.Contains(p.SourceId) && p.IsActive)
                .Select(p => p.UserId)
                .Distinct()
                .ToListAsync();
            if (aktivaAnvandarIds.Count == 0) continue;

            var befintligaPrefs = await db.UserSourcePreferences
                .Where(p => aktivaAnvandarIds.Contains(p.UserId) && gruppKallor.Contains(p.SourceId))
                .ToListAsync();
            var prefUppslag = befintligaPrefs.ToDictionary(p => (p.UserId, p.SourceId));
            // Ett nytt flöde hamnar där gruppen redan ligger i användarens ordning.
            var gruppensPlats = befintligaPrefs
                .GroupBy(p => p.UserId)
                .ToDictionary(g => g.Key, g => g.Min(p => p.SortOrder));

            foreach (var userId in aktivaAnvandarIds)
            {
                foreach (var sourceId in gruppKallor)
                {
                    if (prefUppslag.TryGetValue((userId, sourceId), out var pref))
                    {
                        if (!pref.IsActive && !pref.BortvaltFlode) pref.IsActive = true;
                    }
                    else
                    {
                        db.UserSourcePreferences.Add(new UserSourcePreference
                        {
                            UserId = userId,
                            SourceId = sourceId,
                            IsActive = true,
                            SortOrder = gruppensPlats.GetValueOrDefault(userId),
                        });
                    }
                }
            }
        }
        await db.SaveChangesAsync();
    }

    /// <summary>
    /// En källa har flyttats till en annan grupp (nytt kortnamn). Den som följde
    /// källan men inte den nya gruppen ska inte börja följa hela gruppen: gruppens
    /// övriga flöden markeras som bortvalda för hen. Källans gamla markeringar
    /// gällde den gamla gruppen och nollställs. Körs före <see cref="KorAsync"/>.
    /// </summary>
    public static async Task FlyttadKallaAsync(AppDbContext db, int kallaId, string nyGrupp)
    {
        var ovriga = await db.Sources
            .Where(s => s.ShortName == nyGrupp && s.Id != kallaId)
            .Select(s => s.Id)
            .ToListAsync();

        var kallansRader = await db.UserSourcePreferences
            .Where(p => p.SourceId == kallaId)
            .ToListAsync();
        foreach (var rad in kallansRader) rad.BortvaltFlode = false;

        if (ovriga.Count > 0)
        {
            var foljare = kallansRader.Where(p => p.IsActive).Select(p => p.UserId).ToList();
            var gruppRader = await db.UserSourcePreferences
                .Where(p => foljare.Contains(p.UserId) && ovriga.Contains(p.SourceId))
                .ToListAsync();
            var foljerRedanGruppen = gruppRader.Where(p => p.IsActive).Select(p => p.UserId).ToHashSet();

            foreach (var rad in kallansRader.Where(p => p.IsActive && !foljerRedanGruppen.Contains(p.UserId)))
            {
                foreach (var sourceId in ovriga)
                {
                    var befintlig = gruppRader.FirstOrDefault(p => p.UserId == rad.UserId && p.SourceId == sourceId);
                    if (befintlig != null)
                    {
                        befintlig.BortvaltFlode = true;
                        continue;
                    }
                    db.UserSourcePreferences.Add(new UserSourcePreference
                    {
                        UserId = rad.UserId,
                        SourceId = sourceId,
                        IsActive = false,
                        BortvaltFlode = true,
                        SortOrder = rad.SortOrder,
                    });
                }
            }
        }
        await db.SaveChangesAsync();
    }
}
