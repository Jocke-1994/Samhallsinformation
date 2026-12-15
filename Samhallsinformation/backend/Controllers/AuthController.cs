namespace Samhallsinformation.Controllers;

using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Application.Auth;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Samhallsinformation.Services;

[ApiController]
[Route("api/auth")]
[EnableRateLimiting(AuthRateLimits.Anonymous)]
public class AuthController : ControllerBase
{
    private readonly IAuthService _auth;
    private readonly ITokenService _tokens;
    private readonly AppDbContext _db;
    private readonly IPasswordHasher<User> _hasher;
    private readonly IEmailService _email;
    private readonly string _frontendUrl;

    public AuthController(IAuthService auth, ITokenService tokens, AppDbContext db, IPasswordHasher<User> hasher, IEmailService email, IConfiguration config)
    {
        _auth = auth;
        _tokens = tokens;
        _db = db;
        _hasher = hasher;
        _email = email;
        _frontendUrl = config["FRONTEND_URL"] ?? "https://samhallsinformation.se";
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest req) =>
        ToActionResult(await _auth.LoginAsync(req.Email, req.Password));

    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest req) =>
        ToActionResult(await _auth.RegisterAsync(req.Name, req.Email, req.Password, req.AcceptedTerms));

    [HttpPost("google")]
    public async Task<IActionResult> Google([FromBody] GoogleLoginRequest req) =>
        ToActionResult(await _auth.GoogleLoginAsync(req.IdToken, req.AcceptedTerms));

    [HttpPost("refresh")]
    [EnableRateLimiting(AuthRateLimits.Session)]
    public async Task<IActionResult> Refresh([FromBody] RefreshRequest req) =>
        ToActionResult(await _auth.RefreshAsync(req.RefreshToken));

    [HttpPost("logout")]
    [EnableRateLimiting(AuthRateLimits.Session)]
    public async Task<IActionResult> Logout([FromBody] RefreshRequest req) =>
        ToActionResult(await _auth.LogoutAsync(req.RefreshToken));

    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest req) =>
        ToActionResult(await _auth.RequestPasswordResetAsync(req.Email));

    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest req) =>
        ToActionResult(await _auth.ResetPasswordAsync(req.Token, req.NewPassword));

    [HttpPost("verify-email")]
    public async Task<IActionResult> VerifyEmail([FromBody] VerifyEmailRequest req) =>
        ToActionResult(await _auth.VerifyEmailAsync(req.Token));

    [HttpPost("resend-verification")]
    [EnableRateLimiting(AuthRateLimits.SensitiveAccount)]
    [Authorize]
    public async Task<IActionResult> ResendVerification()
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return ToActionResult(await _auth.ResendVerificationAsync(userId));
    }

    [HttpGet("me")]
    [EnableRateLimiting(AuthRateLimits.Account)]
    [Authorize]
    public async Task<IActionResult> Me()
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var user = await _db.Users.FindAsync(userId);
        if (user == null) return NotFound();

        var pendingEmail = await _db.EmailChangeTokens
            .Where(t => t.UserId == userId && t.UsedAt == null && t.ExpiresAt > DateTime.UtcNow)
            .OrderByDescending(t => t.ExpiresAt)
            .Select(t => t.NewEmail)
            .FirstOrDefaultAsync();

        return Ok(new { user.Email, user.Name, user.DisplayName, user.Role, user.EmailVerified, pendingEmail, user.AuthProvider });
    }

    // Byte till en ny adress kräver att den bekräftas via en länk skickad till
    // DEN NYA adressen — kontots e-post ändras inte här, bara vid ConfirmEmailChange.
    // Kräver också nuvarande lösenord (lösenordskonton) — se AuthService.RequestEmailChangeAsync.
    [HttpPost("me/email-change")]
    [EnableRateLimiting(AuthRateLimits.SensitiveAccount)]
    [Authorize]
    public async Task<IActionResult> RequestEmailChange([FromBody] RequestEmailChangeRequest req)
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return ToActionResult(await _auth.RequestEmailChangeAsync(userId, req.NewEmail, req.CurrentPassword));
    }

    [HttpDelete("me/email-change")]
    [EnableRateLimiting(AuthRateLimits.Account)]
    [Authorize]
    public async Task<IActionResult> CancelEmailChange()
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return ToActionResult(await _auth.CancelEmailChangeAsync(userId));
    }

    [HttpPost("confirm-email-change")]
    public async Task<IActionResult> ConfirmEmailChange([FromBody] ConfirmEmailChangeRequest req) =>
        ToActionResult(await _auth.ConfirmEmailChangeAsync(req.Token));

    [HttpPut("me")]
    [EnableRateLimiting(AuthRateLimits.Account)]
    [Authorize]
    public async Task<IActionResult> UpdateMe([FromBody] UpdateMeRequest req)
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var user = await _db.Users.FindAsync(userId);
        if (user == null) return NotFound();

        // DisplayName är bara meningsfullt för konton som faktiskt kan svara på
        // ärenden — spärra på fältet direkt istället för att förlita oss på att
        // varje framtida kodväg som skapar agent-svar kommer ihåg att kolla rollen.
        if (req.DisplayName != null && user.Role != "Admin" && user.Role != "Support")
            return StatusCode(403, new { error = "Bara admin eller support kan sätta ett visningsnamn." });

        if ((NamePolicy.Validate(req.Name) ?? NamePolicy.Validate(req.DisplayName)) is { } nameError)
            return BadRequest(new { error = nameError });

        var oldName = user.Name;
        var oldDisplayName = user.DisplayName;

        if (!string.IsNullOrWhiteSpace(req.Name)) user.Name = req.Name.Trim();
        // E-postbyte går via POST /api/auth/me/email-change (bekräftelselänk
        // till den nya adressen) — den här endpointen rör aldrig user.Email.
        // Explicit null = rör inte fältet, tom sträng = nollställ tillbaka till "Support".
        if (req.DisplayName != null)
            user.DisplayName = string.IsNullOrWhiteSpace(req.DisplayName) ? null : req.DisplayName.Trim();

        if (user.Name != oldName)
            _db.UserSettingAuditLogs.Add(new UserSettingAuditLog { UserId = userId, Setting = "name", OldValue = oldName, NewValue = user.Name });
        if (user.DisplayName != oldDisplayName)
            _db.UserSettingAuditLogs.Add(new UserSettingAuditLog { UserId = userId, Setting = "displayName", OldValue = oldDisplayName, NewValue = user.DisplayName });

        await _db.SaveChangesAsync();

        var accessToken = _tokens.GenerateAccessToken(user);
        return Ok(new { accessToken, name = user.Name, displayName = user.DisplayName, role = user.Role });
    }

    [HttpPut("me/password")]
    [EnableRateLimiting(AuthRateLimits.SensitiveAccount)]
    [Authorize]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest req)
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return ToActionResult(await _auth.ChangePasswordAsync(userId, req.CurrentPassword, req.NewPassword, req.RefreshToken));
    }

    // Self-service GDPR-export (artikel 20) — riktig data, ersätter den
    // tidigare klientsidan som genererade en fejkad JSON med hårdkodade
    // "(mock) Polisen"-källor. Interna supportanteckningar (IsInternal)
    // exkluderas medvetet, de är aldrig menade att synas för användaren.
    [HttpGet("me/export")]
    [EnableRateLimiting(AuthRateLimits.SensitiveAccount)]
    [Authorize]
    public async Task<IActionResult> ExportMe()
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var user = await _db.Users.FindAsync(userId);
        if (user == null) return NotFound();

        _db.UserSettingAuditLogs.Add(new UserSettingAuditLog
        {
            UserId = userId,
            Setting = "data_export",
            OldValue = null,
            NewValue = null,
            ChangedBy = "user",
        });
        await _db.SaveChangesAsync();

        var kallor = await (
            from p in _db.UserSourcePreferences
            where p.UserId == userId
            join s in _db.Sources on p.SourceId equals s.Id
            orderby p.SortOrder
            select new { Namn = s.ShortName, p.IsActive }
        ).ToListAsync();

        var sparadeHandelser = await (
            from sv in _db.UserSavedEvents
            where sv.UserId == userId
            join e in _db.Events on sv.EventId equals e.Id
            join src in _db.Sources on e.SourceId equals src.Id into srcJ
            from src in srcJ.DefaultIfEmpty()
            orderby sv.SavedAt descending
            select new { Titel = e.Title, Kalla = src != null ? src.ShortName : "Okänd källa", sv.SavedAt }
        ).ToListAsync();

        var polisenBevakningar = (await _db.PolisenBevakningar
                .Where(b => b.UserId == userId)
                .OrderBy(b => b.CreatedAt)
                .ToListAsync())
            .Select(b => new
            {
                Kategorier = b.KategorierJson == null ? null : JsonSerializer.Deserialize<List<string>>(b.KategorierJson),
                Omraden = b.OmradenJson == null ? null : JsonSerializer.Deserialize<List<string>>(b.OmradenJson),
            })
            .ToList();

        var notisPerKalla = await (
            from n in _db.UserNotificationSettings
            where n.UserId == userId
            join s in _db.Sources on n.SourceId equals s.Id
            select new { Kalla = s.ShortName, n.PushEnabled, n.EmailEnabled, n.SmsEnabled }
        ).ToListAsync();

        var storEj = await _db.UserDoNotDisturbSchedules.FirstOrDefaultAsync(d => d.UserId == userId);

        var notisHistorik = await _db.NotificationDeliveryLogs
            .Where(l => l.UserId == userId)
            .OrderByDescending(l => l.SentAt)
            .Take(100)
            .Select(l => new { l.SentAt, l.Channel, l.Subject, l.Status })
            .ToListAsync();

        var ärenden = await _db.SupportTickets
            .Where(t => t.CreatedByUserId == userId)
            .OrderByDescending(t => t.CreatedAt)
            .ToListAsync();

        // Delade händelser (EventShareLog) — upptäckt 2026-09-13 att den här
        // saknades i exporten trots att den kopplas mot UserId när man delar
        // inloggad. Samma mönster som sparadeHandelser ovan.
        var deladeHandelser = await (
            from d in _db.EventShareLogs
            where d.UserId == userId
            join e in _db.Events on d.EventId equals e.Id into eJ
            from e in eJ.DefaultIfEmpty()
            join src in _db.Sources on e.SourceId equals src.Id into srcJ
            from src in srcJ.DefaultIfEmpty()
            orderby d.SharedAt descending
            select new { Titel = e != null ? e.Title : "Okänd/borttagen händelse", Kalla = src != null ? src.ShortName : "Okänd källa", d.SharedAt }
        ).ToListAsync();

        var ärendeIds = ärenden.Select(a => a.Id).ToList();
        var meddelanden = await _db.SupportTicketMessages
            .Where(m => ärendeIds.Contains(m.TicketId) && !m.IsInternal)
            .OrderBy(m => m.CreatedAt)
            .ToListAsync();

        var ärendenExport = ärenden.Select(a => new
        {
            ÄrendeId = $"SUP-{a.TicketNumber:0000}",
            a.Subject,
            a.Category,
            a.Status,
            a.CreatedAt,
            Meddelanden = meddelanden.Where(m => m.TicketId == a.Id).Select(m => new { m.SenderType, m.Text, m.CreatedAt }),
        });

        return Ok(new
        {
            Konto = new { user.Name, user.Email, user.CreatedAt, user.AuthProvider, user.EmailVerified },
            Kallor = kallor,
            SparadeHandelser = sparadeHandelser,
            DeladeHandelser = deladeHandelser,
            PolisenBevakningar = polisenBevakningar,
            Notisinstallningar = new
            {
                PerKalla = notisPerKalla,
                user.PushNyaHandelser,
                user.PushNyVersion,
                StorEj = storEj == null ? null : new
                {
                    storEj.IsEnabled,
                    StartTid = storEj.StartTime.ToString("HH:mm"),
                    SlutTid = storEj.EndTime.ToString("HH:mm"),
                },
            },
            NotisleveransHistorik = notisHistorik,
            Supportärenden = ärendenExport,
        });
    }

    // Self-service GDPR-radering (artikel 17) — samma 24h-fördröjda
    // anonymiseringsmekanism som AdminUsersController.Delete (kontot spärras
    // direkt, UserDeletionBackgroundService anonymiserar efter fristen).
    // IsActive=false blockerar inloggning direkt (se AuthService.LoginAsync),
    // så användaren kan inte logga in igen för att ångra sig — men får en
    // ångra-länk via mejl (DeletionCancelToken, se CancelDeletion nedan) som
    // inte kräver inloggning, länken ÄR beviset på identitet.
    [HttpDelete("me")]
    [EnableRateLimiting(AuthRateLimits.SensitiveAccount)]
    [Authorize]
    public async Task<IActionResult> DeleteMe()
    {
        var userId = Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var user = await _db.Users.FindAsync(userId);
        if (user == null) return NotFound();
        if (user.DeletionScheduledAt != null)
            return BadRequest(new { error = "Radering är redan schemalagd för ditt konto." });

        // Ett konto som en admin redan spärrat får inte använda radering för att komma runt spärren
        // (access-token gäller ≤15 min efter avstängning, och ångra-länken skulle annars häva den).
        if (!user.IsActive)
            return StatusCode(403, new { error = "Ditt konto är spärrat och kan inte raderas härifrån. Kontakta support om du vill ha hjälp med ditt konto." });

        // En admin som raderar sig själv skulle spärra kontot — låt aldrig den sista aktiva admin göra det.
        if (await AccountSuspension.IsLastActiveAdminAsync(_db, user))
            return BadRequest(new { error = "Du är den sista aktiva administratören och kan inte radera ditt konto." });

        user.IsActive = false;
        user.SuspendedAt ??= DateTime.UtcNow;
        user.SuspendedReason = AccountSuspension.UserDeletionReason;
        user.DeletionScheduledAt = DateTime.UtcNow.AddHours(24);
        user.DeletionCancelToken = Guid.NewGuid().ToString("N");

        _db.UserSettingAuditLogs.Add(new UserSettingAuditLog
        {
            UserId = userId,
            Setting = "account_deletion_requested",
            OldValue = null,
            NewValue = user.DeletionScheduledAt.ToString(),
            ChangedBy = "user",
        });

        await _db.SaveChangesAsync();

        var cancelLink = $"{_frontendUrl.TrimEnd('/')}/cancel-deletion?token={Uri.EscapeDataString(user.DeletionCancelToken)}";
        _ = _email.SendAccountDeletionScheduledAsync(user.Email, user.Name, cancelLink, user.DeletionScheduledAt.Value);

        return Ok(new { deletionScheduledAt = user.DeletionScheduledAt });
    }

    // Konsumerar DeletionCancelToken — kräver ingen inloggning (kontot är
    // spärrat, användaren kan inte logga in), länken i mejlet ÄR beviset på
    // identitet. Fungerar för både self-service- och admin-initierad radering,
    // eftersom båda sätter samma token.
    [HttpPost("cancel-deletion")]
    [AllowAnonymous]
    public async Task<IActionResult> CancelDeletion([FromBody] CancelDeletionRequest req) =>
        ToActionResult(await _auth.CancelDeletionAsync(req.Token));

    private IActionResult ToActionResult(AuthResult result)
    {
        if (!result.Success)
        {
            if (result.RetryAfter is { } retryAfter)
                Response.Headers.RetryAfter = ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString();
            return StatusCode(result.StatusCode, new { error = result.Error });
        }

        if (result.Tokens != null)
            return Ok(new
            {
                accessToken = result.Tokens.AccessToken,
                refreshToken = result.Tokens.RefreshToken,
                name = result.Tokens.Name,
                role = result.Tokens.Role,
                isNewUser = result.Tokens.IsNewUser,
            });

        return Ok(new { message = result.Message });
    }
}

public record LoginRequest(string Email, string Password);
public record RegisterRequest(string Name, string Email, string Password, bool AcceptedTerms);
public record GoogleLoginRequest(string IdToken, bool AcceptedTerms);
public record RefreshRequest(string RefreshToken);
public record UpdateMeRequest(string? Name, string? DisplayName = null);
// RefreshToken = enhetens egen refresh-token; den enda som behålls när övriga sessioner återkallas.
public record ChangePasswordRequest(string CurrentPassword, string NewPassword, string? RefreshToken = null);
public record ForgotPasswordRequest(string Email);
public record ResetPasswordRequest(string Token, string NewPassword);
public record VerifyEmailRequest(string Token);
public record RequestEmailChangeRequest(string NewEmail, string? CurrentPassword = null);
public record ConfirmEmailChangeRequest(string Token);
public record CancelDeletionRequest(string Token);
