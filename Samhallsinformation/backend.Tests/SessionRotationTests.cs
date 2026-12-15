namespace Samhallsinformation.Tests;

using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using NSubstitute;
using Samhallsinformation.Application.Aktivitetslogg;
using Samhallsinformation.Application.Auth;
using Samhallsinformation.Data;
using Samhallsinformation.Models;
using Samhallsinformation.Services;
using Xunit;

// Rotation av refresh-tokens och engångslänkar. SQLite-FIL med en egen anslutning per
// kontext, så att samtidiga anrop är samtidiga på riktigt (samma upplägg som
// PushClaimsConcurrencyTests).
public class SessionRotationTests : IDisposable
{
    private static readonly PasswordHasher<User> Hasher = new();

    private readonly string _path = Path.Combine(Path.GetTempPath(), $"sessions-{Guid.NewGuid():N}.db");
    private int _tokenCounter;

    private AppDbContext NewContext() =>
        new(new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite($"Data Source={_path};Default Timeout=30")
            .Options);

    private AppDbContext CreateDb()
    {
        var db = NewContext();
        db.Database.EnsureCreated();
        return db;
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        try { File.Delete(_path); } catch { /* bäst-ansträngning */ }
    }

    private AuthService NewService(AppDbContext db)
    {
        var tokens = Substitute.For<ITokenService>();
        tokens.HashToken(Arg.Any<string>()).Returns(ci => "hash:" + ci.Arg<string>());
        tokens.GenerateAccessToken(Arg.Any<User>()).Returns("access-token");
        tokens.GenerateRefreshToken().Returns(_ =>
        {
            var n = Interlocked.Increment(ref _tokenCounter);
            return ($"raw-{n}", $"hash:raw-{n}");
        });
        var config = Substitute.For<IConfiguration>();
        config["FRONTEND_URL"].Returns("https://test.local");
        return new AuthService(db, tokens, Hasher, Substitute.For<IEmailService>(),
            Substitute.For<IGoogleTokenValidator>(), Substitute.For<IPushNotificationService>(),
            Substitute.For<IAktivitetsloggService>(), new LoginThrottle(), config);
    }

    private static User NewUser(string email = "ada@example.com")
    {
        var user = new User { Name = "Ada", Email = email, AuthProvider = "local", EmailVerified = true };
        user.PasswordHash = Hasher.HashPassword(user, "gammalt-losen");
        return user;
    }

    private static RefreshToken Token(Guid userId, string raw, string? replacedBy = null, TimeSpan? revokedAgo = null) => new()
    {
        UserId = userId,
        TokenHash = "hash:" + raw,
        ExpiresAt = DateTime.UtcNow.AddDays(20),
        ReplacedByTokenHash = replacedBy == null ? null : "hash:" + replacedBy,
        RevokedAt = revokedAgo == null ? null : DateTime.UtcNow - revokedAgo,
    };

    private async Task<bool> IsActiveAsync(string raw)
    {
        using var db = NewContext();
        return (await db.RefreshTokens.SingleAsync(t => t.TokenHash == "hash:" + raw)).RevokedAt == null;
    }

    [Fact]
    public async Task Refresh_ConcurrentCallsWithSameToken_ExactlyOneSucceeds()
    {
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        // Många omgångar: utan atomär rotation är kapplöpningen inte garanterad i varje enskild.
        const int rounds = 15;
        for (var i = 0; i < rounds; i++) setup.RefreshTokens.Add(Token(user.Id, $"start-{i}"));
        await setup.SaveChangesAsync();

        for (var i = 0; i < rounds; i++)
        {
            var raw = $"start-{i}";
            using var gate = new ManualResetEventSlim(false);
            var calls = Enumerable.Range(0, 6).Select(_ => Task.Run(async () =>
            {
                using var ctx = NewContext();
                var service = NewService(ctx);
                gate.Wait();
                return await service.RefreshAsync(raw);
            })).ToArray();
            gate.Set();
            var results = await Task.WhenAll(calls);

            var winner = Assert.Single(results, r => r.Success);
            Assert.All(results.Where(r => !r.Success), r => Assert.Equal(401, r.StatusCode));
            // Vinnarens nya token överlever förlorarna.
            Assert.True(await IsActiveAsync(winner.Tokens!.RefreshToken));
        }
        Assert.Equal(rounds * 2, await setup.RefreshTokens.CountAsync());
    }

