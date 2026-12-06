namespace Samhallsinformation.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Application.RateLimiting;
using Samhallsinformation.Data;

// Publik hälsokoll för kontrollen efter varje deploy (.github/workflows/efter-deploy.yml)
// och för Railways Healthcheck Path. Svarar med vilken commit som kör, så att kontrollen
// kan vänta tills den nya versionen faktiskt är ute innan den testar, och om databasen
// svarar. Avslöjar inget mer än så: commiten finns ändå i det publika repot.
// Den detaljerade hälsan (ingestor, notiser) ligger kvar bakom admin i
// AdminHealthController.
[ApiController]
public class HealthController : ControllerBase
{
    // Railway sätter variabeln vid varje deploy från GitHub.
    public const string VersionVariabel = "RAILWAY_GIT_COMMIT_SHA";
    public const string OkandVersion = "okand";

    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private readonly ILogger<HealthController> _logger;

    public HealthController(AppDbContext db, IConfiguration config, ILogger<HealthController> logger)
    {
        _db = db;
        _config = config;
        _logger = logger;
    }

    [HttpGet("api/health")]
    [AllowAnonymous]
    [EnableRateLimiting(HealthRateLimit.PolicyName)]
    public async Task<IActionResult> GetHealth(CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        var version = _config[VersionVariabel];
        if (string.IsNullOrWhiteSpace(version))
            version = OkandVersion;

        // En liten fråga i stället för CanConnectAsync: Npgsql öppnar då en ny
        // anslutning utanför poolen varje gång, medan en vanlig fråga lånar en
        // ur poolen. Den visar dessutom att Sources-tabellen går att läsa. Är
        // poolen full väntar frågan (Npgsql: högst 15 s) och svarar sedan 503;
        // kontrollen efter deploy frågar igen var 10:e sekund.
        bool dbOk;
        try
        {
            await _db.Sources.AnyAsync(ct);
            dbOk = true;
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Hälsokoll: databasfrågan misslyckades.");
            dbOk = false;
        }

        var svar = new HealthResponse(dbOk ? "ok" : "databasen-svarar-inte", version);
        return dbOk ? Ok(svar) : StatusCode(StatusCodes.Status503ServiceUnavailable, svar);
    }
}

public record HealthResponse(string Status, string Version);
