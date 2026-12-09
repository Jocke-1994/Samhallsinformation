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
            // Den gamla backfillen lät aldrig en inaktiv rad ligga kvar i en följd grupp,
            // så inga flöden i grupper man följer påverkas.
            migrationBuilder.Sql("UPDATE \"UserSourcePreferences\" SET \"BortvaltFlode\" = 1 WHERE \"IsActive\" = 0;");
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