    [Fact]
    public async Task Refresh_ReusedRotatedToken_RevokesThatSessionChainOnly()
    {
        using var setup = CreateDb();
        var user = NewUser();
        var other = NewUser("annan@example.com");
        setup.Users.AddRange(user, other);
        setup.RefreshTokens.AddRange(
            Token(user.Id, "a", replacedBy: "b", revokedAgo: TimeSpan.FromHours(2)),
            Token(user.Id, "b", replacedBy: "c", revokedAgo: TimeSpan.FromHours(1)),
            Token(user.Id, "c"),
            Token(user.Id, "annan-enhet"),
            Token(other.Id, "annan-anvandare"));
        await setup.SaveChangesAsync();

        var result = await NewService(setup).RefreshAsync("a");

        Assert.Equal(401, result.StatusCode);
        Assert.False(await IsActiveAsync("c"));
        Assert.True(await IsActiveAsync("annan-enhet"));
        Assert.True(await IsActiveAsync("annan-anvandare"));
    }

    [Fact]
    public async Task Refresh_ReusedWithinGracePeriod_Returns401_ButKeepsNewSession()
    {
        // Två flikar utan Web Locks: den långsamma skickar den nyss roterade token. Den
        // tar sedan över den nya ur localStorage, så den nya måste fortfarande gälla.
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        setup.RefreshTokens.AddRange(
            Token(user.Id, "a", replacedBy: "b", revokedAgo: TimeSpan.FromSeconds(5)),
            Token(user.Id, "b"));
        await setup.SaveChangesAsync();

        var result = await NewService(setup).RefreshAsync("a");

        Assert.Equal(401, result.StatusCode);
        Assert.True(await IsActiveAsync("b"));
    }

    [Fact]
    public async Task Refresh_LoggedOutToken_DoesNotAffectOtherSessions()
    {
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        setup.RefreshTokens.AddRange(
            Token(user.Id, "utloggad", revokedAgo: TimeSpan.FromHours(1)),
            Token(user.Id, "annan-enhet"));
        await setup.SaveChangesAsync();

        var result = await NewService(setup).RefreshAsync("utloggad");

        Assert.Equal(401, result.StatusCode);
        Assert.True(await IsActiveAsync("annan-enhet"));
    }

    [Fact]
    public async Task Refresh_ReusedTokenPastItsExpiry_StillRevokesSession()
    {
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        var old = Token(user.Id, "a", replacedBy: "b", revokedAgo: TimeSpan.FromDays(30));
        old.ExpiresAt = DateTime.UtcNow.AddDays(-1);
        setup.RefreshTokens.AddRange(old, Token(user.Id, "b"));
        await setup.SaveChangesAsync();

        Assert.Equal(401, (await NewService(setup).RefreshAsync("a")).StatusCode);
        Assert.False(await IsActiveAsync("b"));
    }

    [Fact]
    public async Task Refresh_ReuseWhileSuccessorRotates_LeavesNoActiveToken()
    {
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        const int rounds = 25;
        for (var i = 0; i < rounds; i++)
            setup.RefreshTokens.AddRange(
                Token(user.Id, $"a{i}", replacedBy: $"b{i}", revokedAgo: TimeSpan.FromHours(1)),
                Token(user.Id, $"b{i}"));
        await setup.SaveChangesAsync();

        for (var i = 0; i < rounds; i++)
        {
            using var gate = new ManualResetEventSlim(false);
            var calls = new[] { $"a{i}", $"b{i}" }.Select(raw => Task.Run(async () =>
            {
                using var ctx = NewContext();
                var service = NewService(ctx);
                gate.Wait();
                return await service.RefreshAsync(raw);
            })).ToArray();
            gate.Set();
            await Task.WhenAll(calls);
        }

        Assert.Equal(0, await setup.RefreshTokens.CountAsync(t => t.RevokedAt == null));
    }

    [Theory]
    [InlineData("a")] // redan roterad: utloggning medan en förnyelse pågick
    [InlineData("b")]
    public async Task Logout_ClosesTheSession_ButNotOtherDevices(string raw)
    {
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        setup.RefreshTokens.AddRange(
            Token(user.Id, "a", replacedBy: "b", revokedAgo: TimeSpan.FromSeconds(1)),
            Token(user.Id, "b"),
            Token(user.Id, "annan-enhet"));
        await setup.SaveChangesAsync();

        Assert.True((await NewService(setup).LogoutAsync(raw)).Success);

        Assert.False(await IsActiveAsync("b"));
        Assert.True(await IsActiveAsync("annan-enhet"));
    }

