namespace Samhallsinformation.Tests;

using System.Net;
using System.Reflection;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using NSubstitute;
using NSubstitute.ExceptionExtensions;
using Samhallsinformation.Application.Aktivitetslogg;
using Samhallsinformation.Application.Auth;
using Samhallsinformation.Controllers;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Samhallsinformation.Services;
using Xunit;

// Tak, namngränser och ovanliga fel i inloggningen.
public class AuthLimitsTests
{
    // Sparar en konkurrerande användare precis innan den första sparningen, alltså efter att
    // tjänsten kontrollerat att adressen är ledig. Ger krocken varje gång, utan tur.
    private sealed class CompetingInsert(SqliteConnection connection, User competitor) : SaveChangesInterceptor
    {
        private bool _done;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
        {
            if (!_done)
            {
                _done = true;
                await using var other = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(connection).Options);
                other.Users.Add(competitor);
                await other.SaveChangesAsync(ct);
            }
            return result;
        }
    }

    private static AppDbContext WithCompetitor(AppDbContext first, User competitor)
    {
        var connection = (SqliteConnection)first.Database.GetDbConnection();
        return new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .AddInterceptors(new CompetingInsert(connection, competitor))
            .Options);
    }

    private static AuthService NewService(AppDbContext db, IGoogleTokenValidator? google = null)
    {
        var tokens = Substitute.For<ITokenService>();
        tokens.GenerateAccessToken(Arg.Any<User>()).Returns("access-token");
        tokens.GenerateRefreshToken().Returns(_ => ("raw", "hash:" + Guid.NewGuid()));
        var config = Substitute.For<IConfiguration>();
        config["FRONTEND_URL"].Returns("https://test.local");
        return new AuthService(db, tokens, new PasswordHasher<User>(), Substitute.For<IEmailService>(),
            google ?? Substitute.For<IGoogleTokenValidator>(), Substitute.For<IPushNotificationService>(),
            Substitute.For<IAktivitetsloggService>(), new LoginThrottle(), config);
    }

    private static IGoogleTokenValidator Google(string name)
    {
        var google = Substitute.For<IGoogleTokenValidator>();
        google.ValidateAsync("google-token").Returns(new GooglePayload("ada@example.com", name, true));
        return google;
    }

    private static User Ada(string provider = "local") =>
        new() { Name = "Ada", Email = "ada@example.com", PasswordHash = "x", AuthProvider = provider, EmailVerified = true };

    // ---------- Samtidiga registreringar ----------

    [Fact]
    public async Task Register_EmailTakenBetweenCheckAndSave_Returns409()
    {
        using var first = TestDb.Create();
        using var db = WithCompetitor(first, Ada());

        var result = await NewService(db).RegisterAsync("Ada", "ada@example.com", "ett-losenord-1", true);

        Assert.Equal(409, result.StatusCode);
        Assert.Equal(1, await first.Users.CountAsync());
    }

    [Fact]
    public async Task GoogleLogin_AccountCreatedConcurrently_Returns409_AndLeavesAccountAlone()
    {
        using var first = TestDb.Create();
        using var db = WithCompetitor(first, Ada("google"));

        var result = await NewService(db, Google("Ada")).GoogleLoginAsync("google-token", true);

        Assert.Equal(409, result.StatusCode);
        Assert.Equal(1, await first.Users.CountAsync());
        Assert.Equal(0, await first.RefreshTokens.CountAsync());
    }

    [Fact]
    public async Task Register_AccountTakenOverByGoogleDuringNotifications_LeavesNoActiveSessionForRegistrant()
    {
        using var db = TestDb.Create();
        var config = Substitute.For<IConfiguration>();
        config["FRONTEND_URL"].Returns("https://test.local");
        var tokens = Substitute.For<ITokenService>();
        tokens.GenerateAccessToken(Arg.Any<User>()).Returns("access-token");
        tokens.GenerateRefreshToken().Returns(_ => ("raw", "hash:" + Guid.NewGuid()));
        // Aktivitetsloggen skrivs efter att kontot sparats: där loggar adressens ägare in med Google.
        var log = Substitute.For<IAktivitetsloggService>();
        log.WhenForAnyArgs(l => l.LogAsync(default!, default!, default!, default!)).Do(_ =>
        {
            using var other = TestDb.CreateSecondContext(db);
            if (!other.Users.Any(u => u.AuthProvider == "local")) return;
            Assert.True(NewService(other, Google("Ada")).GoogleLoginAsync("google-token", true).GetAwaiter().GetResult().Success);
        });
        var service = new AuthService(db, tokens, new PasswordHasher<User>(), Substitute.For<IEmailService>(),
            Substitute.For<IGoogleTokenValidator>(), Substitute.For<IPushNotificationService>(), log, new LoginThrottle(), config);

        await service.RegisterAsync("Någon", "ada@example.com", "ett-losenord-1", true);

        using var check = TestDb.CreateSecondContext(db);
        Assert.Equal("google", (await check.Users.SingleAsync()).AuthProvider);
        Assert.Single(await check.RefreshTokens.Where(t => t.RevokedAt == null).ToListAsync()); // bara Google-sessionen
    }

    [Fact]
    public async Task ConfirmEmailChange_AddressTakenBetweenCheckAndSave_Returns409_AndChangesNothing()
    {
        using var first = TestDb.Create();
        var user = new User { Name = "Bo", Email = "bo@example.com", PasswordHash = "x" };
        var change = new EmailChangeToken { UserId = user.Id, NewEmail = "ada@example.com" };
        first.Users.Add(user);
        first.EmailChangeTokens.Add(change);
        await first.SaveChangesAsync();
        first.ChangeTracker.Clear();
        using var db = WithCompetitor(first, Ada());

        var result = await NewService(db).ConfirmEmailChangeAsync(change.Token);

        Assert.Equal(409, result.StatusCode);
        Assert.Equal("bo@example.com", (await first.Users.SingleAsync(u => u.Id == user.Id)).Email);
    }

    // ---------- Google ----------

    [Fact]
    public async Task GoogleLogin_GoogleUnreachable_Returns503()
    {
        using var db = TestDb.Create();
        var google = Substitute.For<IGoogleTokenValidator>();
        google.ValidateAsync(Arg.Any<string>()).ThrowsAsync(new GoogleUnavailableException(new HttpRequestException()));

        Assert.Equal(503, (await NewService(db, google).GoogleLoginAsync("google-token", true)).StatusCode);
    }

    [Theory]
    [InlineData("skräp")]
    [InlineData("a.b.c")]
    [InlineData("!!!.???.***")]
    [InlineData("bnVsbA.bnVsbA.bnVsbA")] // "null" som JSON
    public async Task GoogleTokenValidator_Garbage_ReturnsNull(string token)
    {
        var config = Substitute.For<IConfiguration>();
        config["GOOGLE_CLIENT_ID"].Returns("client-id");

        Assert.Null(await new GoogleTokenValidator(config).ValidateAsync(token));
    }

    // ---------- Namn ----------

    [Theory]
    [InlineData(100, 200)]
    [InlineData(101, 400)]
    public async Task Register_NameLength(int length, int expected)
    {
        using var db = TestDb.Create();
        var result = await NewService(db).RegisterAsync(new string('å', length), "ada@example.com", "ett-losenord-1", true);
        Assert.Equal(expected, result.StatusCode);
    }

    [Fact]
    public async Task GoogleLogin_LongName_IsShortened()
    {
        using var db = TestDb.Create();

        Assert.True((await NewService(db, Google(new string('a', 99) + "😀😀")).GoogleLoginAsync("google-token", true)).Success);

        Assert.Equal(new string('a', 99), (await db.Users.SingleAsync()).Name);
    }

    [Fact]
    public async Task UpdateMe_TooLongNameOrDisplayName_Returns400_AndChangesNothing()
    {
        using var db = TestDb.Create();
        var user = Ada();
        user.Role = "Support";
        db.Users.Add(user);
        await db.SaveChangesAsync();
        var controller = new AuthController(NewService(db), Substitute.For<ITokenService>(), db,
            new PasswordHasher<User>(), Substitute.For<IEmailService>(), Substitute.For<IConfiguration>())
        {
            ControllerContext = new ControllerContext { HttpContext = Context("203.0.113.5", user.Id) },
        };
        var tooLong = new string('a', NamePolicy.MaxLength + 1);

        Assert.IsType<BadRequestObjectResult>(await controller.UpdateMe(new UpdateMeRequest(tooLong)));
        Assert.IsType<BadRequestObjectResult>(await controller.UpdateMe(new UpdateMeRequest(null, tooLong)));

        db.ChangeTracker.Clear();
        var saved = await db.Users.SingleAsync();
        Assert.Equal("Ada", saved.Name);
        Assert.Null(saved.DisplayName);
    }

    // ---------- Tak ----------

    private static DefaultHttpContext Context(string ip, Guid? userId = null)
    {
        var ctx = new DefaultHttpContext();
        ctx.Connection.RemoteIpAddress = IPAddress.Parse(ip);
        if (userId != null)
            ctx.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId.ToString()!)], "test"));
        return ctx;
    }

    [Fact]
    public void AuthController_DefaultsToStrictestLimit() =>
        Assert.Equal(AuthRateLimits.Anonymous, typeof(AuthController).GetCustomAttribute<EnableRateLimitingAttribute>()!.PolicyName);

    [Theory]
    [InlineData(nameof(AuthController.Login), null)]
    [InlineData(nameof(AuthController.Register), null)]
    [InlineData(nameof(AuthController.Google), null)]
    [InlineData(nameof(AuthController.ForgotPassword), null)]
    [InlineData(nameof(AuthController.ResetPassword), null)]
    [InlineData(nameof(AuthController.Refresh), AuthRateLimits.Session)]
    [InlineData(nameof(AuthController.Logout), AuthRateLimits.Session)]
    [InlineData(nameof(AuthController.Me), AuthRateLimits.Account)]
    [InlineData(nameof(AuthController.UpdateMe), AuthRateLimits.Account)]
    [InlineData(nameof(AuthController.ChangePassword), AuthRateLimits.SensitiveAccount)]
    [InlineData(nameof(AuthController.RequestEmailChange), AuthRateLimits.SensitiveAccount)]
    [InlineData(nameof(AuthController.ResendVerification), AuthRateLimits.SensitiveAccount)]
    public void Endpoint_HasExpectedLimit(string method, string? policy) => // null = klassens strängaste
        Assert.Equal(policy, typeof(AuthController).GetMethod(method)!.GetCustomAttribute<EnableRateLimitingAttribute>()?.PolicyName);

    [Fact]
    public void AccountLimits_ArePerUser_NotPerIp()
    {
        Guid a = Guid.NewGuid(), b = Guid.NewGuid();
        Assert.NotEqual(
            AuthRateLimits.AccountPartition(Context("203.0.113.5", a)).PartitionKey,
            AuthRateLimits.AccountPartition(Context("203.0.113.5", b)).PartitionKey);
        Assert.Equal(
            AuthRateLimits.SensitiveAccountPartition(Context("203.0.113.5", a)).PartitionKey,
            AuthRateLimits.SensitiveAccountPartition(Context("203.0.113.6", a)).PartitionKey);
    }

    [Fact]
    public void SensitivePerIpLimit_AppliesOnlyToSensitiveEndpoints_AndAcrossUsers()
    {
        static DefaultHttpContext For(string policy)
        {
            var ctx = Context("203.0.113.5", Guid.NewGuid());
            ctx.SetEndpoint(new Endpoint(null, new EndpointMetadataCollection(new EnableRateLimitingAttribute(policy)), "test"));
            return ctx;
        }
        using var limiter = PartitionedRateLimiter.Create<HttpContext, string>(AuthRateLimits.SensitivePerIpPartition);

        for (var i = 0; i < AuthRateLimits.SensitivePerIpPermitLimit; i++)
            Assert.True(limiter.AttemptAcquire(For(AuthRateLimits.SensitiveAccount)).IsAcquired);
        Assert.False(limiter.AttemptAcquire(For(AuthRateLimits.SensitiveAccount)).IsAcquired);
        Assert.True(limiter.AttemptAcquire(For(AuthRateLimits.Account)).IsAcquired);
        Assert.True(limiter.AttemptAcquire(Context("203.0.113.5")).IsAcquired);
    }

    [Fact]
    public void AnonymousLimit_AllowsFivePerIp()
    {
        var partition = AuthRateLimits.AnonymousPartition(Context("203.0.113.5"));
        using var limiter = partition.Factory(partition.PartitionKey);
        for (var i = 0; i < 5; i++) Assert.True(limiter.AttemptAcquire().IsAcquired);
        Assert.False(limiter.AttemptAcquire().IsAcquired);
    }

    [Fact]
    public void Webhook_HasRequestSizeLimit() =>
        Assert.NotNull(typeof(WebhooksController).GetMethod(nameof(WebhooksController.ResendInbound))!.GetCustomAttribute<RequestSizeLimitAttribute>());
}
