using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DasaMode.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddProductImageLimitColumn : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ImageLimit",
                table: "Products",
                type: "int",
                nullable: false,
                defaultValue: 4);

            migrationBuilder.AddCheckConstraint(
                name: "CK_Products_ImageLimit",
                table: "Products",
                sql: "[ImageLimit] BETWEEN 1 AND 24");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Products_ImageLimit",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "ImageLimit",
                table: "Products");
        }
    }
}