    [Fact]
    public async Task Refresh_CircularChain_Terminates()
    {
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        setup.RefreshTokens.AddRange(
            Token(user.Id, "a", replacedBy: "b", revokedAgo: TimeSpan.FromHours(1)),
            Token(user.Id, "b", replacedBy: "a", revokedAgo: TimeSpan.FromHours(1)));
        await setup.SaveChangesAsync();

        var result = await NewService(setup).RefreshAsync("a").WaitAsync(TimeSpan.FromSeconds(10));

        Assert.Equal(401, result.StatusCode);
    }

    [Fact]
    public async Task ResetPassword_ClosesAllOtherLinksForTheUser()
    {
        using var setup = CreateDb();
        var user = NewUser();
        var other = NewUser("annan@example.com");
        setup.Users.AddRange(user, other);
        var older = new PasswordResetToken { UserId = user.Id };
        var newer = new PasswordResetToken { UserId = user.Id };
        var others = new PasswordResetToken { UserId = other.Id };
        var emailChange = new EmailChangeToken { UserId = user.Id, NewEmail = "ny@example.com" };
        setup.PasswordResetTokens.AddRange(older, newer, others);
        setup.EmailChangeTokens.Add(emailChange);
        await setup.SaveChangesAsync();

        Assert.True((await NewService(setup).ResetPasswordAsync(newer.Token, "nytt-losenord-1")).Success);

        using var db = NewContext();
        var service = NewService(db);
        Assert.Equal(400, (await service.ResetPasswordAsync(older.Token, "annat-losenord-2")).StatusCode);
        Assert.Equal(400, (await service.ConfirmEmailChangeAsync(emailChange.Token)).StatusCode);
        Assert.Equal("ada@example.com", (await db.Users.SingleAsync(u => u.Id == user.Id)).Email);
        Assert.Null((await db.PasswordResetTokens.SingleAsync(t => t.Id == others.Id)).UsedAt);
    }

    [Fact]
    public async Task RequestPasswordReset_KeepsEarlierLinkUsable()
    {
        // Den som klickar "skicka igen" och öppnar det första mejlet ska inte mötas av en död länk.
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        var first = new PasswordResetToken { UserId = user.Id };
        setup.PasswordResetTokens.Add(first);
        await setup.SaveChangesAsync();

        await NewService(setup).RequestPasswordResetAsync(user.Email);

        Assert.True((await NewService(setup).ResetPasswordAsync(first.Token, "nytt-losenord-1")).Success);
    }

    [Fact]
    public async Task ChangePassword_ClosesOpenResetAndEmailChangeLinks()
    {
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        var reset = new PasswordResetToken { UserId = user.Id };
        var change = new EmailChangeToken { UserId = user.Id, NewEmail = "ny@example.com" };
        setup.PasswordResetTokens.Add(reset);
        setup.EmailChangeTokens.Add(change);
        await setup.SaveChangesAsync();

        Assert.True((await NewService(setup).ChangePasswordAsync(user.Id, "gammalt-losen", "nytt-losenord-1", null)).Success);

        Assert.Equal(400, (await NewService(setup).ResetPasswordAsync(reset.Token, "annat-losenord-2")).StatusCode);
        Assert.Equal(400, (await NewService(setup).ConfirmEmailChangeAsync(change.Token)).StatusCode);
    }

    [Fact]
    public async Task ConfirmEmailChange_ClosesResetLinksSentToOldAddress()
    {
        using var setup = CreateDb();
        var user = NewUser();
        setup.Users.Add(user);
        var reset = new PasswordResetToken { UserId = user.Id };
        var change = new EmailChangeToken { UserId = user.Id, NewEmail = "ny@example.com" };
        setup.PasswordResetTokens.Add(reset);
        setup.EmailChangeTokens.Add(change);
        await setup.SaveChangesAsync();

        Assert.True((await NewService(setup).ConfirmEmailChangeAsync(change.Token)).Success);

        Assert.Equal(400, (await NewService(setup).ResetPasswordAsync(reset.Token, "nytt-losenord-1")).StatusCode);
    }
}
