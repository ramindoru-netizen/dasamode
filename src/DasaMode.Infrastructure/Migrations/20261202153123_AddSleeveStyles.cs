using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DasaMode.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddSleeveStyles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SleeveStyles",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SleeveStyles", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_SleeveStyles_Name",
                table: "SleeveStyles",
                column: "Name",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SleeveStyles");
        }
    }
}
