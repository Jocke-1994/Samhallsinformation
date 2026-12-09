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
/// Körs vid varje uppstart och direkt när admin publicerar en källa eller byter
/// dess kortnamn, så att ingen behöver vänta på nästa omstart. Idempotent: redan
/// aktiva rader rörs inte.
/// </summary>
public static class SyskonBackfill
{
    public static async Task KorAsync(AppDbContext db)
    {
        var publiceradeKallor = await db.Sources
            .Where(s => s.IsPublished)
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
                            SortOrder = 0,
                        });
                    }
                }
            }
        }
        await db.SaveChangesAsync();
    }
}
