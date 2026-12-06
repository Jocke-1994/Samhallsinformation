namespace Samhallsinformation.Controllers;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Samhallsinformation.Data;

// Publik hälsokoll för kontrollen efter varje deploy (.github/workflows/efter-deploy.yml).
// Svarar med vilken commit som kör, så att kontrollen kan vänta tills den nya
// versionen faktiskt är ute innan den testar, och om databasen svarar.
// Avslöjar inget mer än så: commiten finns ändå i det publika repot.
// Den detaljerade hälsan (ingestor, notiser) ligger kvar bakom admin i
// AdminHealthController.
[ApiController]
public class HealthController : ControllerBase
{
    // Railway sätter variabeln vid varje deploy från GitHub.
    public const string VersionVariabel = "RAILWAY_GIT_COMMIT_SHA";

    private readonly AppDbContext _db;
    private readonly IConfiguration _config;

    public HealthController(AppDbContext db, IConfiguration config)
    {
        _db = db;
        _config = config;
    }

    [HttpGet("api/health")]
    [AllowAnonymous]
    public async Task<IActionResult> GetHealth(CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        var version = _config[VersionVariabel] ?? "okand";

        bool dbOk;
        try
        {
            dbOk = await _db.Database.CanConnectAsync(ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch
        {
            dbOk = false;
        }

        var svar = new HealthResponse(dbOk ? "ok" : "databasen-svarar-inte", version);
        return dbOk ? Ok(svar) : StatusCode(StatusCodes.Status503ServiceUnavailable, svar);
    }
}

public record HealthResponse(string Status, string Version);
