using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Samhallsinformation.Migrations
{
    /// <inheritdoc />
    public partial class AddBortvaltFlode : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "BortvaltFlode",
                table: "UserSourcePreferences",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);

            // Avstängningar som gjordes före den här ändringen räknas som bortval, så att
            // SyskonBackfill inte slår på dem (t.ex. efter en flytt till en annan grupp).
            // Bara i grupper användaren inte följer (följer = ett aktivt publicerat flöde
            // i gruppen): där är en inaktiv rad ett flöde som ska komma med när det
            // publiceras igen, inte ett bortval.
            migrationBuilder.Sql(@"
                UPDATE ""UserSourcePreferences"" SET ""BortvaltFlode"" = 1
                WHERE ""IsActive"" = 0
                  AND NOT EXISTS (
                    SELECT 1 FROM ""UserSourcePreferences"" a
                    JOIN ""Sources"" sa ON sa.""Id"" = a.""SourceId""
                    JOIN ""Sources"" s ON s.""Id"" = ""UserSourcePreferences"".""SourceId""
                    WHERE a.""UserId"" = ""UserSourcePreferences"".""UserId""
                      AND a.""IsActive"" = 1 AND sa.""IsPublished"" = 1
                      AND sa.""ShortName"" = s.""ShortName""
                      AND a.""SourceId"" <> ""UserSourcePreferences"".""SourceId"");");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BortvaltFlode",
                table: "UserSourcePreferences");
        }
    }
}
