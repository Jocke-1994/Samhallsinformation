namespace Samhallsinformation.Infrastructure;

using Microsoft.EntityFrameworkCore;
using Samhallsinformation.Application.Auth;
using Samhallsinformation.Application.Events;
using Samhallsinformation.Application.Faq;
using Samhallsinformation.Application.Sources;
using Samhallsinformation.Data;
using Samhallsinformation.Ingestors;
using Samhallsinformation.Models;

/// <summary>
/// Uppstartens migrerings- och seed-logik (V4-6b, enhet-8 G6). Extraherad ur <c>Program.cs</c>
/// (seam b, oförändrad logik — ren flytt) så att en riktig <see cref="Microsoft.AspNetCore.Builder.WebApplication"/>
/// byggd i ett test kan köra EXAKT samma migreringar + raw-SQL-block + seedning som produktionen gör,
/// mot en riktig (t.ex. tom Testcontainers-) databas — inte en handskriven approximation av starten.
///
/// Innehåller: migrationsstartens historik-probe (V2-1, PR #605 — <see cref="StartupSchemaGuard"/>
/// beslutar Migrate/ResetLegacySchema/Abort, aldrig ett gissat DROP vid ett undersökningsfel),
/// alla <c>pendingMigrations.Contains(...)</c>-raw-SQL-block, <c>MigrateAsync()</c>, källseedning,
/// FAQ-seedning, e-postnormaliseringens datafix och admin-seedningen.
/// </summary>
public static class DatabaseBootstrapper
{
    public static async Task RunAsync(WebApplication app)
    {
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ingestors = scope.ServiceProvider.GetRequiredService<IEnumerable<IIngestor>>();

            // V4-6b: "databaseUrl != null || pgHost != null" (Program.cs-lokala variabler, inte
            // nåbara härifrån) ersatt med db.Database.IsNpgsql() — samma sanning (kontexten är
            // Npgsql om och bara om en av de två miljövariablerna var satt vid AddDbContext),
            // men läst av den faktiskt konfigurerade providern istället för att duplicera
            // env-var-kollen. Redan använt mönster i EventsUniqueIndex.cs/SourceIdSequence.cs.
            if (db.Database.IsNpgsql())
            {
                // Helt tom databas: schemat byggs från modellen, och resten går den vanliga vägen.
                if (await EmptyPostgresSchema.CreateIfEmptyAsync(db))
                    app.Logger.LogInformation("Tom PostgreSQL-databas: schemat skapades från modellen.");

                // Beslutet ligger i StartupSchemaGuard (E2#2): aldrig DROP p.g.a. ett undantag och
                // aldrig DROP när databasen innehåller data. En krasch vid start är bättre än dataförlust.
                var schemaDecision = StartupSchemaGuard.Decide(await StartupSchemaGuard.InspectAsync(db));
                if (schemaDecision.Action == SchemaAction.Abort)
                {
                    app.Logger.LogError("Startavbrott: {Reason}", schemaDecision.Reason);
                    throw new InvalidOperationException(schemaDecision.Reason);
                }

                if (schemaDecision.Action == SchemaAction.ResetLegacySchema)
                {
                    // Ingen migrationshistorik och inga data → droppa och skapa fresh med MigrateAsync
                    await db.Database.ExecuteSqlRawAsync(@"
                        DROP TABLE IF EXISTS ""Events"";
                        DROP TABLE IF EXISTS ""UserPreferences"";
                        DROP TABLE IF EXISTS ""Sources"";
                        DROP TABLE IF EXISTS ""__EFMigrationsHistory"";
                    ");
                }
                else
                {
                    // Historik finns — fixa SQLite-typade kolumner om de finns kvar från gammal migration
                    await db.Database.ExecuteSqlRawAsync(@"
                        DO $$
                        BEGIN
                          IF EXISTS (
                            SELECT 1 FROM information_schema.columns
                            WHERE table_name='Sources' AND column_name='IsActive' AND data_type='integer'
                          ) THEN
                            ALTER TABLE ""Events""          ALTER COLUMN ""IsNational"" TYPE boolean   USING (""IsNational""::boolean);
                            ALTER TABLE ""Sources""         ALTER COLUMN ""IsActive""   TYPE boolean   USING (""IsActive""::boolean);
                            ALTER TABLE ""UserPreferences"" ALTER COLUMN ""IsActive""   TYPE boolean   USING (""IsActive""::boolean);
                            ALTER TABLE ""Events""          DROP CONSTRAINT ""PK_Events"";
                            ALTER TABLE ""Events""          ALTER COLUMN ""Id""         TYPE uuid      USING (""Id""::uuid);
                            ALTER TABLE ""Events""          ADD  CONSTRAINT ""PK_Events"" PRIMARY KEY (""Id"");
                            ALTER TABLE ""UserPreferences"" DROP CONSTRAINT ""PK_UserPreferences"";
                            ALTER TABLE ""UserPreferences"" ALTER COLUMN ""Id""         TYPE uuid      USING (""Id""::uuid);
                            ALTER TABLE ""UserPreferences"" ADD  CONSTRAINT ""PK_UserPreferences"" PRIMARY KEY (""Id"");
                            ALTER TABLE ""Events""          ALTER COLUMN ""PublishedAt"" TYPE timestamp with time zone USING (""PublishedAt""::timestamp with time zone);
                            ALTER TABLE ""Events""          ALTER COLUMN ""IngestedAt""  TYPE timestamp with time zone USING (""IngestedAt""::timestamp with time zone);
                          END IF;
                        END $$;
                    ");
                }

                // Säkerställ att Sources.Id har en sequence för auto-increment (saknades i SQLite-migrationen).
                // to_regclass ser även identity-sekvenser, som information_schema.sequences döljer.
                await db.Database.ExecuteSqlRawAsync(@"
                    DO $$
                    BEGIN
                      IF to_regclass('""Sources_Id_seq""') IS NULL THEN
                        CREATE SEQUENCE ""Sources_Id_seq"";
                        PERFORM setval('""Sources_Id_seq""', COALESCE((SELECT MAX(""Id"") FROM ""Sources""), 0) + 1, false);
                        ALTER TABLE ""Sources"" ALTER COLUMN ""Id"" SET DEFAULT nextval('""Sources_Id_seq""');
                      END IF;
                    END $$;
                ");

                // Konvertera Users.Id från text till uuid INNAN MigrateAsync
                // (nya tabeller skapar UserId som uuid — FK kräver att Users.Id också är uuid)
                await db.Database.ExecuteSqlRawAsync(@"
                    DO $$
                    BEGIN
                      IF EXISTS (
                        SELECT 1 FROM information_schema.columns
                        WHERE table_name='Users' AND column_name='Id' AND data_type='text'
                      ) THEN
                        ALTER TABLE ""Users"" DROP CONSTRAINT IF EXISTS ""PK_Users"";
                        ALTER TABLE ""Users"" ALTER COLUMN ""Id"" TYPE uuid USING (""Id""::uuid);
                        ALTER TABLE ""Users"" ADD CONSTRAINT ""PK_Users"" PRIMARY KEY (""Id"");
                      END IF;
                    END $$;
                ");

                // EF Core använder Designer.cs-snapshot för att bestämma typer, inte Up()-metoden.
                // SQLite-genererade migrationer har HasColumnType("TEXT") för uuid/bool/timestamp.
                // Kör dessa manuellt som raw SQL med korrekta PostgreSQL-typer.
                var pendingMigrations = (await db.Database.GetPendingMigrationsAsync()).ToHashSet();

                if (pendingMigrations.Contains("20260630100030_AddUserSystem"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""CreatedAt"" timestamptz NOT NULL DEFAULT '0001-01-01 00:00:00+00'::timestamptz;

                        CREATE TABLE IF NOT EXISTS ""NotificationDeliveryLogs"" (
                            ""Id""           uuid NOT NULL,
                            ""UserId""       uuid NOT NULL,
                            ""SourceId""     INTEGER,
                            ""Channel""      TEXT NOT NULL,
                            ""Recipient""    TEXT NOT NULL,
                            ""Subject""      TEXT NOT NULL,
                            ""Body""         TEXT NOT NULL,
                            ""Status""       TEXT NOT NULL,
                            ""ErrorMessage"" TEXT,
                            ""SentAt""       timestamptz NOT NULL,
                            CONSTRAINT ""PK_NotificationDeliveryLogs"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_NotificationDeliveryLogs_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE TABLE IF NOT EXISTS ""UserDevices"" (
                            ""Id""           uuid NOT NULL,
                            ""UserId""       uuid NOT NULL,
                            ""Token""        TEXT NOT NULL,
                            ""DeviceName""   TEXT NOT NULL,
                            ""Platform""     TEXT NOT NULL,
                            ""RegisteredAt"" timestamptz NOT NULL,
                            ""LastSeenAt""   timestamptz NOT NULL,
                            CONSTRAINT ""PK_UserDevices"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_UserDevices_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE TABLE IF NOT EXISTS ""UserDoNotDisturbSchedules"" (
                            ""Id""        uuid NOT NULL,
                            ""UserId""    uuid NOT NULL,
                            ""IsEnabled"" BOOLEAN NOT NULL,
                            ""StartTime"" TIME NOT NULL,
                            ""EndTime""   TIME NOT NULL,
                            CONSTRAINT ""PK_UserDoNotDisturbSchedules"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_UserDoNotDisturbSchedules_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE TABLE IF NOT EXISTS ""UserNotificationSettings"" (
                            ""Id""           uuid NOT NULL,
                            ""UserId""       uuid NOT NULL,
                            ""SourceId""     INTEGER NOT NULL,
                            ""PushEnabled""  BOOLEAN NOT NULL,
                            ""EmailEnabled"" BOOLEAN NOT NULL,
                            ""SmsEnabled""   BOOLEAN NOT NULL,
                            CONSTRAINT ""PK_UserNotificationSettings"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_UserNotificationSettings_Sources_SourceId""
                                FOREIGN KEY (""SourceId"") REFERENCES ""Sources"" (""Id"") ON DELETE CASCADE,
                            CONSTRAINT ""FK_UserNotificationSettings_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE TABLE IF NOT EXISTS ""UserSettingAuditLogs"" (
                            ""Id""         uuid NOT NULL,
                            ""UserId""     uuid NOT NULL,
                            ""Setting""    TEXT NOT NULL,
                            ""OldValue""   TEXT,
                            ""NewValue""   TEXT,
                            ""ChangedBy""  TEXT NOT NULL,
                            ""ChangedAt""  timestamptz NOT NULL,
                            CONSTRAINT ""PK_UserSettingAuditLogs"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_UserSettingAuditLogs_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE TABLE IF NOT EXISTS ""UserSourcePreferences"" (
                            ""Id""        uuid NOT NULL,
                            ""UserId""    uuid NOT NULL,
                            ""SourceId""  INTEGER NOT NULL,
                            ""IsActive""  BOOLEAN NOT NULL,
                            ""SortOrder"" INTEGER NOT NULL,
                            CONSTRAINT ""PK_UserSourcePreferences"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_UserSourcePreferences_Sources_SourceId""
                                FOREIGN KEY (""SourceId"") REFERENCES ""Sources"" (""Id"") ON DELETE CASCADE,
                            CONSTRAINT ""FK_UserSourcePreferences_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE INDEX IF NOT EXISTS ""IX_NotificationDeliveryLogs_SentAt""       ON ""NotificationDeliveryLogs""  (""SentAt"");
                        CREATE INDEX IF NOT EXISTS ""IX_NotificationDeliveryLogs_UserId""        ON ""NotificationDeliveryLogs""  (""UserId"");
                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_UserDevices_Token""               ON ""UserDevices""               (""Token"");
                        CREATE INDEX IF NOT EXISTS ""IX_UserDevices_UserId""                     ON ""UserDevices""               (""UserId"");
                        CREATE INDEX IF NOT EXISTS ""IX_UserDoNotDisturbSchedules_UserId""       ON ""UserDoNotDisturbSchedules"" (""UserId"");
                        CREATE INDEX IF NOT EXISTS ""IX_UserNotificationSettings_SourceId""      ON ""UserNotificationSettings""  (""SourceId"");
                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_UserNotificationSettings_UserId_SourceId""
                            ON ""UserNotificationSettings"" (""UserId"", ""SourceId"");
                        CREATE INDEX IF NOT EXISTS ""IX_UserSettingAuditLogs_ChangedAt""         ON ""UserSettingAuditLogs""      (""ChangedAt"");
                        CREATE INDEX IF NOT EXISTS ""IX_UserSettingAuditLogs_UserId""            ON ""UserSettingAuditLogs""      (""UserId"");
                        CREATE INDEX IF NOT EXISTS ""IX_UserSourcePreferences_SourceId""         ON ""UserSourcePreferences""     (""SourceId"");
                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_UserSourcePreferences_UserId_SourceId""
                            ON ""UserSourcePreferences"" (""UserId"", ""SourceId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260630100030_AddUserSystem', '10.0.9')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260630104120_AddPasswordResetToken"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""PasswordResetTokens"" (
                            ""Id""        uuid NOT NULL,
                            ""UserId""    uuid NOT NULL,
                            ""Token""     TEXT NOT NULL,
                            ""ExpiresAt"" timestamptz NOT NULL,
                            ""UsedAt""    timestamptz,
                            CONSTRAINT ""PK_PasswordResetTokens"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_PasswordResetTokens_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_PasswordResetTokens_Token""  ON ""PasswordResetTokens"" (""Token"");
                        CREATE INDEX IF NOT EXISTS ""IX_PasswordResetTokens_UserId""         ON ""PasswordResetTokens"" (""UserId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260630104120_AddPasswordResetToken', '10.0.9')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260718181116_AddRefreshTokens"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""RefreshTokens"" (
                            ""Id""                  uuid NOT NULL,
                            ""UserId""              uuid NOT NULL,
                            ""TokenHash""           TEXT NOT NULL,
                            ""ExpiresAt""           timestamptz NOT NULL,
                            ""CreatedAt""           timestamptz NOT NULL,
                            ""RevokedAt""           timestamptz,
                            ""ReplacedByTokenHash"" TEXT,
                            CONSTRAINT ""PK_RefreshTokens"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_RefreshTokens_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_RefreshTokens_TokenHash"" ON ""RefreshTokens"" (""TokenHash"");
                        CREATE INDEX IF NOT EXISTS ""IX_RefreshTokens_UserId""           ON ""RefreshTokens"" (""UserId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260718181116_AddRefreshTokens', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260727131818_AddUserPolisenFilter"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""UserPolisenFilters"" (
                            ""UserId""         uuid NOT NULL,
                            ""KategorierJson"" TEXT,
                            ""OmradenJson""    TEXT,
                            CONSTRAINT ""PK_UserPolisenFilters"" PRIMARY KEY (""UserId""),
                            CONSTRAINT ""FK_UserPolisenFilters_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260727131818_AddUserPolisenFilter', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260727214406_AddUserSavedEvent"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""UserSavedEvents"" (
                            ""Id""      uuid NOT NULL,
                            ""UserId""  uuid NOT NULL,
                            ""EventId"" uuid NOT NULL,
                            ""SavedAt"" timestamptz NOT NULL,
                            CONSTRAINT ""PK_UserSavedEvents"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_UserSavedEvents_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE,
                            CONSTRAINT ""FK_UserSavedEvents_Events_EventId""
                                FOREIGN KEY (""EventId"") REFERENCES ""Events"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_UserSavedEvents_UserId_EventId"" ON ""UserSavedEvents"" (""UserId"", ""EventId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260727214406_AddUserSavedEvent', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260803031558_AddPushSupport"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        DROP INDEX IF EXISTS ""IX_UserDevices_Token"";
                        ALTER TABLE ""UserDevices"" DROP COLUMN IF EXISTS ""Token"";
                        ALTER TABLE ""UserDevices"" ADD COLUMN IF NOT EXISTS ""Endpoint"" TEXT NOT NULL DEFAULT '';
                        ALTER TABLE ""UserDevices"" ADD COLUMN IF NOT EXISTS ""P256dh""   TEXT NOT NULL DEFAULT '';
                        ALTER TABLE ""UserDevices"" ADD COLUMN IF NOT EXISTS ""Auth""     TEXT NOT NULL DEFAULT '';
                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_UserDevices_Endpoint"" ON ""UserDevices"" (""Endpoint"");

                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""PushEnabled"" boolean NOT NULL DEFAULT true;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260803031558_AddPushSupport', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260803131738_AddSupportTickets"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""SupportTickets"" (
                            ""Id""               uuid NOT NULL,
                            ""TicketNumber""     integer NOT NULL,
                            ""Subject""          TEXT NOT NULL,
                            ""Category""         TEXT NOT NULL,
                            ""Status""           TEXT NOT NULL,
                            ""Channel""          TEXT NOT NULL,
                            ""CreatedByUserId""  uuid,
                            ""ContactName""      TEXT,
                            ""ContactEmail""     TEXT,
                            ""AssignedToUserId"" uuid,
                            ""ReminderAt""       timestamptz,
                            ""ReminderNote""     TEXT,
                            ""CreatedAt""        timestamptz NOT NULL,
                            ""UpdatedAt""        timestamptz NOT NULL,
                            CONSTRAINT ""PK_SupportTickets"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_SupportTickets_Users_CreatedByUserId""
                                FOREIGN KEY (""CreatedByUserId"") REFERENCES ""Users"" (""Id"") ON DELETE SET NULL,
                            CONSTRAINT ""FK_SupportTickets_Users_AssignedToUserId""
                                FOREIGN KEY (""AssignedToUserId"") REFERENCES ""Users"" (""Id"") ON DELETE SET NULL
                        );

                        CREATE TABLE IF NOT EXISTS ""SupportTicketMessages"" (
                            ""Id""           uuid NOT NULL,
                            ""TicketId""     uuid NOT NULL,
                            ""SenderType""   TEXT NOT NULL,
                            ""AuthorUserId"" uuid,
                            ""Text""         TEXT NOT NULL,
                            ""IsInternal""   boolean NOT NULL,
                            ""CreatedAt""    timestamptz NOT NULL,
                            CONSTRAINT ""PK_SupportTicketMessages"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_SupportTicketMessages_SupportTickets_TicketId""
                                FOREIGN KEY (""TicketId"") REFERENCES ""SupportTickets"" (""Id"") ON DELETE CASCADE,
                            CONSTRAINT ""FK_SupportTicketMessages_Users_AuthorUserId""
                                FOREIGN KEY (""AuthorUserId"") REFERENCES ""Users"" (""Id"") ON DELETE SET NULL
                        );

                        CREATE TABLE IF NOT EXISTS ""SupportTicketScheduledActions"" (
                            ""Id""               uuid NOT NULL,
                            ""TicketId""         uuid NOT NULL,
                            ""Type""             TEXT NOT NULL,
                            ""ScheduledAt""      timestamptz NOT NULL,
                            ""CreatedByUserId""  uuid NOT NULL,
                            ""Text""             TEXT,
                            ""ReassignToUserId"" uuid,
                            ""Instruction""      TEXT,
                            ""Executed""         boolean NOT NULL,
                            ""ExecutedAt""       timestamptz,
                            CONSTRAINT ""PK_SupportTicketScheduledActions"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_SupportTicketScheduledActions_SupportTickets_TicketId""
                                FOREIGN KEY (""TicketId"") REFERENCES ""SupportTickets"" (""Id"") ON DELETE CASCADE,
                            CONSTRAINT ""FK_SupportTicketScheduledActions_Users_CreatedByUserId""
                                FOREIGN KEY (""CreatedByUserId"") REFERENCES ""Users"" (""Id"") ON DELETE RESTRICT,
                            CONSTRAINT ""FK_SupportTicketScheduledActions_Users_ReassignToUserId""
                                FOREIGN KEY (""ReassignToUserId"") REFERENCES ""Users"" (""Id"") ON DELETE SET NULL
                        );

                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_SupportTickets_TicketNumber""              ON ""SupportTickets""              (""TicketNumber"");
                        CREATE INDEX IF NOT EXISTS        ""IX_SupportTickets_CreatedByUserId""            ON ""SupportTickets""              (""CreatedByUserId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_SupportTickets_AssignedToUserId""           ON ""SupportTickets""              (""AssignedToUserId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_SupportTickets_Status""                     ON ""SupportTickets""              (""Status"");
                        CREATE INDEX IF NOT EXISTS        ""IX_SupportTicketMessages_TicketId""             ON ""SupportTicketMessages""       (""TicketId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_SupportTicketMessages_AuthorUserId""         ON ""SupportTicketMessages""       (""AuthorUserId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_SupportTicketScheduledActions_TicketId""     ON ""SupportTicketScheduledActions"" (""TicketId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_SupportTicketScheduledActions_CreatedByUserId"" ON ""SupportTicketScheduledActions"" (""CreatedByUserId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_SupportTicketScheduledActions_ReassignToUserId"" ON ""SupportTicketScheduledActions"" (""ReassignToUserId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_SupportTicketScheduledActions_Executed_ScheduledAt"" ON ""SupportTicketScheduledActions"" (""Executed"", ""ScheduledAt"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260803131738_AddSupportTickets', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260804145629_AddFeatureIdeas"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""FeatureIdeas"" (
                            ""Id""               uuid NOT NULL,
                            ""IdeaNumber""       integer NOT NULL,
                            ""Title""            TEXT NOT NULL,
                            ""Description""      TEXT NOT NULL,
                            ""Stage""            TEXT NOT NULL,
                            ""TriageKanGoras""   boolean,
                            ""TriageBorGoras""   boolean,
                            ""TriageMotivering"" TEXT,
                            ""KällaTyp""         TEXT NOT NULL,
                            ""SourceTicketId""   uuid,
                            ""FlagKey""          TEXT,
                            ""CreatedByUserId""  uuid NOT NULL,
                            ""CreatedAt""        timestamptz NOT NULL,
                            ""UpdatedAt""        timestamptz NOT NULL,
                            CONSTRAINT ""PK_FeatureIdeas"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_FeatureIdeas_SupportTickets_SourceTicketId""
                                FOREIGN KEY (""SourceTicketId"") REFERENCES ""SupportTickets"" (""Id"") ON DELETE SET NULL,
                            CONSTRAINT ""FK_FeatureIdeas_Users_CreatedByUserId""
                                FOREIGN KEY (""CreatedByUserId"") REFERENCES ""Users"" (""Id"") ON DELETE RESTRICT
                        );

                        CREATE TABLE IF NOT EXISTS ""FeatureIdeaChecklistItems"" (
                            ""Id""            uuid NOT NULL,
                            ""FeatureIdeaId"" uuid NOT NULL,
                            ""Label""         TEXT NOT NULL,
                            ""Done""          boolean NOT NULL,
                            ""DoneAt""        timestamptz,
                            ""DoneByUserId""  uuid,
                            CONSTRAINT ""PK_FeatureIdeaChecklistItems"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_FeatureIdeaChecklistItems_FeatureIdeas_FeatureIdeaId""
                                FOREIGN KEY (""FeatureIdeaId"") REFERENCES ""FeatureIdeas"" (""Id"") ON DELETE CASCADE,
                            CONSTRAINT ""FK_FeatureIdeaChecklistItems_Users_DoneByUserId""
                                FOREIGN KEY (""DoneByUserId"") REFERENCES ""Users"" (""Id"") ON DELETE SET NULL
                        );

                        CREATE TABLE IF NOT EXISTS ""FeatureIdeaTesters"" (
                            ""Id""            uuid NOT NULL,
                            ""FeatureIdeaId"" uuid NOT NULL,
                            ""UserId""        uuid NOT NULL,
                            ""AddedAt""       timestamptz NOT NULL,
                            CONSTRAINT ""PK_FeatureIdeaTesters"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_FeatureIdeaTesters_FeatureIdeas_FeatureIdeaId""
                                FOREIGN KEY (""FeatureIdeaId"") REFERENCES ""FeatureIdeas"" (""Id"") ON DELETE CASCADE,
                            CONSTRAINT ""FK_FeatureIdeaTesters_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_FeatureIdeas_IdeaNumber""                        ON ""FeatureIdeas""               (""IdeaNumber"");
                        CREATE INDEX IF NOT EXISTS        ""IX_FeatureIdeas_Stage""                             ON ""FeatureIdeas""               (""Stage"");
                        CREATE INDEX IF NOT EXISTS        ""IX_FeatureIdeas_SourceTicketId""                    ON ""FeatureIdeas""               (""SourceTicketId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_FeatureIdeas_CreatedByUserId""                   ON ""FeatureIdeas""               (""CreatedByUserId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_FeatureIdeaChecklistItems_FeatureIdeaId""        ON ""FeatureIdeaChecklistItems""  (""FeatureIdeaId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_FeatureIdeaChecklistItems_DoneByUserId""         ON ""FeatureIdeaChecklistItems""  (""DoneByUserId"");
                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_FeatureIdeaTesters_FeatureIdeaId_UserId""         ON ""FeatureIdeaTesters""         (""FeatureIdeaId"", ""UserId"");
                        CREATE INDEX IF NOT EXISTS        ""IX_FeatureIdeaTesters_UserId""                      ON ""FeatureIdeaTesters""         (""UserId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260804145629_AddFeatureIdeas', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260804192019_AddEmailVerification"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""EmailVerified"" boolean NOT NULL DEFAULT false;

                        CREATE TABLE IF NOT EXISTS ""EmailVerificationTokens"" (
                            ""Id""        uuid NOT NULL,
                            ""UserId""    uuid NOT NULL,
                            ""Token""     TEXT NOT NULL,
                            ""ExpiresAt"" timestamptz NOT NULL,
                            ""UsedAt""    timestamptz,
                            CONSTRAINT ""PK_EmailVerificationTokens"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_EmailVerificationTokens_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_EmailVerificationTokens_Token""  ON ""EmailVerificationTokens"" (""Token"");
                        CREATE INDEX IF NOT EXISTS        ""IX_EmailVerificationTokens_UserId"" ON ""EmailVerificationTokens"" (""UserId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260804192019_AddEmailVerification', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260804205026_AddAccountControlFields"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""AuthProvider""     TEXT NOT NULL DEFAULT 'local';
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""IsActive""         boolean NOT NULL DEFAULT true;
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""SuspendedAt""      timestamptz;
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""SuspendedReason""  TEXT;
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""TermsAcceptedAt""  timestamptz;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260804205026_AddAccountControlFields', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260804220533_AddSuspensionReminder"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""SuspensionReminderAt""   timestamptz;
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""SuspensionReminderNote"" TEXT;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260804220533_AddSuspensionReminder', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260804221437_AddUserDeletedAt"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""DeletedAt"" timestamptz;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260804221437_AddUserDeletedAt', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260804222722_AddDeletionScheduledAt"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""DeletionScheduledAt"" timestamptz;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260804222722_AddDeletionScheduledAt', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260805001023_AddUserDisplayName"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""DisplayName"" TEXT;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260805001023_AddUserDisplayName', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260814210603_AddTicketArchiveAndReadTracking"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""SupportTickets"" ADD COLUMN IF NOT EXISTS ""IsArchived""     boolean NOT NULL DEFAULT false;
                        ALTER TABLE ""SupportTickets"" ADD COLUMN IF NOT EXISTS ""FirstOpenedAt""  timestamptz;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260814210603_AddTicketArchiveAndReadTracking', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260816194200_AddPushNotifKategorier"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""PushNyaHandelser"" boolean NOT NULL DEFAULT true;
                        ALTER TABLE ""Users"" ADD COLUMN IF NOT EXISTS ""PushNyVersion""    boolean NOT NULL DEFAULT true;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260816194200_AddPushNotifKategorier', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260817092731_AddIngestorRunLog"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""IngestorRunLogs"" (
                            ""Id""             uuid NOT NULL,
                            ""SourceId""       integer NOT NULL,
                            ""RunAt""          timestamptz NOT NULL,
                            ""Success""        boolean NOT NULL,
                            ""EventsInserted"" integer NOT NULL,
                            ""ErrorMessage""   text,
                            CONSTRAINT ""PK_IngestorRunLogs"" PRIMARY KEY (""Id"")
                        );

                        CREATE INDEX IF NOT EXISTS ""IX_IngestorRunLogs_RunAt""    ON ""IngestorRunLogs"" (""RunAt"");
                        CREATE INDEX IF NOT EXISTS ""IX_IngestorRunLogs_SourceId"" ON ""IngestorRunLogs"" (""SourceId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260817092731_AddIngestorRunLog', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260819114837_AddAdminActivityLog"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""AdminActivityLogs"" (
                            ""Id""               uuid NOT NULL,
                            ""Tid""              timestamptz NOT NULL,
                            ""Vem""              text NOT NULL,
                            ""Typ""              text NOT NULL,
                            ""Rubrik""           text NOT NULL,
                            ""Detalj""           text NOT NULL,
                            ""Ångrad""           boolean NOT NULL,
                            ""AngraAnvandareId"" text,
                            ""AngraEventId""     text,
                            ""AngraTitle""       text,
                            ""AngraSourceName""  text,
                            ""AngraPublishedAt"" text,
                            ""AngraSparadDatum"" text,
                            ""AngraUndoAction""  text,
                            CONSTRAINT ""PK_AdminActivityLogs"" PRIMARY KEY (""Id"")
                        );

                        CREATE INDEX IF NOT EXISTS ""IX_AdminActivityLogs_Tid"" ON ""AdminActivityLogs"" (""Tid"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260819114837_AddAdminActivityLog', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260819113722_AddFeatureFlagOverrides"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""FeatureFlagOverrides"" (
                            ""Key""   text NOT NULL,
                            ""Value"" boolean NOT NULL,
                            CONSTRAINT ""PK_FeatureFlagOverrides"" PRIMARY KEY (""Key"")
                        );

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260819113722_AddFeatureFlagOverrides', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260819112808_AddFaqItems"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""FaqItems"" (
                            ""Id""         uuid NOT NULL,
                            ""Kategori""   text NOT NULL,
                            ""Publicerad"" boolean NOT NULL,
                            ""Fraga""      text NOT NULL,
                            ""Svar""       text NOT NULL,
                            ""CreatedAt""  timestamptz NOT NULL,
                            CONSTRAINT ""PK_FaqItems"" PRIMARY KEY (""Id"")
                        );

                        CREATE INDEX IF NOT EXISTS ""IX_FaqItems_Kategori"" ON ""FaqItems"" (""Kategori"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260819112808_AddFaqItems', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Ny tabell (inte ALTER TABLE ADD COLUMN på befintlig data) — skapas
                // direkt med korrekta PostgreSQL-typer i CREATE TABLE, samma mönster
                // som AddSupportTickets. Ingen självläkande DO-block behövs eftersom
                // tabellen är tom/ny — om det här blocket ändå missas vid ett
                // fresh-deploy blir felet identiskt med AddPushNotifKategorier-
                // incidenten (df95da1) och löses på samma sätt i efterhand.
                if (pendingMigrations.Contains("20260819035005_AddSiteSettings"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""SiteSettings"" (
                            ""Id"" integer PRIMARY KEY,
                            ""ShowLoginButton"" boolean NOT NULL DEFAULT true,
                            ""ShowRegisterButton"" boolean NOT NULL DEFAULT true
                        );

                        INSERT INTO ""SiteSettings"" (""Id"", ""ShowLoginButton"", ""ShowRegisterButton"")
                        VALUES (1, true, true)
                        ON CONFLICT (""Id"") DO NOTHING;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260819035005_AddSiteSettings', '10.0.10')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Ersätter UserPolisenFilters (en rad per användare) med PolisenBevakningar
                // (flera rader per användare, ELLER-kombinerade — se PolisenBevakningMatcher).
                // Ny tabell skapas med korrekta PostgreSQL-typer, precis som AddSupportTickets/
                // AddSiteSettings. Datamigrering i samma block, INNAN gamla tabellen droppas:
                // en rad i UserPolisenFilters med ett faktiskt anpassat filter (minst ett
                // fält inte null) blir en motsvarande bevakning, så en testares/adminens
                // redan sparade filter inte tappas bort.
                if (pendingMigrations.Contains("20260819192204_AddPolisenBevakningar"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""PolisenBevakningar"" (
                            ""Id""             uuid NOT NULL,
                            ""UserId""         uuid NOT NULL,
                            ""KategorierJson"" TEXT,
                            ""OmradenJson""    TEXT,
                            ""CreatedAt""      timestamptz NOT NULL,
                            CONSTRAINT ""PK_PolisenBevakningar"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_PolisenBevakningar_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE INDEX IF NOT EXISTS ""IX_PolisenBevakningar_UserId"" ON ""PolisenBevakningar"" (""UserId"");

                        INSERT INTO ""PolisenBevakningar"" (""Id"", ""UserId"", ""KategorierJson"", ""OmradenJson"", ""CreatedAt"")
                        SELECT gen_random_uuid(), ""UserId"", ""KategorierJson"", ""OmradenJson"", now()
                        FROM ""UserPolisenFilters""
                        WHERE ""KategorierJson"" IS NOT NULL OR ""OmradenJson"" IS NOT NULL;

                        DROP TABLE IF EXISTS ""UserPolisenFilters"";

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260819192204_AddPolisenBevakningar', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Flera samtidigt aktiva driftmeddelanden (olika målgrupper) — en
                // riktig rad-per-meddelande-tabell, inte fler fält på SiteSettings-
                // singletonen (som bara kan uttrycka ETT meddelande i taget).
                if (pendingMigrations.Contains("20260820072659_AddMaintenanceBanners"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""MaintenanceBanners"" (
                            ""Id""        uuid NOT NULL,
                            ""Message""   text NOT NULL,
                            ""StartUtc""  timestamptz NOT NULL,
                            ""EndUtc""    timestamptz NOT NULL,
                            ""Audience""  text NOT NULL,
                            ""CreatedAt"" timestamptz NOT NULL,
                            CONSTRAINT ""PK_MaintenanceBanners"" PRIMARY KEY (""Id"")
                        );

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260820072659_AddMaintenanceBanners', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Breddar AdminActivityLogs till den generella aktivitetsloggen
                // (#491 wave 1) — se Application/Aktivitetslogg/AktivitetsloggService.
                // Befintliga rader backfillas AktörTyp='Admin' (de är alla
                // Kontoåtgärd/Sparat-ångra, admin/support-initierade).
                if (pendingMigrations.Contains("20260822101606_AddAktivitetsloggFields"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""AdminActivityLogs"" ADD COLUMN IF NOT EXISTS ""AktörTyp""     text NOT NULL DEFAULT 'Admin';
                        ALTER TABLE ""AdminActivityLogs"" ADD COLUMN IF NOT EXISTS ""Arkiverad""    boolean NOT NULL DEFAULT false;
                        ALTER TABLE ""AdminActivityLogs"" ADD COLUMN IF NOT EXISTS ""Test""         boolean NOT NULL DEFAULT false;
                        ALTER TABLE ""AdminActivityLogs"" ADD COLUMN IF NOT EXISTS ""Ip""           text;
                        ALTER TABLE ""AdminActivityLogs"" ADD COLUMN IF NOT EXISTS ""Enhet""        text;
                        ALTER TABLE ""AdminActivityLogs"" ADD COLUMN IF NOT EXISTS ""GammaltVärde"" text;
                        ALTER TABLE ""AdminActivityLogs"" ADD COLUMN IF NOT EXISTS ""NyttVärde""    text;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260822101606_AddAktivitetsloggFields', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // E-postbyte kräver nu en bekräftelselänk till den NYA adressen innan
                // kontots e-post faktiskt ändras — se AuthController.RequestEmailChange.
                if (pendingMigrations.Contains("20260827083220_AddEmailChangeToken"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""EmailChangeTokens"" (
                            ""Id""        uuid NOT NULL,
                            ""UserId""    uuid NOT NULL,
                            ""NewEmail""  TEXT NOT NULL,
                            ""Token""     TEXT NOT NULL,
                            ""ExpiresAt"" timestamptz NOT NULL,
                            ""UsedAt""    timestamptz,
                            CONSTRAINT ""PK_EmailChangeTokens"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_EmailChangeTokens_Users_UserId""
                                FOREIGN KEY (""UserId"") REFERENCES ""Users"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_EmailChangeTokens_Token""  ON ""EmailChangeTokens"" (""Token"");
                        CREATE INDEX IF NOT EXISTS        ""IX_EmailChangeTokens_UserId"" ON ""EmailChangeTokens"" (""UserId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260827083220_AddEmailChangeToken', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Länkar en Ärende-typad aktivitetsloggrad till sitt SupportTicket, så
                // Aktivitetslogg/Översikt kan länka direkt till ärendet istället för
                // att bara nämna det i text.
                if (pendingMigrations.Contains("20260901092420_AddAdminActivityLogRelateratArendeId"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""AdminActivityLogs"" ADD COLUMN IF NOT EXISTS ""RelateratÄrendeId"" uuid;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260901092420_AddAdminActivityLogRelateratArendeId', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Oläst-markeringen (FirstOpenedAt) återställdes aldrig efter första
                // öppningen, så ett nytt svar på ett redan öppnat ärende gav ingen
                // "gul plupp" igen. LastViewedAt uppdateras vid VARJE öppning,
                // LastUserMessageAt vid varje medborgar-meddelande (skapelse, svar,
                // Resend inbound) — oläst = LastUserMessageAt > LastViewedAt.
                // Backfill: LastViewedAt = FirstOpenedAt (redan öppnade ärenden utan
                // nyare svar förblir lästa), LastUserMessageAt = senaste user-raden.
                if (pendingMigrations.Contains("20260904230047_AddTicketLastViewedAndLastUserMessage"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""SupportTickets"" ADD COLUMN IF NOT EXISTS ""LastViewedAt""      timestamptz;
                        ALTER TABLE ""SupportTickets"" ADD COLUMN IF NOT EXISTS ""LastUserMessageAt"" timestamptz;

                        UPDATE ""SupportTickets"" SET ""LastViewedAt"" = ""FirstOpenedAt"" WHERE ""FirstOpenedAt"" IS NOT NULL;

                        UPDATE ""SupportTickets"" st SET ""LastUserMessageAt"" = (
                            SELECT MAX(m.""CreatedAt"") FROM ""SupportTicketMessages"" m
                            WHERE m.""TicketId"" = st.""Id"" AND m.""SenderType"" = 'user'
                        );

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260904230047_AddTicketLastViewedAndLastUserMessage', '10.0.11')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20260911113746_AddPushDispatchClaims"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""PushDispatchClaims"" (
                            ""Id""                uuid NOT NULL,
                            ""UserId""            uuid NOT NULL,
                            ""ClaimedByDeviceId"" uuid,
                            ""ClaimedAt""         timestamptz,
                            ""CreatedAt""         timestamptz NOT NULL,
                            CONSTRAINT ""PK_PushDispatchClaims"" PRIMARY KEY (""Id"")
                        );

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260911113746_AddPushDispatchClaims', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // UpdatedAt på FaqItems — låter en extern konsument (kundtjänstboten)
                // fråga "vad har ändrats sedan sist". Backfill = CreatedAt, samma
                // mönster som andra nya timestamptz-kolumner.
                if (pendingMigrations.Contains("20260913040901_AddFaqItemUpdatedAt"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""FaqItems"" ADD COLUMN IF NOT EXISTS ""UpdatedAt"" timestamptz;
                        UPDATE ""FaqItems"" SET ""UpdatedAt"" = ""CreatedAt"" WHERE ""UpdatedAt"" IS NULL;
                        ALTER TABLE ""FaqItems"" ALTER COLUMN ""UpdatedAt"" SET NOT NULL;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260913040901_AddFaqItemUpdatedAt', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // EventShareLog — en rad per klick på "Dela" i NewsItem.tsx, ren
                // analytics (vem, vilken händelse, när). UserId är null för
                // anonyma/utloggade delningar.
                if (pendingMigrations.Contains("20260913043717_AddEventShareLog"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""EventShareLogs"" (
                            ""Id""       uuid NOT NULL,
                            ""EventId""  uuid NOT NULL,
                            ""UserId""   uuid,
                            ""SharedAt"" timestamptz NOT NULL,
                            CONSTRAINT ""PK_EventShareLogs"" PRIMARY KEY (""Id"")
                        );

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260913043717_AddEventShareLog', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Uppdateringar/UppdateringsPunkter — databas-backad changelog,
                // ersätter tre frikopplade hårdkodade listor (publika Nyheter-sidan,
                // profilens Uppdateringar-flik, och admin-mockens INITIAL_UPPDATERINGAR).
                if (pendingMigrations.Contains("20260915132930_AddUppdateringar"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""Uppdateringar"" (
                            ""Id""         uuid NOT NULL,
                            ""Titel""      text NOT NULL,
                            ""Datum""      timestamptz NOT NULL,
                            ""Publicerad"" boolean NOT NULL,
                            ""CreatedAt""  timestamptz NOT NULL,
                            ""UpdatedAt""  timestamptz NOT NULL,
                            CONSTRAINT ""PK_Uppdateringar"" PRIMARY KEY (""Id"")
                        );

                        CREATE TABLE IF NOT EXISTS ""UppdateringsPunkter"" (
                            ""Id""            uuid NOT NULL,
                            ""UppdateringId"" uuid NOT NULL,
                            ""Typ""           text NOT NULL,
                            ""Plats""         text NOT NULL,
                            ""Text""          text NOT NULL,
                            ""Synlighet""     text NOT NULL,
                            ""Ordning""       integer NOT NULL,
                            CONSTRAINT ""PK_UppdateringsPunkter"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_UppdateringsPunkter_Uppdateringar_UppdateringId""
                                FOREIGN KEY (""UppdateringId"") REFERENCES ""Uppdateringar"" (""Id"") ON DELETE CASCADE
                        );

                        CREATE INDEX IF NOT EXISTS ""IX_UppdateringsPunkter_UppdateringId"" ON ""UppdateringsPunkter"" (""UppdateringId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260915132930_AddUppdateringar', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Schemalagd lansering (se Obsidian-valvet, Verktyg/Schemalagd-
                // lansering.md) — låter admin schemalägga att en Uppdateringar-post
                // publiceras OCH kopplade feature-flaggor aktiveras vid en given
                // tidpunkt, allt från ett ställe. Nullable kolumner, ingen backfill
                // behövs.
                if (pendingMigrations.Contains("20260921024638_AddSchemalagdLansering"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Uppdateringar""        ADD COLUMN IF NOT EXISTS ""SchemalagdPubliceringUtc"" timestamptz;
                        ALTER TABLE ""Uppdateringar""        ADD COLUMN IF NOT EXISTS ""SchemalagdaFlaggorJson""   text;
                        ALTER TABLE ""FeatureFlagOverrides"" ADD COLUMN IF NOT EXISTS ""RedoAttLanseras""           boolean NOT NULL DEFAULT false;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260921024638_AddSchemalagdLansering', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // AdminAlerts — larm från övervakningen (V1-9, MonitoringService). Ny tabell med
                // korrekta PostgreSQL-typer (uuid/timestamptz), samma mönster som AddIngestorRunLog:
                // den scaffolded SQLite-migrationen skriver TEXT, som Npgsql annars tolkar bokstavligt
                // och EF-läsning kraschar med 42804.
                if (pendingMigrations.Contains("20260925161107_AddAdminAlerts"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""AdminAlerts"" (
                            ""Id""              uuid NOT NULL,
                            ""RuleId""          text NOT NULL,
                            ""Key""             text NOT NULL,
                            ""Severity""        text NOT NULL,
                            ""Title""           text NOT NULL,
                            ""Detail""          text NOT NULL,
                            ""FirstRaisedAt""   timestamptz NOT NULL,
                            ""LastSeenAt""      timestamptz NOT NULL,
                            ""OccurrenceCount"" integer NOT NULL,
                            ""AcknowledgedAt""  timestamptz,
                            ""AcknowledgedBy""  text,
                            ""ResolvedAt""      timestamptz,
                            ""NotifiedAt""      timestamptz,
                            CONSTRAINT ""PK_AdminAlerts"" PRIMARY KEY (""Id"")
                        );

                        CREATE UNIQUE INDEX IF NOT EXISTS ""IX_AdminAlerts_Key""        ON ""AdminAlerts"" (""Key"");
                        CREATE        INDEX IF NOT EXISTS ""IX_AdminAlerts_ResolvedAt"" ON ""AdminAlerts"" (""ResolvedAt"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260925161107_AddAdminAlerts', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // AppliedSeeds — markörer för redan körda seeds/engångsuppdateringar (V3-19, FaqSeeder).
                // Ny tabell med korrekta PostgreSQL-typer (timestamptz), samma mönster som AddAdminAlerts.
                if (pendingMigrations.Contains("20260926015514_AddAppliedSeeds"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""AppliedSeeds"" (
                            ""Key""       text NOT NULL,
                            ""AppliedAt"" timestamptz NOT NULL,
                            CONSTRAINT ""PK_AppliedSeeds"" PRIMARY KEY (""Key"")
                        );

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260926015514_AddAppliedSeeds', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Unikt index på Events(SourceId, ExternalId) + index på SourceId (V3-2). Till skillnad från de andra
                // blocken skapas INTE indexet här utan i EventsUniqueIndex.EnsureAsync efter MigrateAsync (körs varje start,
                // idempotent, i try/catch) — och migreringen markeras ALLTID som tillämpad. Skälet: kan dubbletter inte
                // rensas skulle en omarkerad migrering låta MigrateAsync köra Up() (CREATE UNIQUE INDEX) mot databasen och
                // krascha uppstarten. Migreringen ändrar inga kolumntyper, så det finns ingen typ-snapshot att kringgå.
                if (pendingMigrations.Contains("20260926022021_AddEventsUniqueIndex"))
                {
                    try
                    {
                        await db.Database.ExecuteSqlRawAsync(@"
                            INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                            VALUES ('20260926022021_AddEventsUniqueIndex', '10.0.12')
                            ON CONFLICT DO NOTHING;
                        ");
                    }
                    catch (Exception ex)
                    {
                        app.Logger.LogError(ex, "Kunde inte markera AddEventsUniqueIndex som tillämpad — uppstarten fortsätter.");
                    }
                }

                // Events.UpdatedAt (V4-1b, E3#10) — nullable, satt när EventSync uppdaterar en
                // redan sparad rad vars innehåll ändrats (Trafikverket/SMHI m.fl.). Ingen backfill
                // behövs: null betyder "aldrig ändrad sedan den sparades", vilket stämmer för all
                // befintlig data.
                if (pendingMigrations.Contains("20260927130739_AddEventUpdatedAt"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Events"" ADD COLUMN IF NOT EXISTS ""UpdatedAt"" timestamptz;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20260927130739_AddEventUpdatedAt', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // MaintenanceBanners.Stil/Rubrik/LankUrl — nyhetsbanderoll (Drift/Nyhet/Kommande),
                // se Verktyg/Schemalagd-lansering i valvet. Befintliga rader är driftmeddelanden,
                // därav DEFAULT 'Drift'. Bara text-kolumner, men samma raw-SQL-mönster som övriga.
                if (pendingMigrations.Contains("20261008175113_AddMaintenanceBannerStil"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""MaintenanceBanners"" ADD COLUMN IF NOT EXISTS ""Stil""    text NOT NULL DEFAULT 'Drift';
                        ALTER TABLE ""MaintenanceBanners"" ADD COLUMN IF NOT EXISTS ""Rubrik""  text;
                        ALTER TABLE ""MaintenanceBanners"" ADD COLUMN IF NOT EXISTS ""LankUrl"" text;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261008175113_AddMaintenanceBannerStil', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Uppdateringar.SkickaPush/PushVersion/PushMeddelande/VisaBanderoll — Del 2 av
                // Schemalagd lanserings "Ny version"-tillägg (Beslut 2026-10-08, se Verktyg/
                // Schemalagd-lansering.md). Två bool-kolumner, samma raw-SQL-mönster som alla
                // tidigare EF-migrationer med bool/Guid/DateTime-kolumner.
                if (pendingMigrations.Contains("20261009054001_AddUppdateringPushBanderoll"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Uppdateringar"" ADD COLUMN IF NOT EXISTS ""SkickaPush""     boolean NOT NULL DEFAULT false;
                        ALTER TABLE ""Uppdateringar"" ADD COLUMN IF NOT EXISTS ""PushVersion""    text;
                        ALTER TABLE ""Uppdateringar"" ADD COLUMN IF NOT EXISTS ""PushMeddelande"" text;
                        ALTER TABLE ""Uppdateringar"" ADD COLUMN IF NOT EXISTS ""VisaBanderoll""  boolean NOT NULL DEFAULT false;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261009054001_AddUppdateringPushBanderoll', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Uppdateringar.AnnonseringUtc/AnnonseradUtc/PushSkickaVid — Del 3 av
                // Schemalagd lanserings "Ny version"-tillägg (Beslut 2026-10-08, se
                // Verktyg/Schemalagd-lansering.md). Nullable timestamptz-kolumner,
                // samma raw-SQL-mönster som alla tidigare migrationer.
                if (pendingMigrations.Contains("20261009055620_AddUppdateringAnnonsering"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Uppdateringar"" ADD COLUMN IF NOT EXISTS ""AnnonseringUtc"" timestamptz;
                        ALTER TABLE ""Uppdateringar"" ADD COLUMN IF NOT EXISTS ""AnnonseradUtc""  timestamptz;
                        ALTER TABLE ""Uppdateringar"" ADD COLUMN IF NOT EXISTS ""PushSkickaVid""  text NOT NULL DEFAULT 'Lansering';

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261009055620_AddUppdateringAnnonsering', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20261019043726_AddFeatureIdeaPriority"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""FeatureIdeas"" ADD COLUMN IF NOT EXISTS ""Priority"" integer NOT NULL DEFAULT 0;

                        -- Backfyll en deterministisk startordning (IdeaNumber-ordning) så alla
                        -- rader inte delar samma Priority=0 — admin drar om den fritt sen.
                        WITH ranked AS (
                            SELECT ""Id"", ROW_NUMBER() OVER (ORDER BY ""IdeaNumber"") - 1 AS rn
                            FROM ""FeatureIdeas""
                        )
                        UPDATE ""FeatureIdeas"" fi SET ""Priority"" = ranked.rn
                        FROM ranked WHERE fi.""Id"" = ranked.""Id"";

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261019043726_AddFeatureIdeaPriority', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20261019063657_AddFeatureIdeaTestChecklista"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""FeatureIdeaChecklistItems"" ADD COLUMN IF NOT EXISTS ""Fas"" text NOT NULL DEFAULT 'lansering';

                        CREATE TABLE IF NOT EXISTS ""FeatureIdeaTestFiles"" (
                            ""Id""            uuid NOT NULL,
                            ""FeatureIdeaId"" uuid NOT NULL,
                            ""FilePath""      text NOT NULL,
                            ""AddedAt""       timestamptz NOT NULL,
                            CONSTRAINT ""PK_FeatureIdeaTestFiles"" PRIMARY KEY (""Id""),
                            CONSTRAINT ""FK_FeatureIdeaTestFiles_FeatureIdeas_FeatureIdeaId""
                                FOREIGN KEY (""FeatureIdeaId"") REFERENCES ""FeatureIdeas"" (""Id"") ON DELETE CASCADE
                        );
                        CREATE INDEX IF NOT EXISTS ""IX_FeatureIdeaTestFiles_FeatureIdeaId"" ON ""FeatureIdeaTestFiles"" (""FeatureIdeaId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261019063657_AddFeatureIdeaTestChecklista', '10.0.12')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                if (pendingMigrations.Contains("20261019112838_AddFeatureFlagOverrideEndastAdmin"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""FeatureFlagOverrides"" ADD COLUMN IF NOT EXISTS ""EndastAdmin"" boolean NOT NULL DEFAULT false;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261019112838_AddFeatureFlagOverrideEndastAdmin', '10.0.13')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Uppdateringar.VisaVadArNytt (boolean) + Users.VadArNyttSettId (uuid) —
                // Vad är nytt-rutan (Ideer/Vad ar nytt-modal.md). SQLite-scaffoldingen
                // skrev INTEGER/TEXT, som Npgsql annars tar bokstavligt.
                if (pendingMigrations.Contains("20261102050217_AddVadArNytt"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Uppdateringar"" ADD COLUMN IF NOT EXISTS ""VisaVadArNytt""   boolean NOT NULL DEFAULT false;
                        ALTER TABLE ""Users""         ADD COLUMN IF NOT EXISTS ""VadArNyttSettId"" uuid;

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261102050217_AddVadArNytt', '10.0.14')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // ViktigtNuMeddelanden (Viktigt nu överst i flödet). SQLite-scaffoldingen
                // skrev TEXT för uuid och tider, som Npgsql annars tar bokstavligt.
                if (pendingMigrations.Contains("20261206011327_AddViktigtNu"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        CREATE TABLE IF NOT EXISTS ""ViktigtNuMeddelanden"" (
                            ""Id""           uuid NOT NULL,
                            ""Niva""         character varying(20) NOT NULL,
                            ""Rubrik""       character varying(120) NOT NULL,
                            ""Text""         character varying(280) NOT NULL,
                            ""Kalla""        character varying(80) NOT NULL,
                            ""Omrade""       character varying(60) NOT NULL,
                            ""Lank""         character varying(500) NOT NULL,
                            ""VisasFranUtc"" timestamptz NOT NULL,
                            ""VisasTillUtc"" timestamptz NOT NULL,
                            ""AvslutadUtc""  timestamptz,
                            ""SkapadAv""     character varying(200) NOT NULL,
                            ""CreatedAt""    timestamptz NOT NULL,
                            ""UpdatedAt""    timestamptz NOT NULL,
                            CONSTRAINT ""PK_ViktigtNuMeddelanden"" PRIMARY KEY (""Id"")
                        );
                        CREATE INDEX IF NOT EXISTS ""IX_ViktigtNuMeddelanden_VisasFranUtc_VisasTillUtc""
                            ON ""ViktigtNuMeddelanden"" (""VisasFranUtc"", ""VisasTillUtc"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261206011327_AddViktigtNu', '10.0.15')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // UserSourcePreferences.BortvaltFlode (boolean): en källa som användaren
                // stängt av. SQLite-scaffoldingen skrev INTEGER, som Npgsql annars tar
                // bokstavligt. Rader som redan är inaktiva räknas som bortval (se migrationen).
                if (pendingMigrations.Contains("20261209175039_AddBortvaltFlode"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""UserSourcePreferences"" ADD COLUMN IF NOT EXISTS ""BortvaltFlode"" boolean NOT NULL DEFAULT false;
                        UPDATE ""UserSourcePreferences"" SET ""BortvaltFlode"" = true
                        WHERE ""IsActive"" = false
                          AND NOT EXISTS (
                            SELECT 1 FROM ""UserSourcePreferences"" a
                            JOIN ""Sources"" sa ON sa.""Id"" = a.""SourceId""
                            JOIN ""Sources"" s ON s.""Id"" = ""UserSourcePreferences"".""SourceId""
                            WHERE a.""UserId"" = ""UserSourcePreferences"".""UserId""
                              AND a.""IsActive"" = true AND sa.""IsPublished"" = true
                              AND sa.""ShortName"" = s.""ShortName""
                              AND a.""SourceId"" <> ""UserSourcePreferences"".""SourceId"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261209175039_AddBortvaltFlode', '10.0.16')
                        ON CONFLICT DO NOTHING;
                    ");
                }

                // Events.GallerTill är ett datum: migrationen skulle skapa den som text i PostgreSQL.
                if (pendingMigrations.Contains("20261226094203_AddEventGallerTill"))
                {
                    await db.Database.ExecuteSqlRawAsync(@"
                        ALTER TABLE ""Events"" ADD COLUMN IF NOT EXISTS ""GallerTill"" timestamptz;
                        CREATE INDEX IF NOT EXISTS ""IX_Events_GallerTill"" ON ""Events"" (""GallerTill"");

                        INSERT INTO ""__EFMigrationsHistory"" (""MigrationId"", ""ProductVersion"")
                        VALUES ('20261226094203_AddEventGallerTill', '10.0.16')
                        ON CONFLICT DO NOTHING;
                    ");
                }
            }

            // Rensa dubbletter av (SourceId, ExternalId) i Events INNAN det unika indexet skapas (V3-2). Gäller både
            // PostgreSQL och SQLite (lokalt kör MigrateAsync migreringens CREATE UNIQUE INDEX, som kräver att dubbletter
            // är borta). Kastar aldrig — misslyckas den loggas Error och indexet försöks inte (nästa start försöker igen).
            var eventsIndexLogger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("EventsUniqueIndex");
            var eventsDedupeOk = await EventsUniqueIndex.PrepareAsync(db, eventsIndexLogger);

            await db.Database.MigrateAsync();

            if (eventsDedupeOk)
                await EventsUniqueIndex.EnsureAsync(db, eventsIndexLogger);

            // Fix Users.PushNyaHandelser/PushNyVersion — det första deployet av
            // AddPushNotifKategorier gick via ren MigrateAsync() (glömde lägga till
            // ovanstående pendingMigrations-block innan merge) och skapade kolumnerna
            // som integer istället för boolean, vilket kraschade EF-läsning av VARJE
            // User-rad (inkl. inloggning) med "Reading as System.Boolean is not
            // supported for fields having DataTypeName integer". Samma självläkande
            // mönster som IsPublished-fixen nedan.
            // V4-6b: "databaseUrl != null || pgHost != null" (Program.cs-lokala variabler, inte
            // nåbara härifrån) ersatt med db.Database.IsNpgsql() — samma sanning (kontexten är
            // Npgsql om och bara om en av de två miljövariablerna var satt vid AddDbContext),
            // men läst av den faktiskt konfigurerade providern istället för att duplicera
            // env-var-kollen. Redan använt mönster i EventsUniqueIndex.cs/SourceIdSequence.cs.
            if (db.Database.IsNpgsql())
            {
                await db.Database.ExecuteSqlRawAsync(@"
                    DO $$
                    BEGIN
                      IF EXISTS (
                        SELECT 1 FROM information_schema.columns
                        WHERE table_name='Users' AND column_name='PushNyaHandelser' AND data_type='integer'
                      ) THEN
                        ALTER TABLE ""Users"" ALTER COLUMN ""PushNyaHandelser"" DROP DEFAULT;
                        ALTER TABLE ""Users"" ALTER COLUMN ""PushNyaHandelser"" TYPE boolean USING (""PushNyaHandelser""::boolean);
                        ALTER TABLE ""Users"" ALTER COLUMN ""PushNyaHandelser"" SET DEFAULT true;
                        ALTER TABLE ""Users"" ALTER COLUMN ""PushNyVersion""    DROP DEFAULT;
                        ALTER TABLE ""Users"" ALTER COLUMN ""PushNyVersion""    TYPE boolean USING (""PushNyVersion""::boolean);
                        ALTER TABLE ""Users"" ALTER COLUMN ""PushNyVersion""    SET DEFAULT true;
                      END IF;
                    END $$;
                ");
            }

            // Normalisera AdminActivityLogs.Typ för gamla Sparat-rader (#491 wave 1):
            // skrevs tidigare som "Sparat: tillagd"/"Sparat: borttagen" (se Anvandare.tsx/
            // Handelsesok.tsx), men det nya enhetliga Typ-filtret i Aktivitetslogg
            // förväntar sig "Kontoåtgärd" (Rubrik-texten beskriver redan tillagd/
            // borttagen, ingen information går förlorad). Ren datauppdatering, inte
            // schemaändring — idempotent (inga rader matchar längre efter första
            // körningen), samma provider för både SQLite och PostgreSQL.
            await db.Database.ExecuteSqlRawAsync(@"
                UPDATE ""AdminActivityLogs"" SET ""Typ"" = 'Kontoåtgärd'
                WHERE ""Typ"" IN ('Sparat: tillagd', 'Sparat: borttagen');
            ");

            // Fix Sources.IsPublished — SQLite-migration skapar den som INTEGER, PostgreSQL behöver boolean
            // V4-6b: "databaseUrl != null || pgHost != null" (Program.cs-lokala variabler, inte
            // nåbara härifrån) ersatt med db.Database.IsNpgsql() — samma sanning (kontexten är
            // Npgsql om och bara om en av de två miljövariablerna var satt vid AddDbContext),
            // men läst av den faktiskt konfigurerade providern istället för att duplicera
            // env-var-kollen. Redan använt mönster i EventsUniqueIndex.cs/SourceIdSequence.cs.
            if (db.Database.IsNpgsql())
            {
                await db.Database.ExecuteSqlRawAsync(@"
                    DO $$
                    BEGIN
                      IF EXISTS (
                        SELECT 1 FROM information_schema.columns
                        WHERE table_name='Sources' AND column_name='IsPublished' AND data_type='integer'
                      ) THEN
                        ALTER TABLE ""Sources"" ALTER COLUMN ""IsPublished"" DROP DEFAULT;
                        ALTER TABLE ""Sources"" ALTER COLUMN ""IsPublished"" TYPE boolean USING (""IsPublished""::boolean);
                        ALTER TABLE ""Sources"" ALTER COLUMN ""IsPublished"" SET DEFAULT true;
                      END IF;
                    END $$;
                ");
            }

            // Fix Sources.LastFetchedAt — SQLite-migration skapar TEXT, PostgreSQL behöver timestamp with time zone
            // V4-6b: "databaseUrl != null || pgHost != null" (Program.cs-lokala variabler, inte
            // nåbara härifrån) ersatt med db.Database.IsNpgsql() — samma sanning (kontexten är
            // Npgsql om och bara om en av de två miljövariablerna var satt vid AddDbContext),
            // men läst av den faktiskt konfigurerade providern istället för att duplicera
            // env-var-kollen. Redan använt mönster i EventsUniqueIndex.cs/SourceIdSequence.cs.
            if (db.Database.IsNpgsql())
            {
                await db.Database.ExecuteSqlRawAsync(@"
                    DO $$
                    BEGIN
                      IF EXISTS (
                        SELECT 1 FROM information_schema.columns
                        WHERE table_name='Sources' AND column_name='LastFetchedAt' AND data_type='text'
                      ) THEN
                        ALTER TABLE ""Sources"" ALTER COLUMN ""LastFetchedAt""
                          TYPE timestamp with time zone
                          USING (""LastFetchedAt""::timestamp with time zone);
                      END IF;
                    END $$;
                ");
            }

            // Ingestor-källornas fasta ID:n (1/4/5/10). Kollisionsvakten (V4-1a, E2#5) skriver INTE över en källa med
            // annan identitet som råkat få ett ingestor-ID — den loggar Warning och hoppar över posten.
            var sourceSeedLogger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("IngestorSourceSeeder");
            await IngestorSourceSeeder.SeedAsync(db, ingestors.Select(i => i.Source), sourceSeedLogger);

            // PostgreSQL: seeden ovan infogar explicita ID:n utan att avancera Sources-sekvensen — flytta den till
            // MAX(Id) så en ny admin-skapad källa aldrig får ett ID som en (framtida) ingestor redan är hårdkodad på
            // (V4-1a, E2#5). Körs bara mot Npgsql, kastar aldrig (loggar Error, uppstarten fortsätter).
            await SourceIdSequence.EnsureAsync(db, sourceSeedLogger);

            // Seed SMHI Nyheter — RSS-komplement till SmhiApiIngestor (varningar)
            if (!db.Sources.Any(s => s.Url == SeededSources.SmhiNyheterUrl))
            {
                db.Sources.Add(new Source
                {
                    Name = "SMHI Nyheter",
                    ShortName = "SMHI",
                    BaseUrl = "https://www.smhi.se",
                    Url = SeededSources.SmhiNyheterUrl,
                    Category = "Väder",
                    Type = SourceType.RSS,
                    IsActive = true,
                    IsPublished = false,
                });
                await db.SaveChangesAsync();
            }

            // Seed Polisen Efterlysningar — RSS-komplement till PolisenRssIngestor
            // (händelser). Vittnesmål/efterlysningar/försvunna personer, inte bara ett
            // filtrerat delmängd av händelseflödet. Samma ShortName ("Polisen") grupperar
            // den under samma sidebar-knapp (multi-feed-mönstret från session 15).
            // IsPublished=false tills flödet är verifierat att faktiskt leverera data.
            if (!db.Sources.Any(s => s.Url == SeededSources.PolisenEfterlysningarUrl))
            {
                db.Sources.Add(new Source
                {
                    Name = "Polisen Efterlysningar",
                    ShortName = "Polisen",
                    BaseUrl = "https://polisen.se",
                    Url = SeededSources.PolisenEfterlysningarUrl,
                    Category = "Nationell",
                    Type = SourceType.RSS,
                    IsActive = true,
                    IsPublished = false,
                });
                await db.SaveChangesAsync();
            }

            // Seed Polisen Nyheter (skiva 6) — Polisens nationella nyheter, t.ex. nya
            // arbetssätt och kampanjer. Grund för förslag till Just nu (skiva 7). Samma
            // ShortName som övriga Polisen-flöden: delar ämne och menyrad, och följs som
            // en grupp (backfillen nedan slår på den för alla som följer Polisen, så de
            // får även push för nyheterna). Bevakningarna (typ + område) gäller däremot
            // bara händelseflödet, se PolisenBevakningMatcher.HandelserSourceId.
            // IsPublished=false tills admin sett flödet i Sandlådan och publicerat.
            if (!db.Sources.Any(s => s.Url == SeededSources.PolisenNyheterUrl))
            {
                db.Sources.Add(new Source
                {
                    Name = "Polisen Nyheter",
                    ShortName = "Polisen",
                    BaseUrl = "https://polisen.se",
                    Url = SeededSources.PolisenNyheterUrl,
                    Category = "Nationell",
                    Type = SourceType.RSS,
                    IsActive = true,
                    IsPublished = false,
                });
                await db.SaveChangesAsync();
            }

            // V4-6: den som följer en grupp (samma ShortName, t.ex. Polisen +
            // Polisen Efterlysningar) får gruppens övriga publicerade flöden, utom
            // flöden hen själv bockat ur. Se SyskonBackfill.
            // Rätta KEMI ShortName: sattes till "KEMI" vid aktivering via admin.
            // Före backfillen, och med samma skydd som en flytt i admin, så att
            // följarna inte dras in i en annan grupp.
            var kemiSource = await db.Sources.FirstOrDefaultAsync(s => s.ShortName == "KEMI");
            if (kemiSource != null)
            {
                await SyskonBackfill.ForberedFlyttAsync(db, kemiSource.Id, "Kemikalieinspektionen");
                kemiSource.ShortName = "Kemikalieinspektionen";
                await db.SaveChangesAsync();
            }

            await SyskonBackfill.KorAsync(db);

            // Rätta felaktiga RSS-URL:er (gamla URL:er pekade på HTML-sidor)
            var lmvSource = await db.Sources.FirstOrDefaultAsync(s =>
                s.Name == "Livsmedelsverket" &&
                s.Url == "https://www.livsmedelsverket.se/om-oss/press/rss/");
            if (lmvSource != null)
            {
                lmvSource.Url = "https://www.livsmedelsverket.se/rss/rss-aterkallanden/";
                await db.SaveChangesAsync();
            }

            var lkvSource = await db.Sources.FirstOrDefaultAsync(s =>
                s.Name == "Läkemedelsverket" &&
                s.Url == "https://www.lakemedelsverket.se/sv/om-lakemedelsverket/press-och-nyheter/rss");
            if (lkvSource != null)
            {
                lkvSource.Url = "https://www.lakemedelsverket.se/api/newslist/newsrss?query=&pageTypeId=&from=&to=";
                await db.SaveChangesAsync();
            }

            // FAQ-seed (V3-19): seedar bara frågor som ALDRIG seedats förut (stabil seed-nyckel i AppliedSeeds,
            // inte frågetexten), kör engångsuppdateringarna en gång och skriver aldrig över adminens ändringar.
            // Befintlig produktionsdata (FAQ-rader utan markörer) får bara en baslinje — inga rader rörs. Får aldrig
            // stoppa uppstarten — se FaqSeeder.
            try
            {
                var faqSeedLogger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("FaqSeeder");
                await FaqSeeder.SeedAsync(db, faqSeedLogger);
            }
            catch (Exception ex)
            {
                app.Logger.LogError(ex, "FAQ-seeden misslyckades — uppstarten fortsätter.");
            }

            // Seed Uppdateringar (session 49) — bara vid tomt bord, admin äger
            // innehållet därefter (samma mönster som FAQ-seedet ovan). Migrerar in
            // det som tidigare var den hårdkodade UPDATES-arrayen i
            // UppdateringarPage.tsx (efter PR #581:s städning av inloggad-bara
            // poster) som riktiga DB-rader — samtliga punkter Synlighet="alla"
            // eftersom det är den nuvarande, redan korrekta sanningen. Datumen är
            // approximativa (källan hade bara månad+år-precision), men i rätt
            // inbördes ordning.
            if (!db.Uppdateringar.Any())
            {
                var uppdateringar = new (string Titel, DateTime Datum, (string Typ, string Text)[] Punkter)[]
                {
                    ("Logga in och skapa konto", new DateTime(2026, 9, 15, 0, 0, 0, DateTimeKind.Utc), new[]
                    {
                        ("ny-funktion", "Skapa konto och logga in är nu öppet för alla — du kan följa dina källor och få e-postbekräftelser på ett riktigt konto"),
                        ("ny-funktion", "Fortsätt med Google — skapa konto eller logga in direkt med ditt Google-konto"),
                    }),
                    ("Varning innan trasig länk", new DateTime(2026, 8, 30, 0, 0, 0, DateTimeKind.Utc), new[]
                    {
                        ("ny-funktion", "Innan \"Läs mer\" öppnar en artikel kollar vi att källänken fortfarande fungerar hos myndigheten, och varnar annars istället för att skicka dig till en död sida"),
                    }),
                    ("Installationsbar app (Android)", new DateTime(2026, 7, 15, 0, 0, 0, DateTimeKind.Utc), new[]
                    {
                        ("ny-funktion", "Går att installera som en egen app på hemskärmen på Android"),
                    }),
                    ("Chatt-hjälp tillagd", new DateTime(2026, 7, 10, 0, 0, 0, DateTimeKind.Utc), new[]
                    {
                        ("ny-funktion", "En chattfunktion för snabb hjälp har lagts till direkt på sajten"),
                    }),
                    ("SMHI är tillagd som källa", new DateTime(2026, 6, 25, 0, 0, 0, DateTimeKind.Utc), new[]
                    {
                        ("ny-funktion", "SMHI har lagts till som källa — nyheter och rapporter från Sveriges meteorologiska och hydrologiska institut"),
                        ("buggfix", "Förbättrat stabilitet och buggfixar"),
                    }),
                    ("Kemikalieinspektionen är tillagd som källa", new DateTime(2026, 6, 20, 0, 0, 0, DateTimeKind.Utc), new[]
                    {
                        ("ny-funktion", "Kemikalieinspektionen har lagts till som källa att se information ifrån"),
                    }),
                    ("Förbättrad sidmeny", new DateTime(2026, 6, 15, 0, 0, 0, DateTimeKind.Utc), new[]
                    {
                        ("förbättring", "Om, Nyheter och Feedback ligger nu direkt under källlistan för snabbare åtkomst"),
                        ("förbättring", "Växla mellan mörkt och ljust läge — ikonen ligger nu bredvid logotypen istället"),
                    }),
                    ("Fyra nya myndigheter", new DateTime(2026, 6, 10, 0, 0, 0, DateTimeKind.Utc), new[]
                    {
                        ("ny-funktion", "4 källor har lagts till; Folkhälsomyndigheten, Livsmedelsverket, Läkemedelsverket och Trafikverket"),
                    }),
                    ("Tjänsten är live", new DateTime(2026, 6, 1, 0, 0, 0, DateTimeKind.Utc), new[]
                    {
                        ("ny-funktion", "samhallsinformation.se är nu tillgänglig för alla"),
                        ("ny-funktion", "Händelser och nyheter från Polisen och Krisinformation i ett samlat flöde under Samhällsinfo"),
                        ("ny-funktion", "Filtrera flödet per källa via sidomenyn"),
                        ("ny-funktion", "Knappen \"Om\" förklarar tjänstens funktioner och mål"),
                        ("ny-funktion", "En Feedback-knapp för att ge återkoppling om tjänsten"),
                        ("förbättring", "Stabilitet och förbättringar"),
                    }),
                };

                foreach (var (titel, datum, punkter) in uppdateringar)
                {
                    var uppdatering = new Uppdatering { Titel = titel, Datum = datum, Publicerad = true };
                    db.Uppdateringar.Add(uppdatering);
                    for (var i = 0; i < punkter.Length; i++)
                    {
                        db.UppdateringsPunkter.Add(new UppdateringsPunkt
                        {
                            UppdateringId = uppdatering.Id,
                            Typ = punkter[i].Typ,
                            Plats = "Allmänt",
                            Text = punkter[i].Text,
                            Synlighet = "alla",
                            Ordning = i,
                        });
                    }
                }
                await db.SaveChangesAsync();
            }

            // Självläkande datafix: seed-blocket ovan skrev ursprungligen Typ-värden
            // rakt av från den gamla UPDATES-arrayen ("nytt"/"förbättrat"/"fixat"),
            // men TYP_CONFIG i frontend (AdminUppdateringar.tsx/UppdateringarPage.tsx/
            // Profile/Uppdateringar.tsx) förväntar sig femvärdestaxonomin
            // ("ny-funktion"/"förbättring"/"buggfix"/...) — en okänd Typ kraschade
            // hela renderingen (TYP_CONFIG[typ] blev undefined, .label på undefined).
            // Redan seedade rader (inkl. produktion, seedad innan denna fix) har
            // fortfarande de gamla värdena kvar eftersom seed-guarden ovan bara
            // körs en gång. Samma självläkande UPDATE-mönster som redan finns för
            // AdminActivityLogs.Typ — idempotent, ingen effekt efter första körningen.
            await db.Database.ExecuteSqlRawAsync(@"
                UPDATE ""UppdateringsPunkter"" SET ""Typ"" = 'ny-funktion' WHERE ""Typ"" = 'nytt';
                UPDATE ""UppdateringsPunkter"" SET ""Typ"" = 'förbättring' WHERE ""Typ"" = 'förbättrat';
                UPDATE ""UppdateringsPunkter"" SET ""Typ"" = 'buggfix'     WHERE ""Typ"" = 'fixat';
            ");

            // E-postnormalisering (V2-11, D6): gemenifierar befintliga användaradresser. Idempotent, kör i
            // en transaktion och AVBRYTS utan ändringar (med Warning-logg över krockande konton) om två
            // konton skulle bli samma adress — se EmailNormalizationDataFix. Får aldrig stoppa uppstarten.
            try
            {
                var fixLogger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("EmailNormalizationDataFix");
                await EmailNormalizationDataFix.RunAsync(db, fixLogger);
            }
            catch (Exception ex)
            {
                app.Logger.LogError(ex, "E-postnormaliseringen misslyckades — inget ändrat, uppstarten fortsätter.");
            }

            // Seed admin-användare från env-variabler
            await AdminSeeder.EnsureAdminAsync(
                db,
                Environment.GetEnvironmentVariable("ADMIN_EMAIL"),
                Environment.GetEnvironmentVariable("ADMIN_PASSWORD"),
                Environment.GetEnvironmentVariable("ADMIN_NAME") ?? "Joakim Rehn",
                scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("AdminSeeder"));
        }
    }
}
