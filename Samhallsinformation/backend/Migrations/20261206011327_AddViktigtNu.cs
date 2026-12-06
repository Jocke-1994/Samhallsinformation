using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Samhallsinformation.Migrations
{
    /// <inheritdoc />
    public partial class AddViktigtNu : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ViktigtNuMeddelanden",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "TEXT", nullable: false),
                    Niva = table.Column<string>(type: "TEXT", maxLength: 20, nullable: false),
                    Rubrik = table.Column<string>(type: "TEXT", maxLength: 120, nullable: false),
                    Text = table.Column<string>(type: "TEXT", maxLength: 280, nullable: false),
                    Kalla = table.Column<string>(type: "TEXT", maxLength: 80, nullable: false),
                    Omrade = table.Column<string>(type: "TEXT", maxLength: 60, nullable: false),
                    Lank = table.Column<string>(type: "TEXT", maxLength: 500, nullable: false),
                    VisasFranUtc = table.Column<DateTime>(type: "TEXT", nullable: false),
                    VisasTillUtc = table.Column<DateTime>(type: "TEXT", nullable: false),
                    AvslutadUtc = table.Column<DateTime>(type: "TEXT", nullable: true),
                    SkapadAv = table.Column<string>(type: "TEXT", maxLength: 200, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "TEXT", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ViktigtNuMeddelanden", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ViktigtNuMeddelanden_VisasFranUtc_VisasTillUtc",
                table: "ViktigtNuMeddelanden",
                columns: new[] { "VisasFranUtc", "VisasTillUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ViktigtNuMeddelanden");
        }
    }
}
