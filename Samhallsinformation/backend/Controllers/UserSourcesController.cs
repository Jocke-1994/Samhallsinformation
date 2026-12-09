namespace Samhallsinformation.Controllers;

using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Data;
using Samhallsinformation.Models;

[ApiController]
[Route("api/user/sources")]
[Authorize]
public class UserSourcesController : ControllerBase
{
    private readonly AppDbContext _db;

    public UserSourcesController(AppDbContext db) => _db = db;

    [HttpGet]
    public async Task<IActionResult> GetSources()
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        var prefs = await _db.UserSourcePreferences
            .Where(p => p.UserId == userId)
            .Include(p => p.Source)
            .OrderBy(p => p.SortOrder)
            .Select(p => new
            {
                sourceId = p.SourceId,
                shortName = p.Source.ShortName,
                isActive = p.IsActive,
                sortOrder = p.SortOrder,
                bortvaltFlode = p.BortvaltFlode,
            })
            .ToListAsync();

        return Ok(prefs);
    }

    [HttpPut]
    public async Task<IActionResult> SaveSources([FromBody] List<SourcePrefRequest> items)
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        // Samma SourceId två gånger i body ger annars dubbel Add -> unikt index (UserId, SourceId) -> 500.
        // Sista posten vinner (samma semantik som om klienten skickat dem som två efterföljande PUT).
        items = items
            .GroupBy(i => i.SourceId)
            .Select(g => g.Last())
            .ToList();

        var allSources = await _db.Sources.ToListAsync();
        var sourceById = allSources.ToDictionary(s => s.Id);

        // V4-6: källor som delar ShortName (multi-feed-mönstret, t.ex. Polisen +
        // Polisen Efterlysningar, SMHI + SMHI Nyheter) visas som EN rad i
        // Aktiva/Alla källor (frontend grupperar på ShortName) — en ändring på
        // bara den ena skulle osynkronisera gruppen från det användaren faktiskt
        // ser. Expandera varje begärd ändring till hela ShortName-gruppen:
        // avaktivering gäller alla syskon användaren har en rad för, aktivering
        // bara publicerade syskon. En opublicerad syskonkälla ska aldrig kunna
        // blockera att huvudkällan går att följa eller sluta följa (se
        // publiceringsvalideringen nedan): den nekar en ny rad för en
        // opublicerad källa, så ett syskon utan rad hoppas över.
        var siblingsByShortName = allSources
            .GroupBy(s => s.ShortName)
            .ToDictionary(g => g.Key, g => g.Select(s => s.Id).ToList());

        var existing = await _db.UserSourcePreferences
            .Where(p => p.UserId == userId)
            .ToListAsync();
        var harRad = existing.Select(p => p.SourceId).ToHashSet();
        var aktivNu = existing.Where(p => p.IsActive).Select(p => p.SourceId).ToHashSet();
        var iBegaran = items.Select(i => i.SourceId).ToHashSet();

        var expanded = items.ToDictionary(i => i.SourceId);
        foreach (var item in items)
        {
            if (!sourceById.TryGetValue(item.SourceId, out var src)) continue;
            // Ett "av" för en källa som redan är av (eller saknar rad, t.ex. när
            // menyn sorteras om) är ingen ändring och sprids inte till syskonen.
            if (!item.IsActive && !aktivNu.Contains(item.SourceId)) continue;
            foreach (var siblingId in siblingsByShortName.GetValueOrDefault(src.ShortName, []))
            {
                if (siblingId == item.SourceId || expanded.ContainsKey(siblingId)) continue;
                if (!sourceById[siblingId].IsPublished && (item.IsActive || !harRad.Contains(siblingId))) continue;
                expanded[siblingId] = item with { SourceId = siblingId };
            }
        }
        // Samma sak när klienten själv skickar med en opublicerad källa utan rad
        // som bortval (t.ex. sidan laddades innan admin avpublicerade den): det
        // finns inget att stänga av, så den hoppas över i stället för att neka allt.
        items = expanded.Values
            .Where(i => i.IsActive || harRad.Contains(i.SourceId)
                || !sourceById.TryGetValue(i.SourceId, out var s) || s.IsPublished)
            .ToList();

        // Grupper användaren följde före anropet (något publicerat flöde aktivt,
        // samma regel som SyskonBackfill). I en följd
        // grupp slår det här anropet aldrig på ett flöde hen själv bockat ur, t.ex.
        // när hen bara sorterar om sina källor: det görs med SattFlode. Börjar hen
        // följa gruppen igen får hen däremot alla flöden (beslut 2026-12-09, 3b).
        var foljdaGrupper = existing
            .Where(p => p.IsActive && sourceById.TryGetValue(p.SourceId, out var s) && s.IsPublished)
            .Select(p => sourceById[p.SourceId].ShortName)
            .ToHashSet();
        var bortvaltIFoljdGrupp = existing
            .Where(p => p.BortvaltFlode && sourceById.TryGetValue(p.SourceId, out var s) && foljdaGrupper.Contains(s.ShortName))
            .Select(p => p.SourceId)
            .ToHashSet();
        items = items
            // Bara syskon som expansionen lade till: ett uttryckligt påslag i anropet gäller.
            .Select(i => i.IsActive && bortvaltIFoljdGrupp.Contains(i.SourceId) && !iBegaran.Contains(i.SourceId) ? i with { IsActive = false } : i)
            .ToList();
        var nyFoljdaGrupper = items
            .Where(i => i.IsActive && sourceById.ContainsKey(i.SourceId))
            .Select(i => sourceById[i.SourceId].ShortName)
            .Where(g => !foljdaGrupper.Contains(g))
            .ToHashSet();

        // Validera mot Sources innan något skrivs (atomärt: ett ogiltigt id avvisar hela anropet).
        // Publiceringsregeln är densamma som i SourcesController/EventsController: Source.IsPublished.
        var requestedIds = items.Select(i => i.SourceId).ToList();
        var publishedById = sourceById
            .Where(kv => requestedIds.Contains(kv.Key))
            .ToDictionary(kv => kv.Key, kv => kv.Value.IsPublished);

        foreach (var item in items)
        {
            if (!publishedById.TryGetValue(item.SourceId, out var isPublished))
                return BadRequest($"Okänd källa: {item.SourceId}.");

            if (isPublished) continue;

            // Opublicerad (sandlådekälla, eller avpublicerad efter att användaren prenumererade).
            // Ny prenumeration och återaktivering avvisas; en redan sparad rad får ligga kvar,
            // avaktiveras och sorteras om så att användaren aldrig fastnar i att inte kunna spara sin lista.
            var pref = existing.FirstOrDefault(p => p.SourceId == item.SourceId);
            var blirAktiv = item.IsActive && (pref == null || !pref.IsActive);
            if (pref == null || blirAktiv)
                return BadRequest($"Källa {item.SourceId} är inte publicerad och kan inte prenumereras på.");
        }

        var oldSnapshot = existing.ToDictionary(p => p.SourceId, p => new { p.IsActive, p.SortOrder });

        foreach (var item in items)
        {
            var pref = existing.FirstOrDefault(p => p.SourceId == item.SourceId);
            if (pref == null)
            {
                _db.UserSourcePreferences.Add(new UserSourcePreference
                {
                    UserId = userId,
                    SourceId = item.SourceId,
                    IsActive = item.IsActive,
                    SortOrder = item.SortOrder,
                });
            }
            else
            {
                // När användaren stänger av en källa (på → av) markeras det, så att
                // SyskonBackfill aldrig slår på den igen (inte ens efter en flytt till
                // en annan grupp). En påslagning tar bort markeringen. Är den redan av,
                // t.ex. när menyn bara sorteras om, ändras markeringen inte.
                if (pref.IsActive && !item.IsActive) pref.BortvaltFlode = true;
                else if (item.IsActive) pref.BortvaltFlode = false;
                pref.IsActive = item.IsActive;
                pref.SortOrder = item.SortOrder;
            }
        }

        // Börjar man följa en grupp igen får man alla flöden (3b): även flöden som
        // är opublicerade just nu, och därför inte kan slås på, får sin markering
        // borttagen, så att de kommer med när de publiceras. Ett flöde som anropet
        // själv stänger av behåller sin.
        var iAnropet = items.Select(i => i.SourceId).ToHashSet();
        foreach (var pref in existing.Where(p => !iAnropet.Contains(p.SourceId)
            && sourceById.TryGetValue(p.SourceId, out var s) && !s.IsPublished && nyFoljdaGrupper.Contains(s.ShortName)))
            pref.BortvaltFlode = false;

        foreach (var item in items)
        {
            if (!oldSnapshot.TryGetValue(item.SourceId, out var old)) continue;
            if (old.IsActive != item.IsActive)
                _db.UserSettingAuditLogs.Add(new UserSettingAuditLog
                {
                    UserId = userId,
                    Setting = $"source.{item.SourceId}.isActive",
                    OldValue = old.IsActive.ToString(),
                    NewValue = item.IsActive.ToString(),
                });
            if (old.SortOrder != item.SortOrder)
                _db.UserSettingAuditLogs.Add(new UserSettingAuditLog
                {
                    UserId = userId,
                    Setting = $"source.{item.SourceId}.sortOrder",
                    OldValue = old.SortOrder.ToString(),
                    NewValue = item.SortOrder.ToString(),
                });
        }

        await _db.SaveChangesAsync();
        return Ok();
    }

    // Slår av eller på ETT flöde i en grupp, utan att resten av gruppen följer
    // med (till skillnad från PUT ovan). Används när man bockar ur t.ex. Polisen
    // Nyheter men behåller Polisens övriga flöden. Ett urbockat flöde markeras,
    // så att SyskonBackfill inte slår på det igen. Bockas det sista flödet ur
    // följer man inte gruppen längre; frontend frågar först.
    [HttpPut("{sourceId:int}/flode")]
    public Task<IActionResult> SattFlode(int sourceId, [FromBody] FlodeRequest req) => SattFlode(sourceId, req, forsok: 1);

    private async Task<IActionResult> SattFlode(int sourceId, FlodeRequest req, int forsok)
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        var source = await _db.Sources.FirstOrDefaultAsync(s => s.Id == sourceId);
        if (source == null) return NotFound();

        var prefs = await _db.UserSourcePreferences
            .Where(p => p.UserId == userId)
            .ToListAsync();
        var pref = prefs.FirstOrDefault(p => p.SourceId == sourceId);
        var gammal = pref?.IsActive ?? false;
        var gruppIds = await _db.Sources
            .Where(s => s.ShortName == source.ShortName && s.Id != sourceId)
            .Select(s => new { s.Id, s.IsPublished })
            .ToListAsync();
        var gruppRader = prefs.Where(p => gruppIds.Any(g => g.Id == p.SourceId)).ToList();
        var publiceradeIGruppen = gruppIds.Where(g => g.IsPublished).Select(g => g.Id).ToHashSet();

        if (req.IsActive && !gammal)
        {
            if (!source.IsPublished)
                return BadRequest($"Källa {sourceId} är inte publicerad och kan inte prenumereras på.");
            // Ett flöde slås bara på i en grupp man redan följer. Att börja följa
            // en grupp görs med PUT ovan, som ger alla flöden.
            // Följer = ett aktivt publicerat flöde, samma regel som SyskonBackfill.
            // En källa utan syskon är hela sin grupp, så där är påslag = följa.
            if (publiceradeIGruppen.Count > 0 && !gruppRader.Any(p => p.IsActive && publiceradeIGruppen.Contains(p.SourceId)))
                return BadRequest($"Följ {source.ShortName} först.");
        }
        // Inget att stänga av, och ingen rad behövs för en opublicerad källa.
        if (!req.IsActive && pref == null && !source.IsPublished)
            return Ok();

        if (pref == null)
        {
            // Hamnar bredvid gruppen i Mina källor.
            pref = new UserSourcePreference
            {
                UserId = userId,
                SourceId = sourceId,
                SortOrder = gruppRader.Select(p => (int?)p.SortOrder).Min()
                    ?? prefs.Select(p => p.SortOrder + 1).DefaultIfEmpty(0).Max(),
            };
            _db.UserSourcePreferences.Add(pref);
        }
        pref.IsActive = req.IsActive;
        pref.BortvaltFlode = !req.IsActive;

        if (gammal != req.IsActive)
            _db.UserSettingAuditLogs.Add(new UserSettingAuditLog
            {
                UserId = userId,
                Setting = $"source.{sourceId}.isActive",
                OldValue = gammal.ToString(),
                NewValue = req.IsActive.ToString(),
            });

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException) when (forsok == 1)
        {
            // Två anrop samtidigt (dubbelklick, två flikar) skapade samma rad: läs
            // om och gör samma ändring på raden som nu finns.
            _db.ChangeTracker.Clear();
            return await SattFlode(sourceId, req, forsok: 2);
        }
        return Ok();
    }
}

public record SourcePrefRequest(int SourceId, bool IsActive, int SortOrder);

public record FlodeRequest(bool IsActive);
